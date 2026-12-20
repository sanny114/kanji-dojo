// ログインと同期の確認（Supabase のふりをするテスト用サーバーを使う。本番には通信しない）
import {test, expect} from '@playwright/test';
import {FakeSupabase} from './fake-supabase.js';

const EMAIL = 'parent@example.com', PW = 'secret123';

// 新しい端末（ブラウザ）を1台用意する
async function device(browser, fake) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await fake.install(page);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  return {ctx, page, errors};
}
async function registerKids(page, names) {
  for (const n of names) {
    await page.locator('#nm').fill(n);
    await page.locator('#addf button').click();
  }
  await page.locator('#startBtn').click();
}
// ログイン画面に入力してログイン
async function fillLogin(page, email = EMAIL, pw = PW) {
  await page.locator('#lgE').fill(email);
  await page.locator('#lgP').fill(pw);
  await page.locator('#lgBtn').click();
}
// 送りがなクイズに n 問答える（1問目の選択肢を押すだけ）
async function answer(page, n) {
  await page.locator('#homeBtn').click();
  await page.locator('[data-go="okuri"]').click();
  for (let i = 0; i < n; i++) {
    await page.locator('.ch button').first().click();
    await page.locator('#nx').click();
  }
  await page.locator('#homeBtn').click();
}
const stat = (page, label) => page.locator('.stat', {hasText: label}).locator('b');
// 保護者メニューを開いて同期の表示を見る
async function syncLine(page) {
  if (!(await page.locator('.pm').count())) await page.locator('#parentBtn').click();
  return page.locator('#pmSync');
}

test('ログインせずに使ったあとログインすると、記録がアカウントに上がり、別の端末でも見られる', async ({browser}) => {
  const fake = new FakeSupabase();
  fake.addUser(EMAIL, PW);

  // 端末A：ログインせずに使う
  const A = await device(browser, fake);
  await A.page.goto('/index.html');
  await A.page.locator('#goLocal').click();
  await registerKids(A.page, ['長女']);
  await answer(A.page, 3);
  await expect(stat(A.page, 'スタンプ')).toHaveText('1');
  expect(fake.requests).toEqual([]); // ログインするまでは何も送らない

  // まちがったパスワード
  await A.page.locator('#parentBtn').click();
  await A.page.locator('#pmLogin').click();
  await fillLogin(A.page, EMAIL, 'wrong-pass');
  await expect(A.page.locator('#lgMsg')).toHaveText('メールアドレスかパスワードがちがいます');
  // 正しいパスワード → アカウントにまだ子どもがいないので、確認画面は出ずにそのまま上がる
  await fillLogin(A.page);
  await expect(A.page.locator('.toast', {hasText: 'アカウントとつながりました'})).toBeVisible();
  await expect(await syncLine(A.page)).toHaveText('すべて送信済み');
  await expect(A.page.locator('#pmAcc')).toContainText(EMAIL);

  const kids = fake.rows('kids', EMAIL);
  expect(kids.map(k => k.name)).toEqual(['長女']);
  const st = fake.rows('kid_state', EMAIL);
  expect(st).toHaveLength(1);
  expect(Object.keys(st[0].days)).toHaveLength(1);
  const logs = fake.rows('activity_log', EMAIL);
  expect(logs).toHaveLength(3);
  expect(logs.every(r => r.mode === 'okuri' && r.kid_id === kids[0].id && r.kanji)).toBe(true);

  // 端末B：はじめからログイン → アカウントの子どもと記録が出てくる
  const B = await device(browser, fake);
  await B.page.goto('/index.html');
  await B.page.locator('#goLogin').click();
  await fillLogin(B.page);
  await expect(B.page.locator('#who button')).toHaveText(['長女']);
  await expect(stat(B.page, 'スタンプ')).toHaveText('1');
  await expect(stat(B.page, '正解した数')).toHaveText(String(st[0].correct));

  // 端末Bで答えると端末Aにも届く（Aは開き直したとき）
  await answer(B.page, 2);
  await expect(await syncLine(B.page)).toHaveText('すべて送信済み');
  expect(fake.rows('activity_log', EMAIL)).toHaveLength(5);
  const correctB = fake.rows('kid_state', EMAIL)[0].correct;
  await A.page.reload();
  await expect(stat(A.page, '正解した数')).toHaveText(String(correctB));

  // リロードしてもログインしたまま
  await B.page.reload();
  await expect(await syncLine(B.page)).toHaveText('すべて送信済み');
  expect(A.errors.concat(B.errors)).toEqual([]);
});

test('2台目の端末でログインすると「同じ子ですか？」を聞いて、記録をまとめる', async ({browser}) => {
  const fake = new FakeSupabase();
  fake.addUser(EMAIL, PW);

  // 端末A：アカウントに 長女・次女 を登録して使う
  const A = await device(browser, fake);
  await A.page.goto('/index.html');
  await A.page.locator('#goLogin').click();
  await fillLogin(A.page);
  await expect(A.page.getByText('お子さんの名前を登録しましょう')).toBeVisible();
  await expect(A.page.getByText('保護者のアカウントに保存されます')).toBeVisible();
  await registerKids(A.page, ['長女', '次女']);
  await A.page.locator('.kids button', {hasText: '長女'}).click();
  await answer(A.page, 2);
  await expect(await syncLine(A.page)).toHaveText('すべて送信済み');
  const server = Object.fromEntries(fake.rows('kids', EMAIL).map(k => [k.name, k.id]));
  const before = structuredClone(fake.rows('kid_state', EMAIL).find(r => r.kid_id === server['長女']));

  // 端末B：ログインせずに 長女・三女 を登録して使う
  const B = await device(browser, fake);
  await B.page.goto('/index.html');
  await B.page.locator('#goLocal').click();
  await registerKids(B.page, ['長女', '三女']);
  await B.page.locator('.kids button', {hasText: '長女'}).click();
  await answer(B.page, 3);
  const localCorrect = Number(await stat(B.page, '正解した数').textContent());

  // 端末Bでログイン → 確認画面
  await B.page.locator('#parentBtn').click();
  await B.page.locator('#pmLogin').click();
  await fillLogin(B.page);
  const sel = B.page.locator('.same select');
  await expect(sel).toHaveCount(2);
  await expect(B.page.locator('.same').first()).toContainText('この端末の「長女」は、アカウントの子と同じ子ですか？');
  await expect(sel.nth(0)).toHaveValue(server['長女']); // 同じ名前の子が選ばれている
  await expect(sel.nth(1)).toHaveValue('');            // 三女はアカウントにいない → 別の子
  await B.page.getByRole('button', {name: 'これでまとめる'}).click();
  await expect(B.page.locator('.toast', {hasText: 'アカウントとつながりました'})).toBeVisible();
  await expect(B.page.locator('#who button')).toHaveText(['長女', '次女', '三女']);
  await expect(await syncLine(B.page)).toHaveText('すべて送信済み');

  // アカウント側：長女は1人のまま、記録が合わさっている。三女が増えている
  expect(fake.rows('kids', EMAIL).map(k => k.name).sort()).toEqual(['三女', '次女', '長女']);
  const after = fake.rows('kid_state', EMAIL).find(r => r.kid_id === server['長女']);
  expect(after.correct).toBe(before.correct + localCorrect);
  const today = Object.keys(before.days)[0];
  expect(after.days[today].c).toBe(before.days[today].c + localCorrect);
  const logs = fake.rows('activity_log', EMAIL);
  expect(logs).toHaveLength(5);
  expect(logs.every(r => r.kid_id === server['長女'])).toBe(true); // 端末Bの記録も、アカウントの長女のものになっている
  expect(A.errors.concat(B.errors)).toEqual([]);
});

test('電波がないあいだの記録は、つながったときに重ならずに送られる', async ({browser}) => {
  const fake = new FakeSupabase();
  fake.addUser(EMAIL, PW);
  const A = await device(browser, fake);
  const {page, ctx} = A;
  await page.goto('/index.html');
  await page.locator('#goLogin').click();
  await fillLogin(page);
  await registerKids(page, ['長女']);
  await expect(await syncLine(page)).toHaveText('すべて送信済み');
  await page.locator('[data-close]').last().click();

  // 機内モードにして 4問
  fake.down = true;
  await ctx.setOffline(true);
  await answer(page, 4);
  await expect(await syncLine(page)).toContainText('インターネットにつながると自動で送ります');
  await expect(await syncLine(page)).toContainText('未送信 5件'); // 1問ごとの記録4件 ＋ 学習の状態1件
  await page.locator('[data-close]').last().click();
  // 電波がないまま開き直しても、ためた記録は消えない（ページを読みこむためだけに端末の通信は戻し、Supabase へはつながらないままにする）
  await ctx.setOffline(false);
  await page.reload();
  await expect(await syncLine(page)).toContainText('未送信 5件', {timeout: 30000});
  await page.locator('[data-close]').last().click();
  expect(fake.rows('activity_log', EMAIL)).toHaveLength(0);

  // 電波が戻る。ただし1回目の送信は「サーバーは受け取ったのに返事が届かない」状態にする
  fake.down = false;
  fake.dropActivityResponse = 1;
  await ctx.setOffline(true);
  await ctx.setOffline(false);
  await expect.poll(() => fake.rows('activity_log', EMAIL).length).toBe(4);
  // 返事が届かなかったので端末は「まだ送れていない」と思っている → 開き直すと送り直す
  await page.reload();
  await expect(await syncLine(page)).toHaveText('すべて送信済み');
  const logs = fake.rows('activity_log', EMAIL);
  expect(logs).toHaveLength(4); // 送り直しても増えない
  expect(new Set(logs.map(r => r.client_id)).size).toBe(4);
  await page.locator('[data-close]').last().click();
  await expect(stat(page, '正解した数')).toHaveText(String(fake.rows('kid_state', EMAIL)[0].correct));
  expect(A.errors).toEqual([]);
});

test('ログアウトすると端末から記録が消え、もう一度ログインすると戻る', async ({browser}) => {
  const fake = new FakeSupabase();
  const {page, errors} = await device(browser, fake);
  await page.goto('/index.html');
  await page.locator('#goLogin').click();
  // アカウントを作る
  await page.locator('#lgSw').click();
  await fillLogin(page, 'new@example.com', 'pass1234');
  await expect(page.getByText('お子さんの名前を登録しましょう')).toBeVisible();
  await registerKids(page, ['ひとり']);
  await answer(page, 1);
  await expect(await syncLine(page)).toHaveText('すべて送信済み');

  await page.locator('#pmLogout').click();
  await expect(page.getByText('ログアウトしますか？')).toBeVisible();
  await page.getByRole('button', {name: 'ログアウトする'}).click();
  await expect(page.locator('#goLogin')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('kanji-dojo-v1'))).toBe('{"kids":[],"state":{}}');

  await page.locator('#goLogin').click();
  await fillLogin(page, 'new@example.com', 'pass1234');
  await expect(page.locator('#who button')).toHaveText(['ひとり']);
  await expect(stat(page, 'スタンプ')).toHaveText('1');
  expect(errors).toEqual([]);
});

test('「習ってない」にした字はアカウントに保存され、別の端末でも出ない', async ({browser}) => {
  const fake = new FakeSupabase();
  fake.addUser(EMAIL, PW);

  // 端末A：ログインして、かきとりで「習ってない」を押す
  const A = await device(browser, fake);
  await A.page.goto('/index.html');
  await A.page.locator('#goLogin').click();
  await fillLogin(A.page);
  await registerKids(A.page, ['長女']);
  await A.page.locator('[data-go="write"]').click();
  await A.page.locator('#notyet').click();
  await expect(await syncLine(A.page)).toHaveText('すべて送信済み');
  const ny = Object.keys(fake.rows('kid_state', EMAIL)[0].settings.notyet);
  expect(ny).toHaveLength(1);
  expect(fake.rows('activity_log', EMAIL)).toHaveLength(0); // 1問ごとの記録には書かない

  // 端末B：いちらんで「習ってない」になっていて、「習ったよ」に戻すとアカウントからも消える
  const B = await device(browser, fake);
  await B.page.goto('/index.html');
  await B.page.locator('#goLogin').click();
  await fillLogin(B.page);
  await expect(B.page.locator('#who button')).toHaveText(['長女']);
  await B.page.locator('[data-go="list"]').click();
  await expect(B.page.locator(`.klist button[data-k="${ny[0]}"]`)).toHaveClass(/ny/);
  await B.page.locator(`.klist button[data-k="${ny[0]}"]`).click();
  await B.page.locator('#learned').click();
  await expect(await syncLine(B.page)).toHaveText('すべて送信済み');
  expect(fake.rows('kid_state', EMAIL)[0].settings.notyet).toEqual({});
  expect(A.errors.concat(B.errors)).toEqual([]);
});
