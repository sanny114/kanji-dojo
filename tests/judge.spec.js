// 判定の回帰テスト：全193字×全画で、正しい線（ずらし・ゆれ付き）・後の画・逆向きを判定させ、
// 基準（tests/judge-baseline.json）と1件残らず同じ結果になることを確かめる。
// 判定を意図して変えたときだけ `UPDATE_BASELINE=1 npx playwright test judge` で基準を作り直す。
import {test, expect} from '@playwright/test';
import fs from 'node:fs';
import {judgeSuite} from './judge-suite.js';

const BASE = new URL('./judge-baseline.json', import.meta.url);

test('書き順判定が基準と同じ結果になる', async ({page}) => {
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto('/index.html');
  const r = await page.evaluate(judgeSuite, 'module');
  const {stats: s} = r;
  console.log(`正しい線の合格 ${s.ok}/${s.okN}（${(s.ok / s.okN * 100).toFixed(2)}%）`);
  console.log(`書き順ちがいの不合格 ${s.later}/${s.laterN}・逆向きの不合格 ${s.rev}/${s.revN}`);
  if (r.misses.ok.length) console.log('合格しなかった正しい線:', r.misses.ok.join(' / '));
  if (r.misses.later.length) console.log('通ってしまった書き順ちがい:', r.misses.later.join(' / '));
  if (r.misses.rev.length) console.log('通ってしまった逆向き:', r.misses.rev.join(' / '));

  if (process.env.UPDATE_BASELINE) {
    fs.writeFileSync(BASE, JSON.stringify({stats: r.stats, results: r.results}));
    return;
  }
  const base = JSON.parse(fs.readFileSync(BASE, 'utf8'));
  expect(Object.keys(r.results).length).toBe(193);
  for (const k of Object.keys(base.results)) expect(r.results[k], `${k} の判定結果`).toBe(base.results[k]);
  expect(r.stats).toEqual(base.stats);
  // 目安：正しい線はほぼすべて合格、逆向きはすべて不合格
  expect(s.ok / s.okN).toBeGreaterThan(0.98);
  expect(s.rev).toBe(s.revN);
});
