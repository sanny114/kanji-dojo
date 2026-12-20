// 子どもの登録と、子どもごとの学習記録を端末（localStorage）に保存する。
// 子どものIDは最初から uuid にしておき、ログイン後はそのまま Supabase の kids.id として使う。
const KEY = 'kanji-dojo-v1';
const COLORS = ['#ff5d73', '#3a9bff', '#16a38a', '#ff9f1c', '#7a5cff', '#e0468b'];
export const NAME_MAX = 20;

// settings: {notyet: {字: 時刻}（「習ってない」にした字）, grades: [選んでいる学年], gu: 学年を選んだ時刻}
export const blankState = () => ({srs: {}, days: {}, correct: 0, passed: {}, chars: ['fude'], settings: {}, u: 0});

// data.kids: [{id, name, color, sort, u}]  data.state: {kidId: {srs, days, correct, passed, chars, settings, u}}
let data = {kids: [], state: {}};
try {
  const j = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (j && Array.isArray(j.kids)) data = {kids: j.kids, state: j.state || {}};
} catch (e) {}
for (const k of data.kids) data.state[k.id] = {...blankState(), ...data.state[k.id]};

let cur = null;
const listeners = [];
export const onChange = fn => listeners.push(fn);
const emit = (kind, id) => { for (const fn of listeners) try { fn(kind, id); } catch (e) {} };

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) {}
}

export const kids = () => [...data.kids].sort((a, b) => a.sort - b.sort);
export const kidInfo = id => data.kids.find(k => k.id === id) || null;
export const curId = () => cur;
export const setCur = id => { cur = kidInfo(id) ? id : null; };
export const kid = () => data.state[cur];
export const stateOf = id => data.state[id];

// 学習記録を保存（いま選んでいる子）
export function save(id = cur) {
  if (!data.state[id]) return;
  data.state[id].u = Date.now();
  persist();
  emit('state', id);
}

// 名前のチェック：前後の空白を除いて1〜20文字、同じ名前は登録しない
export function checkName(name, exceptId) {
  const n = String(name || '').trim();
  if (!n) return {ok: false, msg: '名前を入れてください'};
  if ([...n].length > NAME_MAX) return {ok: false, msg: `名前は${NAME_MAX}文字までです`};
  if (data.kids.some(k => k.id !== exceptId && k.name === n)) return {ok: false, msg: '同じ名前の子がもういます'};
  return {ok: true, name: n};
}

export function addKid(name) {
  const c = checkName(name);
  if (!c.ok) return c;
  const used = new Set(data.kids.map(k => k.color));
  const color = COLORS.find(x => !used.has(x)) || COLORS[data.kids.length % COLORS.length];
  const sort = data.kids.reduce((m, k) => Math.max(m, k.sort + 1), 0);
  const k = {id: crypto.randomUUID(), name: c.name, color, sort, u: Date.now()};
  data.kids.push(k);
  data.state[k.id] = blankState();
  persist();
  emit('kid', k.id);
  return {ok: true, kid: k};
}

export function renameKid(id, name) {
  const k = kidInfo(id);
  if (!k) return {ok: false, msg: '見つかりません'};
  const c = checkName(name, id);
  if (!c.ok) return c;
  if (k.name === c.name) return {ok: true, kid: k};
  k.name = c.name; k.u = Date.now();
  persist();
  emit('kid', id);
  return {ok: true, kid: k};
}

// ---- 同期用（sync.js から使う）。ここでの変更は「この端末で起きた変更」として通知しない ----
export const COLOR_LIST = COLORS;

// サーバーにある子どもを端末に反映する（なければ追加）
export function putKid(k) {
  const L = kidInfo(k.id);
  if (L) Object.assign(L, {name: k.name, color: k.color, sort: k.sort});
  else {
    data.kids.push({id: k.id, name: k.name, color: k.color, sort: k.sort, u: 0});
    data.state[k.id] = data.state[k.id] || blankState();
  }
  persist();
}
export function putState(id, st) {
  data.state[id] = {...blankState(), ...st};
  persist();
}
export function removeKid(id) {
  data.kids = data.kids.filter(k => k.id !== id);
  delete data.state[id];
  if (cur === id) cur = null;
  persist();
}
export function clearAll() {
  data = {kids: [], state: {}};
  cur = null;
  persist();
}

// 同じ子の記録を2つ合わせる：書けた字・スタンプの日・なかまは合わせる、正解数は足す、
// 漢字ごとの復習予定は次の予定日が遅いほう（同じ日なら段階が進んでいるほう）を残し、◯△の回数は足す
// 設定はアカウント側（a）を残し、「習ってない」の字は合わせる。学年はあとから選んだほうを残す
export function mergeState(a, b) {
  const sa = a.settings || {}, sb = b.settings || {}, sg = (sb.gu || 0) > (sa.gu || 0) ? sb : sa;
  const srs = {...a.srs};
  for (const [k, s] of Object.entries(b.srs)) {
    const t = srs[k];
    if (!t) { srs[k] = s; continue; }
    const sd = s.due || '', td = t.due || '';
    const later = sd > td || (sd === td && (s.b || 0) > (t.b || 0)) ? s : t;
    srs[k] = {...later, ok: (t.ok || 0) + (s.ok || 0), ng: (t.ng || 0) + (s.ng || 0)};
  }
  const days = {...a.days};
  for (const [d, v] of Object.entries(b.days)) {
    const t = days[d];
    days[d] = t ? {c: (t.c || 0) + (v.c || 0), w: (t.w || 0) + (v.w || 0)} : v;
  }
  return {
    srs, days,
    correct: (a.correct || 0) + (b.correct || 0),
    passed: {...a.passed, ...b.passed},
    chars: [...new Set([...a.chars, ...b.chars])],
    settings: {...sb, ...sa, notyet: {...sb.notyet, ...sa.notyet}, ...(sg.grades ? {grades: sg.grades, gu: sg.gu} : {})},
    u: Date.now(),
  };
}
