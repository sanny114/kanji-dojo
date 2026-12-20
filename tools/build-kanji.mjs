// 学年ごとの漢字データ（data/g1.js〜g6.js）を作る。
// 使い方: node tools/build-kanji.mjs <KanjiVGのkanjiフォルダ> <kanjidic2.xml> [学年...]
//   KanjiVG は r20250816 の main（5年生の今のデータと完全に一致する版）を使う。
//   https://github.com/KanjiVG/kanjivg/releases/tag/r20250816
//   KANJIDIC2: http://www.edrdg.org/kanjidic/kanjidic2.xml.gz
// 字の一覧は tools/grades.json（2020年度からの学年別漢字配当表）。
// 例の言葉（w）は tools/words/g{学年}.json、送りがな・使い分けの問題は tools/quiz/g{学年}.json があれば入れる。
// 部首名は tools/quiz/radn.json から data/radn.js を作る（全学年共通）。
// 5年生は前からあるデータ（読みは少し古い KANJIDIC から作ったもの）をそのまま使うので、ここでは作らない。
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [kvgDir, kdicFile, ...gradeArgs] = process.argv.slice(2);
if (!kvgDir || !kdicFile) { console.error('使い方: node tools/build-kanji.mjs <KanjiVGのkanjiフォルダ> <kanjidic2.xml> [学年...]'); process.exit(1); }
const GRADES = JSON.parse(fs.readFileSync(path.join(root, 'tools/grades.json'), 'utf8'));
const targets = gradeArgs.length ? gradeArgs : ['1', '2', '3', '4', '6'];

// KanjiVG の SVG から、書き順の線（小数1桁で切り捨て）・部首・2つの部品への分け方を取り出す
function kvgEntry(c) {
  const hex = c.codePointAt(0).toString(16).padStart(5, '0');
  const svg = fs.readFileSync(path.join(kvgDir, `${hex}.svg`), 'utf8');
  const body = svg.slice(svg.indexOf('<g id="kvg:StrokePaths'), svg.indexOf('<g id="kvg:StrokeNumbers'));
  const top = {ch: [], strokes: []}, st = [top];
  let n = 0;
  for (const m of body.matchAll(/<g\b([^>]*)>|<\/g>|<path\b([^>]*)\/>/g)) {
    if (m[0] === '</g>') { st.pop(); continue; }
    if (m[1] !== undefined) {
      const a = {};
      for (const x of m[1].matchAll(/([\w:]+)="([^"]*)"/g)) a[x[1]] = x[2];
      const g = {a, ch: [], strokes: []};
      st.at(-1).ch.push(g); st.push(g); continue;
    }
    for (const g of st) g.strokes.push(n);
    st.at(-1).ch.push({path: m[2].match(/\sd="([^"]*)"/)[1]}); n++;
  }
  const paths = [];
  (function walk(g) { for (const x of g.ch) x.path !== undefined ? paths.push(x.path) : walk(x); })(top);
  const kg = top.ch[0].ch[0];
  let rad = kg.a['kvg:radical'] ? kg.a['kvg:element'] : null;
  (function walk(g) { for (const x of g.ch) { if (rad) return; if (x.a && x.a['kvg:radical']) rad = x.a['kvg:element'] || null; if (x.ch) walk(x); } })(kg);
  const kids = kg.ch;
  const parts = kids.length === 2 && kids.every(x => x.a && x.a['kvg:position'])
    ? kids.map(x => [x.a['kvg:element'] || null, x.a['kvg:position'], x.strokes]) : null;
  return {p: paths.map(d => d.replace(/(\.\d)\d+/g, '$1')), rad, parts};
}

// KANJIDIC2 から音読み（ひらがなに直す）・訓読み（送りがなは「.」区切りのまま）と画数を取り出す
const KD = {};
for (const m of fs.readFileSync(kdicFile, 'utf8').matchAll(/<character>\s*<literal>(.+?)<\/literal>([\s\S]*?)<\/character>/g)) {
  const r = t => [...m[2].matchAll(new RegExp(`<reading r_type="${t}">(.+?)</reading>`, 'g'))].map(x => x[1]);
  KD[m[1]] = {on: r('ja_on').map(s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60))), kun: r('ja_kun'),
    strokes: +(m[2].match(/<stroke_count>(\d+)<\/stroke_count>/) || [])[1]};
}

const HEAD = `// 書き順データ: KanjiVG (https://kanjivg.tagaini.net) CC BY-SA 3.0
// 読みデータ: KANJIDIC (https://www.edrdg.org/wiki/index.php/KANJIDIC_Project) EDRDG のライセンスにしたがって使用 (https://www.edrdg.org/edrdg/licence.html) CC BY-SA 4.0
// このファイル全体は CC BY-SA 4.0 で配布
`;
for (const g of targets) {
  const wf = path.join(root, `tools/words/g${g}.json`);
  const W = fs.existsSync(wf) ? JSON.parse(fs.readFileSync(wf, 'utf8')) : {};
  const K = {}, warn = [];
  for (const c of [...GRADES[g]]) {
    const e = kvgEntry(c), d = KD[c];
    if (!d) throw new Error(`${c} が KANJIDIC にない`);
    if (d.strokes && d.strokes !== e.p.length) warn.push(`${c}(KanjiVG ${e.p.length}画・KANJIDIC ${d.strokes}画)`);
    K[c] = {p: e.p, w: W[c] || null, on: d.on, kun: d.kun, rad: e.rad, parts: e.parts};
  }
  const qf = path.join(root, `tools/quiz/g${g}.json`);
  const Q = fs.existsSync(qf) ? JSON.parse(fs.readFileSync(qf, 'utf8')) : {};
  const OKURI = Q.okuri || [], DOUON = Q.douon || [];
  fs.writeFileSync(path.join(root, `data/g${g}.js`), `${HEAD}export const K=${JSON.stringify(K)};\nexport const OKURI=${JSON.stringify(OKURI)};\nexport const DOUON=${JSON.stringify(DOUON)};\n`);
  const noW = Object.values(K).filter(e => !e.w).length;
  console.log(`${g}年: ${Object.keys(K).length}字・例の言葉なし ${noW}字・部品あり ${Object.values(K).filter(e => e.parts).length}字・送りがな ${OKURI.length}問・使い分け ${DOUON.length}問` + (warn.length ? `・画数ちがい ${warn.join(' ')}` : ''));
}

// 部首名（全学年で使う）。tools/quiz/radn.json から data/radn.js を作る
const RADN = JSON.parse(fs.readFileSync(path.join(root, 'tools/quiz/radn.json'), 'utf8'));
fs.writeFileSync(path.join(root, 'data/radn.js'), `// 部首・部品の名前（部首パズルの部品の下と、漢字いちらんの部首に出す）\nexport const RADN=${JSON.stringify(RADN)};\n`);
console.log(`部首名: ${Object.keys(RADN).length}個`);
