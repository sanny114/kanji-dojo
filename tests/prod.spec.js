// 本番の Supabase を使う確認（ふだんは実行しない）。
// テスト用アカウント2つを環境変数で渡したときだけ動く：
//   PROD_TEST=1 T1_EMAIL=... T1_PW=... T2_EMAIL=... T2_PW=... npx playwright test tests/prod.spec.js
// メールアドレスとパスワードはリポジトリに書かないこと。
import {test, expect} from '@playwright/test';

const T1 = {email: process.env.T1_EMAIL, pw: process.env.T1_PW};
const T2 = {email: process.env.T2_EMAIL, pw: process.env.T2_PW};
test.skip(!process.env.PROD_TEST, '本番の確認は PROD_TEST=1 のときだけ');
test.describe.configure({mode: 'serial'});

async function open(browser) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto('/index.html');
  return page;
}
async function login(page, u) {
  await page.locator('#lgE').fill(u.email);
  await page.locator('#lgP').fill(u.pw);
  await page.locator('#lgBtn').click();
}
async function syncLine(page) {
  if (!(await page.locator('.pm').count())) await page.locator('#parentBtn').click();
  return page.locator('#pmSync');
}
// ページの中で、アプリとは別の Supabase クライアントを作って直接たずねる
async function asUser(page, u, fn, arg) {
  return page.evaluate(async ([u, src, arg]) => {
    const {SUPABASE_URL, SUPABASE_KEY} = await import('/js/config.js');
    const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {auth: {persistSession: false, autoRefreshToken: false, storageKey: 'rls-check'}});
    if (u) { const {error} = await sb.auth.signInWithPassword({email: u.email, password: u.pw}); if (error) return {loginError: error.message}; }
    const f = new Function('return ' + src)();
    return f(sb, arg);
  }, [u, fn.toString(), arg]);
}

let kidId = null;

test('アプリでログインして使うと、本番の Supabase に記録が届き、別の端末でも見られる', async ({browser}) => {
  const A = await open(browser);
  await A.locator('#goLogin').click();
  await login(A, T1);
  await expect(A.getByText('お子さんの名前を登録しましょう')).toBeVisible({timeout: 15000});
  await A.locator('#nm').fill('テスト子');
  await A.locator('#addf button').click();
  await A.locator('#startBtn').click();
  await A.locator('[data-go="okuri"]').click();
  for (let i = 0; i < 3; i++) { await A.locator('.ch button').first().click(); await A.locator('#nx').click(); }
  await A.locator('#homeBtn').click();
  await expect(await syncLine(A)).toHaveText('すべて送信済み', {timeout: 15000});

  const mine = await asUser(A, T1, async sb => ({
    kids: (await sb.from('kids').select('id,name')).data,
    state: (await sb.from('kid_state').select('kid_id,correct,client_ts')).data,
    logs: (await sb.from('activity_log').select('kid_id,mode,kanji,correct')).data,
    summary: (await sb.from('daily_summary').select('*')).data,
  }));
  expect(mine.kids.map(k => k.name)).toEqual(['テスト子']);
  kidId = mine.kids[0].id;
  expect(mine.state).toHaveLength(1);
  expect(mine.logs).toHaveLength(3);
  expect(mine.logs.every(r => r.mode === 'okuri' && r.kid_id === kidId)).toBe(true);
  expect(mine.summary.length).toBeGreaterThan(0);

  // 別の端末
  const B = await open(browser);
  await B.locator('#goLogin').click();
  await login(B, T1);
  await expect(B.locator('#who button')).toHaveText(['テスト子'], {timeout: 15000});
  await expect(B.locator('.stat', {hasText: 'スタンプ'}).locator('b')).toHaveText('1');
  await expect(B.locator('.stat', {hasText: '正解した数'}).locator('b')).toHaveText(String(mine.state[0].correct));
});

test('別のアカウントからは、見ることも書きこむこともできない（RLS）', async ({browser}) => {
  expect(kidId).toBeTruthy();
  const P = await open(browser);
  const r = await asUser(P, T2, async (sb, kidId) => {
    const out = {};
    out.kids = (await sb.from('kids').select('*')).data;
    out.state = (await sb.from('kid_state').select('*')).data;
    out.logs = (await sb.from('activity_log').select('*')).data;
    out.summary = (await sb.from('daily_summary').select('*')).data;
    out.weak = (await sb.from('kanji_weakness').select('*')).data;
    out.byId = (await sb.from('kids').select('*').eq('id', kidId)).data;
    out.insLog = (await sb.from('activity_log').insert({client_id: crypto.randomUUID(), kid_id: kidId, at: new Date().toISOString(), mode: 'write', kanji: '圧', correct: true})).error;
    out.insState = (await sb.from('kid_state').upsert({kid_id: kidId, correct: 999, client_ts: Date.now() + 1e9}, {onConflict: 'kid_id'})).error;
    out.upsKid = (await sb.from('kids').upsert({id: kidId, name: 'のっとり'}, {onConflict: 'id'})).error;
    out.updKid = (await sb.from('kids').update({name: 'のっとり'}).eq('id', kidId).select()).data;
    out.delKid = (await sb.from('kids').delete().eq('id', kidId).select()).data;
    out.delLog = (await sb.from('activity_log').delete().eq('kid_id', kidId).select()).data;
    return out;
  }, kidId);
  expect(r.loginError).toBeUndefined();
  for (const k of ['kids', 'state', 'logs', 'summary', 'weak', 'byId']) expect(r[k], k).toEqual([]);
  expect(r.insLog, '他人の子の記録を追加').toBeTruthy();
  expect(r.insState, '他人の子の状態を上書き').toBeTruthy();
  expect(r.upsKid, '他人の子の名前を上書き').toBeTruthy();
  expect(r.updKid).toEqual([]);
  expect(r.delKid).toEqual([]);
  expect(r.delLog).toEqual([]);

  // ログインしていない人（publishable key だけ）からも見えない
  const anon = await asUser(P, null, async sb => ({
    kids: await sb.from('kids').select('*'),
    logs: await sb.from('activity_log').select('*'),
  }));
  expect(anon.kids.data || []).toEqual([]);
  expect(anon.logs.data || []).toEqual([]);

  // テスト1のデータは何も変わっていない
  const mine = await asUser(P, T1, async sb => ({
    kids: (await sb.from('kids').select('id,name')).data,
    state: (await sb.from('kid_state').select('correct')).data,
    logs: (await sb.from('activity_log').select('id')).data,
  }));
  expect(mine.kids).toEqual([{id: kidId, name: 'テスト子'}]);
  expect(mine.state[0].correct).not.toBe(999);
  expect(mine.logs).toHaveLength(3);
});
