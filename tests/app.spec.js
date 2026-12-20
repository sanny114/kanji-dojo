// アプリの通し確認：起動・子どもを選ぶ・書いて判定・クイズ・いちらん・図鑑・リロード後も記録が残る
import {test, expect} from '@playwright/test';

test.beforeEach(async ({page}) => {
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  // ログインしないで使うときは、Supabase へは何も送らない
  await page.route(/supabase\.co/, r => { throw new Error('ログインしていないのに Supabase へ通信した: ' + r.request().url()); });
});

// 最初の画面で「ログインせずに使う」を選ぶ
async function openLocal(page) {
  await page.goto('/index.html');
  await page.locator('#goLocal').click();
}

// 初回の名前登録画面で子どもを登録して「はじめる」
async function registerKids(page, names) {
  for (const n of names) {
    await page.locator('#nm').fill(n);
    await page.locator('#addf button').click();
    await expect(page.locator('.kidlist li', {hasText: n})).toBeVisible();
  }
  await page.locator('#startBtn').click();
}

// 指定した漢字を、お手本どおりにマウスで書く
async function writeKanji(page, k) {
  const strokes = await page.evaluate(async k => {
    const {K} = await import('/data/kanji.js');
    const NS = 'http://www.w3.org/2000/svg', p = document.createElementNS(NS, 'path');
    const s = document.createElementNS(NS, 'svg'); s.append(p); document.body.append(s);
    const out = K[k].p.map(d => { p.setAttribute('d', d); const L = p.getTotalLength(); return Array.from({length: 21}, (_, i) => { const q = p.getPointAtLength(L * i / 20); return [q.x, q.y]; }); });
    s.remove(); return out;
  }, k);
  const box = await page.locator('#pad').boundingBox();
  const at = ([x, y]) => [box.x + x / 109 * box.width, box.y + y / 109 * box.height];
  for (const st of strokes) {
    await page.mouse.move(...at(st[0]));
    await page.mouse.down();
    for (const pt of st.slice(1)) await page.mouse.move(...at(pt));
    await page.mouse.up();
  }
}

test('ひととおり使えて、リロードしても記録が残る', async ({page}) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // キャラクター画像がまだ置かれていないときの「見つからない」は問題ない
  page.on('console', m => { if (m.type() === 'error' && !/fonts|ERR_FAILED/.test(m.text()) && !m.location().url.includes('/assets/characters/')) errors.push(m.text()); });

  await openLocal(page);
  await registerKids(page, ['テストA', 'テストB']);
  await expect(page.getByText('きょうは だれがやる？')).toBeVisible();
  await page.locator('.modal .kids button', {hasText: 'テストA'}).click();
  await expect(page.locator('.tiles')).toBeVisible();

  // いちらん → 詳細 → テスト（圧）で書く
  await page.locator('[data-go=list]').click();
  await expect(page.locator('.klist button')).toHaveCount(193);
  await page.locator('.klist button', {hasText: '圧'}).click();
  await page.locator('#ts').click();
  await writeKanji(page, '圧');
  await expect(page.locator('#bigok')).toHaveClass(/on/);
  await expect(page.locator('.res .sc')).toContainText('1', {timeout: 5000});

  // クイズ（4種類）を1問ずつ答える
  for (const type of ['bushu', 'yomi', 'okuri', 'douon']) {
    await page.locator('#homeBtn').click();
    await page.locator(`[data-go=${type}]`).click();
    await page.locator('.ch button').first().click();
    await expect(page.locator('#exp')).not.toBeEmpty();
  }

  // 図鑑
  await page.locator('#homeBtn').click();
  await page.locator('[data-go=zukan]').click();
  await expect(page.locator('.chr')).toHaveCount(10);

  // リロードしても「書けた字」が1のまま
  await page.reload();
  await page.locator('.modal .kids button', {hasText: 'テストA'}).click();
  await expect(page.locator('.stat b').first()).toContainText('1');
  expect(errors).toEqual([]);
});

test('名前の登録・チェック・名前変更・子どもごとに記録が分かれる', async ({page}) => {
  await openLocal(page);
  await expect(page.getByText('お子さんの名前を登録しましょう')).toBeVisible();
  await expect(page.locator('#startBtn')).toBeDisabled();

  // 入力のチェック
  await page.locator('#addf button').click();
  await expect(page.locator('#nmsg')).toHaveText('名前を入れてください');
  await page.locator('#nm').fill('あ'.repeat(21));
  await expect(page.locator('#nm')).toHaveValue('あ'.repeat(20)); // 入力欄は20文字で止まる
  await page.locator('#nm').fill('  長女  ');
  await page.locator('#addf button').click();
  await expect(page.locator('.kidlist li')).toHaveText(['長女']);
  await page.locator('#nm').fill('長女');
  await page.locator('#addf button').click();
  await expect(page.locator('#nmsg')).toHaveText('同じ名前の子がもういます');
  await page.locator('#nm').fill('次女');
  await page.locator('#addf button').click();
  await page.locator('#startBtn').click();

  // 色は自動で別々に割り当てられる
  const colors = await page.locator('.modal .kids button').evaluateAll(bs => bs.map(b => b.style.background));
  expect(new Set(colors).size).toBe(2);
  await page.locator('.modal .kids button', {hasText: '長女'}).click();
  await expect(page.locator('#who button.on')).toHaveText('長女');

  // 長女でクイズに1問答える（正解でも不正解でも、答えた日はスタンプがもらえる）
  await page.locator('[data-go=okuri]').click();
  await page.locator('.ch button').first().click();
  await page.locator('#homeBtn').click();
  const stampA = await page.locator('.stat b').nth(2).textContent();
  expect(stampA.trim()).toBe('1'); // 答えた日はスタンプが1つ

  // 次女に切り替えると、記録は空のまま
  await page.locator('#who button', {hasText: '次女'}).click();
  await expect(page.locator('#who button.on')).toHaveText('次女');
  await expect(page.locator('.stat b').nth(2)).toHaveText('0');
  await expect(page.locator('.bubble')).toContainText('次女ちゃん');

  // 保護者メニューで名前変更・追加
  await page.locator('#parentBtn').click();
  const row = page.locator('.krow').filter({has: page.locator('input[value="次女"]')});
  await row.locator('input').fill('長女');
  await row.locator('button').click();
  await expect(row.locator('.msg')).toHaveText('同じ名前の子がもういます');
  await row.locator('input').fill('じじょ');
  await row.locator('button').click();
  await expect(row.locator('.msg')).toHaveText('保存しました');
  await page.locator('#pmNm').fill('三女');
  await page.locator('#pmAdd button').click();
  await expect(page.locator('.krow')).toHaveCount(3);
  await page.locator('.modal [data-close]').click();
  await expect(page.locator('#who button')).toHaveText(['長女', 'じじょ', '三女']);
  await expect(page.locator('.bubble')).toContainText('じじょちゃん');

  // リロード後も名前と記録が残り、長女のスタンプは1のまま
  await page.reload();
  await page.locator('.modal .kids button', {hasText: '長女'}).click();
  await expect(page.locator('.stat b').nth(2)).toHaveText('1');
});

test('名前に記号やタグを入れても画面がこわれない', async ({page}) => {
  await openLocal(page);
  await page.locator('#nm').fill('<b>あ</b>&"\'');
  await page.locator('#addf button').click();
  await expect(page.locator('.kidlist li')).toHaveText('<b>あ</b>&"\'');
  await page.locator('#startBtn').click();
  await expect(page.locator('#who button.on')).toHaveText('<b>あ</b>&"\'');
  await expect(page.locator('.bubble b')).toHaveCount(0);
});

test('キャラクター画像を置くと差し替わり、まだの子はシルエットになる', async ({page}) => {
  // fude と neko の画像だけがある状態にする（ほかは画像がないことにする）
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><circle cx="60" cy="60" r="50" fill="#ff9f1c"/></svg>';
  await page.route(/\/assets\/characters\/\w+\.png$/, r => /\/(fude|neko)\.png$/.test(r.request().url())
    ? r.fulfill({contentType: 'image/svg+xml', body: svg}) : r.fulfill({status: 404, body: ''}));
  await openLocal(page);
  await registerKids(page, ['テストA']);
  await expect(page.locator('.hero .mas img.chimg')).toHaveAttribute('src', 'assets/characters/fude.png');
  await expect.poll(() => page.locator('.hero .mas img.chimg').evaluate(i => i.complete && i.naturalWidth > 0)).toBe(true); // 画像が読みこめている
  await page.locator('[data-go=zukan]').click();
  const chr = page.locator('.chr');
  await expect(chr.nth(0).locator('img.chimg:not(.lock)')).toHaveCount(1); // ふでまる：画像
  await expect(chr.nth(2).locator('img.chimg.lock')).toHaveCount(1);       // もじにゃん：まだなので画像のシルエット
  await expect(chr.nth(1).locator('svg')).toHaveCount(1);                  // すずぴょん：画像がないので今までの絵
  const box = await chr.nth(2).locator('img').boundingBox();
  expect(Math.round(box.width)).toBe(Math.round(box.height));
});

// 「習ってない」にした字（端末に保存されている記録から読む）
const notyetOf = page => page.evaluate(() => {
  const d = JSON.parse(localStorage.getItem('kanji-dojo-v1'));
  return Object.keys(d.state[d.kids[0].id].settings.notyet || {});
});

test('「習ってない」を押すと、その字はまちがい扱いにならず、「習ったよ」に戻すまで出ない', async ({page}) => {
  await openLocal(page);
  await registerKids(page, ['テストA']);

  // かきとり：押した字は別の字に入れかわり、5字のまま。まちがい・スタンプにはならない
  await page.locator('[data-go=write]').click();
  await expect(page.locator('.prog')).toContainText('1 / 5');
  await page.locator('#notyet').click();
  await expect(page.locator('.prog')).toContainText('1 / 5');
  const [w1] = await notyetOf(page);
  expect(w1).toBeTruthy();
  const st = await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('kanji-dojo-v1')); return d.state[d.kids[0].id]; });
  expect(st.srs).toEqual({});
  expect(st.days).toEqual({});

  // 4択クイズ：押すと別の問題に入れかわり、10問のまま
  for (const type of ['yomi', 'bushu', 'okuri', 'douon']) {
    await page.locator('#homeBtn').click();
    await page.locator(`[data-go=${type}]`).click();
    const before = (await notyetOf(page)).length;
    await page.locator('#notyet').click();
    await expect(page.locator('.qhead .prog')).toContainText('1 / 10');
    expect((await notyetOf(page)).length).toBeGreaterThan(before);
  }

  // いちらん：「習ってない」の字は色が変わり、押して「習ったよ」で戻せる
  await page.locator('#homeBtn').click();
  await page.locator('[data-go=list]').click();
  await expect(page.locator(`.klist button[data-k="${w1}"]`)).toHaveClass(/ny/);
  await page.locator(`.klist button[data-k="${w1}"]`).click();
  await page.locator('#learned').click();
  await expect(page.locator('#learned')).toHaveCount(0);
  expect(await notyetOf(page)).not.toContain(w1);
  await page.locator('#bk').click();
  await expect(page.locator(`.klist button[data-k="${w1}"]`)).not.toHaveClass(/ny/);
});

test('「習ってない」の字は、かきとり・ふくしゅう・クイズに出ない', async ({page}) => {
  await openLocal(page);
  await registerKids(page, ['テストA']);
  // 3字だけ残して、ほかの字をぜんぶ「習ってない」にする。残さない字の1つ（暴）はふくしゅうの日が来ている
  const keep = ['圧', '移', '因'];
  await page.evaluate(async keep => {
    const {K} = await import('/data/kanji.js');
    const d = JSON.parse(localStorage.getItem('kanji-dojo-v1'));
    const s = d.state[d.kids[0].id];
    s.settings = {notyet: Object.fromEntries(Object.keys(K).filter(k => !keep.includes(k)).map(k => [k, 1]))};
    s.srs = {'暴': {b: 0, ok: 0, ng: 1, due: '2000-01-01'}};
    localStorage.setItem('kanji-dojo-v1', JSON.stringify(d));
  }, keep);
  await page.reload();
  await expect(page.locator('[data-go=review]')).toContainText('ふくしゅう（0字）');

  // かきとりは残した3字だけ
  await page.locator('[data-go=write]').click();
  await expect(page.locator('.prog')).toContainText('1 / 3');
  const seen = [];
  for (let i = 0; i < 3; i++) {
    await page.locator('#skip').click(); // わからない → こたえ（言葉が出る）→ つぎへ
    seen.push(await page.locator('.qbox .big').textContent());
    await page.locator('#nx').click();
  }
  const {K} = await page.evaluate(async () => ({K: Object.fromEntries(Object.entries((await import('/data/kanji.js')).K).map(([k, v]) => [k, v.w[0]]))}));
  expect(seen.sort()).toEqual(keep.map(k => K[k]).sort());

  // 読み・熟語は残した3字ぶんの問題だけ
  await page.locator('#hm').click();
  await page.locator('[data-go=yomi]').click();
  await expect(page.locator('.qhead .prog')).toContainText('1 / 3');
});
