// ログインと同期。記録はまず端末（localStorage）に保存し、ネットにつながっているときに Supabase へ送る。
// 送る順番：子ども（kids）→ 学習の状態（kid_state）→ 1問ごとの記録（activity_log）
//   kid_state … 子どもごとの状態をまるごと送る。client_ts（端末で保存した時刻）が新しいほうを残す
//   activity_log … 1問ごとに client_id を付けて端末にためておき、まとめて送る。同じ client_id は2回入らない
import {SUPABASE_URL, SUPABASE_KEY} from './config.js';
import * as S from './store.js';

const MKEY = 'kanji-dojo-sync';   // {owner, dirtyKids:{id:時刻}, dirtyState:{id:時刻}}
const QKEY = 'kanji-dojo-queue';  // まだ送っていない activity_log の行
const AUTH_KEY = 'kanji-dojo-auth';
const QMAX = 20000, BATCH = 500, SEND_EVERY = 5;

const sb = window.supabase
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: AUTH_KEY},
    })
  : null;

const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') || d; } catch (e) { return d; } };
const blankMeta = () => ({owner: null, dirtyKids: {}, dirtyState: {}});
let meta = {...blankMeta(), ...load(MKEY, {})};
let queue = load(QKEY, []);
const saveMeta = () => { try { localStorage.setItem(MKEY, JSON.stringify(meta)); } catch (e) {} };
const saveQueue = () => { try { localStorage.setItem(QKEY, JSON.stringify(queue)); } catch (e) {} };

let user = null, phase = 'idle', lastFull = 0;
const subs = {status: [], remote: [], signedIn: []};
const fire = (name, v) => { for (const f of subs[name]) try { f(v); } catch (e) { console.error(e); } };
export const onStatus = fn => subs.status.push(fn);
export const onRemote = fn => subs.remote.push(fn);     // サーバーの内容で端末の記録が変わったとき
export const onSignedIn = fn => subs.signedIn.push(fn); // ログインしたとき（確認メールのリンクから戻ったときも）
const tell = () => fire('status', status());

const linked = () => !!user && meta.owner === user.id;
export function status() {
  const dirty = Object.keys(meta.dirtyKids).length + Object.keys(meta.dirtyState).length;
  return {
    available: !!sb,
    user: user && {id: user.id, email: user.email},
    linked: linked(),
    pending: queue.length + dirty,
    phase, // idle | syncing | offline | error
  };
}

/* ---------- 端末で起きた変更を覚えておく ---------- */
S.onChange((kind, id) => {
  (kind === 'kid' ? meta.dirtyKids : meta.dirtyState)[id] = Date.now();
  saveMeta();
  tell();
  schedule();
});

// 1問答えるたびに呼ぶ（ログインしていなくても端末にためておき、ログインしたら送る）
export function logAnswer(kidId, mode, kanji, correct) {
  if (!kidId) return;
  queue.push({client_id: crypto.randomUUID(), kid_id: kidId, at: new Date().toISOString(), mode, kanji: kanji || null, correct: !!correct});
  if (queue.length > QMAX) queue.splice(0, queue.length - QMAX);
  saveQueue();
}

/* ---------- 送受信 ---------- */
const isNet = e => !navigator.onLine || /fetch|network|load failed|internet/i.test(String(e && (e.message || e.name) || ''));
async function q(p) { const {data, error} = await p; if (error) throw error; return data; }
const clearDirty = (box, id, stamp) => { if (box[id] === stamp) delete box[id]; };

const fromRow = r => ({srs: r.srs || {}, passed: r.passed || {}, chars: r.chars || ['fude'], days: r.days || {}, correct: r.correct || 0, settings: r.settings || {}, u: Number(r.client_ts) || 0});
const STATE_COLS = 'kid_id,srs,passed,chars,days,correct,settings,client_ts';
const toRow = (id, st) => ({kid_id: id, srs: st.srs, passed: st.passed, chars: st.chars, days: st.days, correct: st.correct, settings: st.settings || {}, client_ts: st.u || 0, updated_at: new Date().toISOString()});

async function fetchAll() {
  const [kids, states] = await Promise.all([
    q(sb.from('kids').select('id,name,color,sort')),
    q(sb.from('kid_state').select(STATE_COLS)),
  ]);
  return {kids, states};
}

async function pushKids() {
  const marks = {...meta.dirtyKids};
  const rows = Object.keys(marks).map(S.kidInfo).filter(Boolean).map(k => ({id: k.id, name: k.name, color: k.color, sort: k.sort}));
  if (rows.length) await q(sb.from('kids').upsert(rows, {onConflict: 'id'}));
  for (const id in marks) clearDirty(meta.dirtyKids, id, marks[id]);
  saveMeta();
}

// checkServer: 送る前にサーバー側の時刻を見て、サーバーのほうが新しければそちらを端末に入れる
async function pushStates(checkServer) {
  const marks = {...meta.dirtyState};
  const ids = Object.keys(marks).filter(id => S.kidInfo(id));
  for (const id in marks) if (!S.kidInfo(id)) delete meta.dirtyState[id];
  if (!ids.length) { saveMeta(); return; }
  let newer = new Set();
  if (checkServer) {
    const rows = await q(sb.from('kid_state').select('kid_id,client_ts').in('kid_id', ids));
    newer = new Set(rows.filter(r => Number(r.client_ts) > (S.stateOf(r.kid_id).u || 0)).map(r => r.kid_id));
    if (newer.size) {
      const full = await q(sb.from('kid_state').select(STATE_COLS).in('kid_id', [...newer]));
      for (const r of full) S.putState(r.kid_id, fromRow(r));
      fire('remote');
    }
  }
  const rows = ids.filter(id => !newer.has(id)).map(id => toRow(id, S.stateOf(id)));
  if (rows.length) await q(sb.from('kid_state').upsert(rows, {onConflict: 'kid_id'}));
  for (const id of ids) clearDirty(meta.dirtyState, id, marks[id]);
  saveMeta();
}

async function flushQueue() {
  for (;;) {
    const batch = queue.slice(0, BATCH);
    if (!batch.length) return;
    const rows = batch.filter(r => S.kidInfo(r.kid_id)); // 端末にいない子の行は送れないので捨てる
    if (rows.length) await q(sb.from('activity_log').upsert(rows, {onConflict: 'client_id', ignoreDuplicates: true}));
    const sent = new Set(batch.map(r => r.client_id));
    queue = queue.filter(r => !sent.has(r.client_id));
    saveQueue();
    tell();
  }
}

// サーバーの内容を端末に取りこむ（状態は client_ts が新しいほうを残す）
async function pull() {
  const {kids, states} = await fetchAll();
  let changed = false;
  const onServer = new Set(kids.map(k => k.id));
  for (const k of kids) {
    if (meta.dirtyKids[k.id]) continue;
    const L = S.kidInfo(k.id);
    if (!L || L.name !== k.name || L.color !== k.color || L.sort !== k.sort) { S.putKid(k); changed = true; }
  }
  const hasState = new Set();
  for (const r of states) {
    hasState.add(r.kid_id);
    const st = S.stateOf(r.kid_id);
    if (!st) continue;
    const ts = Number(r.client_ts) || 0;
    if (ts > (st.u || 0)) { S.putState(r.kid_id, fromRow(r)); delete meta.dirtyState[r.kid_id]; changed = true; }
    else if (ts < (st.u || 0)) meta.dirtyState[r.kid_id] = meta.dirtyState[r.kid_id] || Date.now();
  }
  for (const k of S.kids()) {
    if (!onServer.has(k.id)) meta.dirtyKids[k.id] = meta.dirtyKids[k.id] || Date.now();
    if (!hasState.has(k.id)) meta.dirtyState[k.id] = meta.dirtyState[k.id] || Date.now();
  }
  saveMeta();
  if (changed) fire('remote');
}

// 同期の作業は1つずつ順番に行う
let chain = Promise.resolve();
function run(job) {
  const p = chain.then(async () => {
    if (!linked()) return;
    if (!navigator.onLine) { phase = 'offline'; tell(); return; }
    phase = 'syncing'; tell();
    try { await job(); phase = 'idle'; }
    catch (e) { phase = isNet(e) ? 'offline' : 'error'; console.warn('sync:', e && e.message || e); }
    tell();
  });
  chain = p.catch(() => {});
  return p;
}
// 起動時・ネットが戻ったとき：送る → 受け取る → 送る
export const syncAll = () => run(async () => {
  await pushKids();
  await pull();
  await pushKids();
  await pushStates(false);
  await flushQueue();
  lastFull = Date.now();
});
// 記録が変わったとき（1秒待ってまとめて送る）。1問ごとの記録は数件たまってから送る。
// 数件たまらなくても、操作が20秒ないときは残りを送る
let timer = null, idle = null;
function schedule() {
  clearTimeout(timer);
  timer = setTimeout(() => run(async () => {
    await pushKids();
    await pushStates(true);
    if (queue.length >= SEND_EVERY) await flushQueue();
  }), 1000);
  clearTimeout(idle);
  idle = setTimeout(flushAll, 20000);
}
// 残りをすぐ全部送る（保護者メニューを開いたとき・アプリを閉じるとき）
export const flushAll = () => run(async () => { await pushKids(); await pushStates(true); await flushQueue(); });

/* ---------- ログインしたとき：端末の子どもとアカウントの子どもをつなぐ ---------- */
let cache = null;
// アカウントの子どもと、アカウントにまだない端末の子どもを返す
export async function prepareAttach() {
  if (meta.owner && meta.owner !== user.id) { // 別のアカウントの記録が残っていたら消して切り替える
    S.clearAll(); queue = []; saveQueue(); meta = blankMeta(); saveMeta();
  }
  cache = await fetchAll();
  const onServer = new Set(cache.kids.map(k => k.id));
  return {
    server: [...cache.kids].sort((a, b) => a.sort - b.sort),
    local: S.kids().filter(k => !onServer.has(k.id)),
  };
}
// mapping: {端末の子のid: 同じ子にするアカウントの子のid（別の子なら ''）}
export async function attach(mapping = {}) {
  const {kids, states} = cache;
  const stateOn = Object.fromEntries(states.map(r => [r.kid_id, r]));
  const onServer = new Set(kids.map(k => k.id));
  const locals = S.kids().filter(k => !onServer.has(k.id)).map(k => ({...k, st: S.stateOf(k.id)}));
  for (const k of locals) S.removeKid(k.id);
  for (const k of kids) {
    if (S.kidInfo(k.id)) continue; // 端末にもう同じ子がいる → あとの pull で新しいほうを残す
    S.putKid(k);
    if (stateOn[k.id]) S.putState(k.id, fromRow(stateOn[k.id]));
  }
  const names = new Set(S.kids().map(k => k.name)), colors = new Set(S.kids().map(k => k.color));
  let sort = S.kids().reduce((m, k) => Math.max(m, k.sort + 1), 0);
  const remap = {}, now = Date.now();
  for (const k of locals) {
    const to = mapping[k.id];
    if (to && S.kidInfo(to)) {
      S.putState(to, S.mergeState(S.stateOf(to), k.st));
      meta.dirtyState[to] = now;
      remap[k.id] = to;
      continue;
    }
    let name = k.name;
    for (let i = 2; names.has(name); i++) name = [...k.name].slice(0, S.NAME_MAX - String(i).length).join('') + i;
    names.add(name);
    const color = colors.has(k.color) ? (S.COLOR_LIST.find(c => !colors.has(c)) || k.color) : k.color;
    colors.add(color);
    S.putKid({id: k.id, name, color, sort: sort++});
    S.putState(k.id, {...k.st, u: now});
    meta.dirtyKids[k.id] = now;
    meta.dirtyState[k.id] = now;
  }
  for (const r of queue) if (remap[r.kid_id]) r.kid_id = remap[r.kid_id];
  saveQueue();
  meta.owner = user.id;
  saveMeta();
  cache = null;
  tell();
  await syncAll();
}

/* ---------- ログイン・ログアウト ---------- */
const AUTH_MSG = {
  invalid_credentials: 'メールアドレスかパスワードがちがいます',
  email_not_confirmed: '確認メールのリンクを押してから、ログインしてください',
  user_already_exists: 'このメールアドレスはもう登録されています。ログインしてください',
  weak_password: 'パスワードをもっと長く、ふくざつにしてください',
  signup_disabled: '新しいアカウントは作れない設定になっています',
  over_email_send_rate_limit: 'しばらく待ってから、もう一度ためしてください',
  over_request_rate_limit: 'しばらく待ってから、もう一度ためしてください',
};
const authMsg = e => AUTH_MSG[e.code] || (isNet(e) || e.name === 'AuthRetryableFetchError' ? 'インターネットにつながっていません' : `うまくいきませんでした（${e.message}）`);

export async function login(email, password) {
  if (!sb) return {ok: false, msg: 'ログイン機能を読みこめませんでした'};
  const {error} = await sb.auth.signInWithPassword({email, password});
  return error ? {ok: false, msg: authMsg(error)} : {ok: true};
}
export async function signup(email, password) {
  if (!sb) return {ok: false, msg: 'ログイン機能を読みこめませんでした'};
  const {data, error} = await sb.auth.signUp({email, password, options: {emailRedirectTo: location.origin + location.pathname}});
  if (error) return {ok: false, msg: authMsg(error)};
  return {ok: true, confirm: !data.session};
}
// ログアウト：この端末から子どもの名前と記録を消す（アカウントには残る）
export async function logout() {
  try { if (sb) await sb.auth.signOut({scope: 'local'}); } catch (e) {}
  try { localStorage.removeItem(AUTH_KEY); } catch (e) {} // ネットにつながっていなくても確実にログアウトする
  user = null;
  queue = []; saveQueue();
  meta = blankMeta(); saveMeta();
  S.clearAll();
}

/* ---------- 起動 ---------- */
export async function init() {
  if (!sb) return status();
  try {
    const {data} = await Promise.race([sb.auth.getSession(), new Promise(r => setTimeout(() => r({data: {}}), 4000))]);
    user = data && data.session ? data.session.user : null;
  } catch (e) { user = null; }
  sb.auth.onAuthStateChange((ev, session) => {
    const u = session ? session.user : null;
    if (ev === 'SIGNED_OUT') { user = null; tell(); return; }
    if (!u) return;
    const isNew = !user || user.id !== u.id;
    user = u;
    tell();
    if (isNew) setTimeout(() => fire('signedIn'), 0); // この中で Supabase を呼ぶと止まることがあるので、あとで呼ぶ
  });
  window.addEventListener('online', () => syncAll());
  window.addEventListener('offline', () => { phase = 'offline'; tell(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushAll();
    else if (Date.now() - lastFull > 60000) syncAll();
  });
  tell();
  return status();
}
