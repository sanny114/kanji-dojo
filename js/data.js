// 漢字データ。選んだ学年のファイル（data/g1.js〜g6.js）だけを読みこみ、K にまとめる
export {RADN} from '../data/radn.js';
export const GRADES = [1, 2, 3, 4, 5, 6];
export const QUIZ_GRADES = [4, 5]; // 4択クイズ（読み・熟語／送りがな／使い分け／部首パズル）がある学年
export const K = {};  // 字 → 書き順・読みなど（読みこんだ学年のぶん）
export const GL = {}; // 学年 → 字の一覧（配当表の順）
export const GR = {}; // 字 → 学年
export const QD = {}; // 学年 → {OKURI, DOUON}
const loading = {};
export function loadGrades(gs) {
  return Promise.all(gs.map(g => loading[g] ||= import(`../data/g${g}.js`).then(m => {
    Object.assign(K, m.K);
    GL[g] = Object.keys(m.K);
    for (const k of GL[g]) GR[k] = g;
    QD[g] = {OKURI: m.OKURI || [], DOUON: m.DOUON || []};
  }, e => { delete loading[g]; throw e; }))); // 読みこめなかったときは、次にもう一度ためす
}
// 学年の表示（例：5年生、4・5年生、1〜6年生）
export function gradeLabel(gs) {
  const a = [...gs].sort((x, y) => x - y), runs = [];
  for (const g of a) { const r = runs.at(-1); if (r && r[1] === g - 1) r[1] = g; else runs.push([g, g]); }
  return runs.flatMap(([s, e]) => e - s >= 2 ? [`${s}〜${e}`] : s === e ? [s] : [s, e]).join('・') + '年生';
}
