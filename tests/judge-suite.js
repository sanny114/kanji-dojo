// 判定の回帰テストで使う「線のシミュレーション」。ブラウザの中で動かす。
// 乱数は種を固定しているので、判定の中身が同じなら毎回まったく同じ結果になる。
// mode: 'module'（分割後のアプリ）または 'legacy'（元の1ファイル版。window.__judge と K を使う）
// grades: 調べる学年（module のとき。基準と比べるのは5年生）
export async function judgeSuite(mode, grades = [5]) {
  const api = mode === 'module' ? await import('/js/judge.js') : window.__judge;
  let K, KS;
  if (mode === 'module') { const D = await import('/js/data.js'); await D.loadGrades(grades); K = D.K; KS = grades.flatMap(g => D.GL[g]); }
  else { K = (0, eval)('K'); KS = Object.keys(K); }
  let seed = 12345;
  const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('style', 'position:absolute;width:0;height:0');
  const path = document.createElementNS(NS, 'path');
  svg.append(path); document.body.append(svg);
  // 指でなぞったときのように、1.5px ごとに点を打つ
  const dense = d => { path.setAttribute('d', d); const L = path.getTotalLength(); const n = Math.max(8, Math.round(L / 1.5)); return Array.from({length: n + 1}, (_, i) => { const q = path.getPointAtLength(L * i / n); return {x: q.x, y: q.y}; }); };
  const shift = (pts, max, amp) => { const dx = (rnd() * 2 - 1) * max, dy = (rnd() * 2 - 1) * max; return pts.map(q => ({x: q.x + dx + (rnd() * 2 - 1) * amp, y: q.y + dy + (rnd() * 2 - 1) * amp})); };

  const out = {}, st = {ok: 0, okN: 0, later: 0, laterN: 0, rev: 0, revN: 0}, misses = {ok: [], later: [], rev: []};
  for (const k of KS) {
    const EX = api.expected(k), P = K[k].p.map(dense);
    let s = '';
    for (let i = 0; i < EX.length; i++) {
      // 正しく書いた線: そのまま・±5pxずらし＋小さなゆれ・±5pxずらし＋大きめのゆれ
      for (const [max, amp] of [[0, 1], [5, 1.5], [5, 3]]) {
        const r = api.judge(EX, i, shift(P[i], max, amp), false);
        s += r.ok ? '1' : '0'; st.okN++; if (r.ok) st.ok++; else misses.ok.push(`${k}:${i + 1}画目(±${max},ゆれ${amp})`);
      }
      // 後の画を先に書いた（書き順ちがい）
      for (let j = i + 1; j < EX.length; j++) {
        const r = api.judge(EX, i, shift(P[j], 3, 1), false);
        s += r.ok ? '1' : '0'; st.laterN++; if (!r.ok) st.later++; else misses.later.push(`${k}:${i + 1}画目に${j + 1}画目`);
      }
      // 逆向き（短い点の画は向きを見ない仕様なので対象外）
      if (EX[i].L >= 20) {
        const r = api.judge(EX, i, shift([...P[i]].reverse(), 3, 1), false);
        s += r.ok ? '1' : '0'; st.revN++; if (!r.ok) st.rev++; else misses.rev.push(`${k}:${i + 1}画目`);
      }
    }
    out[k] = s;
  }
  svg.remove();
  return {results: out, stats: st, misses};
}
