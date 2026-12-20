// 学年を選ぶ：ヘッダー・書けた字の合計・いちらん・4択クイズ・きらりん・記録の合わせ方
import {test, expect} from '@playwright/test';

test.beforeEach(async ({page}) => {
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.route(/supabase\.co/, r => { throw new Error('ログインしていないのに Supabase へ通信した: ' + r.request().url()); });
});

// 「ログインせずに使う」で子どもを1人登録して、ホームを出す
async function start(page) {
  await page.goto('/index.html');
  await page.locator('#goLocal').click();
  await page.locator('#nm').fill('テストA');
  await page.locator('#addf button').click();
  await page.locator('#startBtn').click();
  await expect(page.locator('.tiles')).toBeVisible();
}
// ヘッダーを押して学年を選びなおす（gs の学年だけにする）
async function chooseGrades(page, gs) {
  await page.locator('#gradeBtn').click();
  for (let g = 1; g <= 6; g++) {
    const b = page.locator(`.grades [data-g="${g}"]`);
    if ((await b.getAttribute('aria-pressed') === 'true') !== gs.includes(g)) await b.click();
  }
  await page.locator('#gOk').click();
  await expect(page.locator('.tiles')).toBeVisible();
}
// 端末に保存されている記録を書きかえて、読みこみなおす
async function editState(page, fn, arg) {
  await page.evaluate(async ([fn, arg]) => {
    const d = JSON.parse(localStorage.getItem('kanji-dojo-v1'));
    await (0, eval)(fn)(d.state[d.kids[0].id], arg);
    localStorage.setItem('kanji-dojo-v1', JSON.stringify(d));
  }, [fn.toString(), arg]);
  await page.reload();
  await expect(page.locator('.tiles')).toBeVisible();
}
const dataOf = (page, g) => page.evaluate(async g => { const m = await import(`/data/g${g}.js`); return {K: Object.fromEntries(Object.entries(m.K).map(([k, v]) => [k, v.w])), OKURI: m.OKURI, DOUON: m.DOUON}; }, g);

test('学年を選ぶと、ヘッダー・書けた字の合計・いちらんがその学年になり、リロードしても残る', async ({page}) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await start(page);
  // はじめは5年生
  await expect(page.locator('#gradeBtn')).toHaveText('5年生');
  await expect(page.locator('.stat').first()).toContainText('/193');

  // 4年と6年にする
  await chooseGrades(page, [4, 6]);
  await expect(page.locator('#gradeBtn')).toHaveText('4・6年生');
  await expect(page.locator('.stat').first()).toContainText('0/393');
  await expect(page.locator('[data-go=list]')).toContainText('393字');
  await page.locator('[data-go=list]').click();
  await expect(page.locator('#klists h3')).toHaveText([/^4年生（202字/, /^6年生（191字/]);
  await expect(page.locator('.klist button')).toHaveCount(393);
  // 6年生の字を押すと、その字のページが出る
  await page.locator('.klist button[data-k="胃"]').click();
  await expect(page.locator('h2.kj')).toHaveText('胃');
  await expect(page.locator('.det')).toContainText('胃腸');

  // リロードしても学年は残る
  await page.reload();
  await expect(page.locator('#gradeBtn')).toHaveText('4・6年生');

  // 1つもえらばないと決められない
  await page.locator('#gradeBtn').click();
  await page.locator('.grades [data-g="4"]').click();
  await page.locator('.grades [data-g="6"]').click();
  await page.locator('#gOk').click();
  await expect(page.locator('#gMsg')).toHaveText('1つはえらんでね');
  await page.locator('.modal [data-close]').click();

  // ぜんぶの学年
  await chooseGrades(page, [1, 2, 3, 4, 5, 6]);
  await expect(page.locator('#gradeBtn')).toHaveText('1〜6年生');
  await expect(page.locator('.stat').first()).toContainText('0/1026');
  expect(errors).toEqual([]);
});

test('4年も5年も選んでいないと、4択クイズは灰色で遊べない。かきとりは選んだ学年の字が出る', async ({page}) => {
  await start(page);
  await chooseGrades(page, [1]);
  for (const t of ['bushu', 'yomi', 'okuri', 'douon']) {
    await expect(page.locator(`[data-go=${t}]`)).toHaveClass(/off/);
    await expect(page.locator(`[data-go=${t}]`)).toContainText('4年か5年をえらぶとあそべるよ');
  }
  await page.locator('[data-go=okuri]').click({force: true}); // 灰色（aria-disabled）でも押すと案内が出る
  await expect(page.locator('.toast')).toHaveText('4年か5年をえらぶとあそべるよ');
  await expect(page.locator('.tiles')).toBeVisible();

  // かきとり：出る言葉は1年生の字の言葉
  const {K} = await dataOf(page, 1);
  const words = new Set(Object.values(K).map(w => w[0]));
  await page.locator('[data-go=write]').click();
  for (let i = 0; i < 5; i++) {
    await page.locator('#skip').click();
    expect(words.has(await page.locator('.qbox .big').textContent())).toBe(true);
    await page.locator('#nx').click();
  }
});

test('4年だけ選ぶと、4択クイズは4年生の問題が出る', async ({page}) => {
  await start(page);
  await chooseGrades(page, [4]);
  const {K, OKURI, DOUON} = await dataOf(page, 4);
  const answer = async () => { await page.locator('.ch button').first().click(); await page.locator('#nx').click(); };

  await page.locator('[data-go=okuri]').click();
  for (let i = 0; i < 10; i++) {
    expect(OKURI.map(o => o[1])).toContain(await page.locator('.sent em').textContent());
    await answer();
  }
  await page.locator('#hm').click();
  await page.locator('[data-go=douon]').click();
  for (let i = 0; i < 10; i++) {
    expect(DOUON.map(d => d[0])).toContain(await page.locator('.sent').textContent());
    await answer();
  }
  await page.locator('#hm').click();
  await page.locator('[data-go=yomi]').click();
  for (let i = 0; i < 10; i++) {
    const q = page.locator('.q .big');
    const k = await q.locator('mark').count() ? await q.locator('mark').textContent() : null;
    if (k) expect(K[k]).toBeTruthy(); // 読み：mark の字が4年生
    else expect(Object.values(K).map(w => w[1])).toContain(await page.locator('.q .ask').nth(1).textContent()); // 熟語：読みが4年生の言葉
    await answer();
  }
  await page.locator('#hm').click();
  await page.locator('[data-go=bushu]').click();
  for (let i = 0; i < 10; i++) {
    await page.locator('.ch button').first().click();
    expect(K[(await page.locator('#exp').textContent()).match(/(\S)（/)[1]]).toBeTruthy(); // 説明の字が4年生
    await page.locator('#nx').click();
  }
});

test('送りがな：辞書で許される書き方（断わる など）は、まちがいの選択肢に出ない', async ({page}) => {
  await start(page);
  const keep = ['断', '現', '潔'];
  await editState(page, async (s, keep) => {
    const {K} = await import('/data/g5.js');
    s.settings = {notyet: Object.fromEntries(Object.keys(K).filter(k => !keep.includes(k)).map(k => [k, 1]))};
  }, keep);
  await page.locator('[data-go=okuri]').click();
  await expect(page.locator('.qhead .prog')).toContainText('1 / 3');
  for (let i = 0; i < 3; i++) {
    const ch = await page.locator('.ch button').allTextContents();
    expect(ch).toHaveLength(4);
    for (const x of ['断わる', '現われる', '潔よい']) expect(ch).not.toContain(x);
    await page.locator('.ch button').first().click();
    await page.locator('#nx').click();
  }
});

test('きらりんは、選んでいる学年の字をぜんぶ書けたら仲間になる', async ({page}) => {
  await start(page);
  // 1年生だけ。「一」のほかはぜんぶ書けていて、きらりんのほかはもう仲間
  await editState(page, async s => {
    const {K} = await import('/data/g1.js');
    const {CH} = await import('/js/characters.js');
    s.settings = {grades: [1], gu: 1};
    s.passed = Object.fromEntries(Object.keys(K).filter(k => k !== '一').map(k => [k, 1]));
    s.chars = CH.map(c => c.id).filter(id => id !== 'kira');
  });
  await page.locator('[data-go=zukan]').click();
  await expect(page.locator('.chr').last()).toContainText('えらんだ学年の字をぜんぶ書く');
  await expect(page.locator('.chr').last()).toContainText('79 / 80');

  // 「一」を書く
  await page.locator('#homeBtn').click();
  await page.locator('[data-go=list]').click();
  await page.locator('.klist button[data-k="一"]').click();
  await page.locator('#ts').click();
  const pts = await page.evaluate(async () => {
    const {K} = await import('/data/g1.js');
    const NS = 'http://www.w3.org/2000/svg', p = document.createElementNS(NS, 'path'), s = document.createElementNS(NS, 'svg');
    s.append(p); document.body.append(s);
    const out = K['一'].p.map(d => { p.setAttribute('d', d); const L = p.getTotalLength(); return Array.from({length: 21}, (_, i) => { const q = p.getPointAtLength(L * i / 20); return [q.x, q.y]; }); });
    s.remove(); return out;
  });
  const box = await page.locator('#pad').boundingBox();
  const at = ([x, y]) => [box.x + x / 109 * box.width, box.y + y / 109 * box.height];
  for (const st of pts) {
    await page.mouse.move(...at(st[0])); await page.mouse.down();
    for (const pt of st.slice(1)) await page.mouse.move(...at(pt));
    await page.mouse.up();
  }
  await expect(page.locator('.modal')).toContainText('きらりん');
  await expect(page.locator('.modal')).toContainText('えらんだ学年の字、ぜんぶ書けたね！');
});

test('ほかの端末と記録を合わせるとき、学年はあとから選んだほうを残し、「習ってない」は合わせる', async ({page}) => {
  await page.goto('/index.html');
  const r = await page.evaluate(async () => {
    const {mergeState, blankState} = await import('/js/store.js');
    const st = (grades, gu, ny) => ({...blankState(), settings: {grades, gu, notyet: {[ny]: 1}}});
    return [mergeState(st([5], 1, '圧'), st([4], 2, '移')).settings, mergeState(st([5], 3, '圧'), st([4], 2, '移')).settings, mergeState(blankState(), st([2], 2, '一')).settings];
  });
  expect(r[0].grades).toEqual([4]);
  expect(Object.keys(r[0].notyet).sort()).toEqual(['圧', '移'].sort());
  expect(r[1].grades).toEqual([5]);
  expect(r[2].grades).toEqual([2]);
});
