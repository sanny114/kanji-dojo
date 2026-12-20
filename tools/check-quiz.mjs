// 送りがな・使い分けの問題（tools/quiz/g{学年}.json）を機械でチェックする。
// 使い方: node tools/check-quiz.mjs <JMdict_e> [学年...]
// 送りがな: 漢字1字（その学年の字）＋ひらがなか／辞書にある書き方と読みか／
//           アプリが作るまちがいの選択肢に、辞書で正しい書き方がまぎれていないか（例：変わる と 変る）
// 使い分け: （　）が1つか／文と答えがその学年までの漢字か／答えの読みが（　）と送りがなに合うか／選択肢が3つでかぶりがないか
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [jmFile, ...gradeArgs] = process.argv.slice(2);
if (!jmFile) { console.error('使い方: node tools/check-quiz.mjs <JMdict_e> [学年...]'); process.exit(1); }
const GRADES = JSON.parse(fs.readFileSync(path.join(root, 'tools/grades.json'), 'utf8'));
const LV = {};
for (const g in GRADES) for (const c of GRADES[g]) LV[c] = +g;
const hira = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
const JM = {};
for (const m of fs.readFileSync(jmFile, 'utf8').matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
  const e = m[1];
  const kebs = [...e.matchAll(/<keb>(.+?)<\/keb>/g)].map(x => x[1]);
  for (const x of e.matchAll(/<r_ele>([\s\S]*?)<\/r_ele>/g)) {
    const reb = hira(x[1].match(/<reb>(.+?)<\/reb>/)[1]);
    const restr = [...x[1].matchAll(/<re_restr>(.+?)<\/re_restr>/g)].map(y => y[1]);
    for (const k of kebs) if (!restr.length || restr.includes(k)) (JM[k] ||= new Set()).add(reb);
  }
}
const kj = s => [...s].filter(c => /[\u4e00-\u9fff]/.test(c));
// js/app.js の qOkuri と同じ作り方で、まちがいの選択肢になりうるものを全部出す（3つ目の要素に書いた書き方は出さない）
function okuriWrong([w, r, exc = []]) {
  const k = w[0], kl = r.length - (w.length - 1), out = [];
  for (let i = 1; i <= r.length; i++) if (i !== kl) out.push(k + r.slice(i));
  return [...out, k + r].filter(x => x !== w && !exc.includes(x));
}

let ng = 0;
const targets = gradeArgs.length ? gradeArgs : [...fs.readdirSync(path.join(root, 'tools/quiz')).map(f => (f.match(/^g(\d)\.json$/) || [])[1]).filter(Boolean), '5'].sort();
for (const g of targets) {
  let Q;
  if (g === '5') { // 5年生は data/g5.js から読む（作り直さないため）
    const m = await import(new URL(`file:///${path.join(root, 'data/g5.js').replace(/\\/g, '/')}`));
    Q = {okuri: m.OKURI, douon: m.DOUON};
  } else Q = JSON.parse(fs.readFileSync(path.join(root, `tools/quiz/g${g}.json`), 'utf8'));
  const E = [], N = [], seen = {};
  for (const o of Q.okuri || []) {
    const [w, r] = o, e = [];
    if (kj(w).length !== 1 || !/^[ぁ-ん]+$/.test(w.slice(1))) e.push('漢字1字＋ひらがなでない');
    if (LV[w[0]] !== +g) e.push(`${g}年の字でない`);
    if (!JM[w]?.has(r)) e.push('辞書にない書き方か読み');
    if (r.length < 3) e.push('読みが短く、選択肢が4つにならない');
    const ok = okuriWrong(o).filter(x => JM[x]?.has(r));
    if (ok.length) e.push(`まちがいの選択肢 ${ok.join('・')} も辞書では正しい`);
    if (seen[w[0]]) N.push(`送りがな ${w}: 同じ字の問題がもうひとつある`);
    seen[w[0]] = 1;
    if (e.length) E.push(`送りがな ${w}（${r}）: ${e.join('・')}`);
  }
  for (const d of Q.douon || []) {
    const [s, a, o, h] = d, e = [];
    const ps = [...s.matchAll(/（(.+?)）/g)];
    if (ps.length !== 1) e.push('（　）が1つでない');
    const over = [...kj(s), ...kj(a)].filter(c => !(LV[c] <= +g));
    if (over.length) e.push(`${g}年までに習わない字 ${[...new Set(over)].join('')}`);
    if (ps.length === 1) {
      const okuri = a.slice(kj(a).length), after = s.slice(ps[0].index + ps[0][0].length);
      if (!/^[\u4e00-\u9fff]+[ぁ-ん]*$/.test(a)) e.push('答えの形がへん');
      else if (okuri && !after.startsWith(okuri.slice(0, Math.max(1, okuri.length - 1)))) e.push(`（　）のあとが送りがな「${okuri}」で始まっていない`); // 「挙げて」のような活用も認める
      if (!JM[a]?.has(ps[0][1] + okuri)) e.push(`辞書で「${a}」を「${ps[0][1] + okuri}」と読まない`);
    }
    if (!Array.isArray(o) || o.length !== 3 || new Set([a, ...o]).size !== 4) e.push('選択肢が3つでないか、かぶっている');
    if (!h || !h.includes(`「${a}」`)) e.push('説明に答えが入っていない');
    if (e.length) E.push(`使い分け ${s}: ${e.join('・')}`);
  }
  ng += E.length;
  console.log(`\n== ${g}年: 送りがな ${(Q.okuri || []).length}問・使い分け ${(Q.douon || []).length}問・まちがい ${E.length}`);
  for (const x of E) console.log('  ×', x);
  for (const x of N) console.log('  △', x);
}
process.exitCode = ng ? 1 : 0;
