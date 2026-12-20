// 例の言葉（tools/words/g{学年}.json）を機械でチェックする。
// 使い方: node tools/check-words.mjs <JMdict_e> <kanjidic2.xml> [学年...]
//   JMdict_e: http://ftp.edrdg.org/pub/Nihongo/JMdict_e.gz （言葉と読みが辞書にあるかの確認だけに使う）
// 学年を省くと1〜6年すべて（5年は data/g5.js から読む）。
// チェックすること:
//   1. その学年までに習う漢字だけで書けているか
//   2. 言葉にその字が入っているか・読みがひらがなだけか
//   3. 言葉と読みの組み合わせが JMdict にあるか（ない・よく使う言葉の印がないものは知らせる）
//   4. 「その字の読み」が KANJIDIC の読み（にごる・つまる形も含む）か、言葉の読みの正しい位置にあるか
//   5. 同じ学年で同じ言葉を使っていないか
//   6. その字を同じ読みの別の字に入れかえても言葉になってしまわないか（例：健康の健と、検査の検）
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [jmFile, kdicFile, ...gradeArgs] = process.argv.slice(2);
if (!jmFile || !kdicFile) { console.error('使い方: node tools/check-words.mjs <JMdict_e> <kanjidic2.xml> [学年...]'); process.exit(1); }
const GRADES = JSON.parse(fs.readFileSync(path.join(root, 'tools/grades.json'), 'utf8'));
const LV = {};
for (const g in GRADES) for (const c of GRADES[g]) LV[c] = +g;
const targets = gradeArgs.length ? gradeArgs : ['1', '2', '3', '4', '5', '6'];
const hira = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));

// JMdict: 書き方 → {読み: よく使う言葉か}
const JM = {};
for (const m of fs.readFileSync(jmFile, 'utf8').matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
  const e = m[1];
  const kebs = [...e.matchAll(/<k_ele>([\s\S]*?)<\/k_ele>/g)].map(x => ({k: x[1].match(/<keb>(.+?)<\/keb>/)[1], pri: /<ke_pri>/.test(x[1])}));
  if (!kebs.length) continue;
  for (const x of e.matchAll(/<r_ele>([\s\S]*?)<\/r_ele>/g)) {
    const reb = hira(x[1].match(/<reb>(.+?)<\/reb>/)[1]);
    if (/<re_nokanji\/>/.test(x[1])) continue;
    const restr = [...x[1].matchAll(/<re_restr>(.+?)<\/re_restr>/g)].map(y => y[1]);
    const rpri = /<re_pri>/.test(x[1]);
    for (const kb of kebs) {
      if (restr.length && !restr.includes(kb.k)) continue;
      (JM[kb.k] ||= {})[reb] = (JM[kb.k][reb] || false) || (kb.pri && rpri) || (kb.pri && !rpri && !/<re_pri>/.test(e));
    }
  }
}

// 都道府県名は JMdict にないことがあるので、ここに読みを持っておく
const PREF = '北海道ほっかいどう 青森あおもり 岩手いわて 宮城みやぎ 秋田あきた 山形やまがた 福島ふくしま 茨城いばらき 栃木とちぎ 群馬ぐんま 埼玉さいたま 千葉ちば 東京とうきょう 神奈川かながわ 新潟にいがた 富山とやま 石川いしかわ 福井ふくい 山梨やまなし 長野ながの 岐阜ぎふ 静岡しずおか 愛知あいち 三重みえ 滋賀しが 京都きょうと 大阪おおさか 兵庫ひょうご 奈良なら 和歌山わかやま 鳥取とっとり 島根しまね 岡山おかやま 広島ひろしま 山口やまぐち 徳島とくしま 香川かがわ 愛媛えひめ 高知こうち 福岡ふくおか 佐賀さが 長崎ながさき 熊本くまもと 大分おおいた 宮崎みやざき 鹿児島かごしま 沖縄おきなわ';
for (const s of PREF.split(' ')) { const [, k, r] = s.match(/^(\P{Script=Hiragana}+)(\p{Script=Hiragana}+)$/u); (JM[k] ||= {})[r] = true; }

// KANJIDIC2: 字 → 読み（音はひらがな、訓は送りがなを除いた部分）
const KD = {};
for (const m of fs.readFileSync(kdicFile, 'utf8').matchAll(/<character>\s*<literal>(.+?)<\/literal>([\s\S]*?)<\/character>/g)) {
  const rs = [...m[2].matchAll(/<reading r_type="ja_(?:on|kun)">(.+?)<\/reading>/g)].map(x => hira(x[1]).replace(/-/g, ''));
  KD[m[1]] = new Set(rs.flatMap(s => [s.replace(/\..*$/, ''), s.replace('.', '')]));
}
const VOICE = {か:'が',き:'ぎ',く:'ぐ',け:'げ',こ:'ご',さ:'ざ',し:'じ',す:'ず',せ:'ぜ',そ:'ぞ',た:'だ',ち:'ぢ',つ:'づ',て:'で',と:'ど',は:'ば',ひ:'び',ふ:'ぶ',へ:'べ',ほ:'ぼ'};
const PSND = {は:'ぱ',ひ:'ぴ',ふ:'ぷ',へ:'ぺ',ほ:'ぽ'};
// その字の読みとして認める形（にごる・半だく・つまる・ち→じ/つ→ず）
function forms(c) {
  const out = new Set();
  for (const s of KD[c] || []) {
    const v = [s];
    if (VOICE[s[0]]) v.push(VOICE[s[0]] + s.slice(1));
    if (PSND[s[0]]) v.push(PSND[s[0]] + s.slice(1));
    if (s[0] === 'ち') v.push('じ' + s.slice(1));
    if (s[0] === 'つ') v.push('ず' + s.slice(1));
    for (const x of v) { out.add(x); if (/[つちくき]$/.test(x)) out.add(x.slice(0, -1) + 'っ'); }
  }
  return out;
}

// 同じ読みの別の字に入れかえても、同じ読みの言葉になってしまうもの（かきとりで迷う・クイズで答えが2つになる）
const ALL = Object.keys(LV), FORMS = {};
for (const x of ALL) FORMS[x] = forms(x);
function homophones(w, r, kr, c) {
  const out = [];
  for (const x of ALL) {
    if (x === c || !FORMS[x].has(kr)) continue;
    const w2 = w.replace(c, x);
    if (JM[w2] && r in JM[w2]) out.push(w2 + (JM[w2][r] ? '' : '（まれ）'));
  }
  return out;
}

let total = 0, ng = 0, warnN = 0;
for (const g of targets) {
  const wf = path.join(root, `tools/words/g${g}.json`);
  let W;
  if (g === '5') { // 5年生は data/g5.js から読む（作り直さないため）
    const {K} = await import(new URL(`file:///${path.join(root, 'data/g5.js').replace(/\\/g, '/')}`));
    W = Object.fromEntries(Object.entries(K).map(([c, e]) => [c, e.w]));
  } else if (!fs.existsSync(wf)) { console.log(`${g}年: tools/words/g${g}.json がない`); continue; }
  else W = JSON.parse(fs.readFileSync(wf, 'utf8'));
  const errs = [], warns = [], seen = {};
  const missing = [...GRADES[g]].filter(c => !W[c]);
  if (missing.length) errs.push(`言葉がない字: ${missing.join('')}`);
  for (const c of Object.keys(W)) if (!GRADES[g].includes(c)) errs.push(`${c}: ${g}年の字ではない`);
  for (const c of [...GRADES[g]]) {
    if (!W[c]) continue;
    total++;
    const [w, r, kr] = W[c], E = [], A = [];
    const kj = [...w].filter(x => /[\u4e00-\u9fff々]/.test(x));
    const over = kj.filter(x => !(LV[x] <= +g));
    if (over.length) E.push(`${g}年までに習わない字 ${over.join('')}`);
    if (!w.includes(c)) E.push('言葉にその字がない');
    if ([...w].filter(x => x === c).length > 1) A.push('その字が2回ある');
    if (!/^[ぁ-んー]+$/.test(r) || !/^[ぁ-んー]+$/.test(kr)) E.push('読みがひらがなだけでない');
    const jm = JM[w];
    if (!jm) E.push('辞書にない言葉');
    else if (!(r in jm)) E.push(`辞書の読みとちがう（辞書: ${Object.keys(jm).join('・')}）`);
    else if (!jm[r]) A.push('よく使う言葉の印がない');
    if (!r.includes(kr)) E.push('言葉の読みに、その字の読みが入っていない');
    else {
      if (w.indexOf(c) === 0 && !r.startsWith(kr)) E.push('字が先頭なのに、読みの先頭がその字の読みでない');
      if (w.indexOf(c) === w.length - 1 && !r.endsWith(kr)) E.push('字が最後なのに、読みの最後がその字の読みでない');
    }
    if (!forms(c).has(kr)) A.push(`「${kr}」が KANJIDIC の読みにない`);
    const hp = homophones(w, r, kr, c);
    if (hp.length) A.push(`同じ読みで ${hp.join('・')} とも書ける`);
    (seen[w] ||= []).push(c);
    if (E.length) errs.push(`${c} ${w}（${r}／${kr}）: ${E.join('・')}`);
    if (A.length) warns.push(`${c} ${w}（${r}／${kr}）: ${A.join('・')}`);
  }
  for (const [w, cs] of Object.entries(seen)) if (cs.length > 1) warns.push(`${w}: ${cs.join('')} で同じ言葉`);
  ng += errs.length; warnN += warns.length;
  console.log(`\n== ${g}年（${Object.keys(W).length}/${GRADES[g].length}字）: まちがい ${errs.length}・要確認 ${warns.length}`);
  for (const x of errs) console.log('  ×', x);
  for (const x of warns) console.log('  △', x);
}
console.log(`\n合計 ${total}字・まちがい ${ng}・要確認 ${warnN}`);
process.exitCode = ng ? 1 : 0;
