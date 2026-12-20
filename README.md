# かんじ道場

小学1〜6年生で習う漢字1026字を、指で書いて練習するWebアプリです。学年は子どもごとに選べます（いくつでも）。iPadでの利用を想定しています。

https://sanny114.github.io/kanji-dojo/

- かきとり（1画ずつ書き順と向きを判定）・なぞり練習・ふくしゅう
- 部首パズル・読み・熟語・送りがな・同音の使い分けのクイズ（4年生・5年生）
- スタンプカレンダーと、条件を満たすと仲間になるキャラクター
- 子どもごとに記録を分けて保存。保護者がログインすると、複数の端末で記録を共有できます

## しくみ

- ビルドなしの静的サイト（HTML・CSS・JavaScriptのES Modules）。GitHub Pagesで公開しています
- 記録はまず端末（localStorage）に保存し、ログインしているときは [Supabase](https://supabase.com/) にも送ります
  - 電波がないあいだの記録は端末にためておき、つながったときに送ります
  - データは Row Level Security で、ログインした本人の行だけを読み書きできるようにしています
- ログインせずに使うこともできます（その端末だけに保存）

| 場所 | 中身 |
|---|---|
| `index.html` | 画面の骨組み |
| `css/style.css` | 見た目 |
| `js/app.js` | 画面と操作 |
| `js/judge.js` | 書き順の判定 |
| `js/store.js` | 端末への保存（子どもと記録） |
| `js/sync.js` | ログインと Supabase との同期 |
| `js/config.js` | Supabase の接続先（公開してよい publishable key のみ） |
| `js/characters.js` | キャラクター |
| `js/data.js` | 漢字データの読みこみ（選んだ学年のファイルだけ読む） |
| `data/g1.js`〜`g6.js` | 学年ごとの漢字・書き順・読み・例の言葉・クイズのデータ |
| `data/radn.js` | 部首・部品の名前 |
| `tools/` | データの作り方（`build-kanji.mjs`）とチェック（`check-words.mjs`・`check-quiz.mjs`）。5年生の `data/g5.js` は作り直さずに手で直す |
| `vendor/supabase.js` | supabase-js 2.120.0（固定版） |
| `supabase/schema.sql` | Supabase のテーブル定義（適用済み・参照用） |
| `tests/` | 自動テスト（Playwright） |

## キャラクター画像の差し替え

`assets/characters/{id}.png` を置くと、その画像に差し替わります。置いていないキャラクターは、これまでどおりプログラムで描いた絵を使います。まだ仲間になっていないキャラクターは、画像を自動でシルエットにして表示します。

| id | 名前 |
|---|---|
| `fude` | ふでまる |
| `usa` | すずぴょん |
| `neko` | もじにゃん |
| `tori` | ことりん |
| `hana` | はなっぴ |
| `kuma` | くまごろう |
| `hoshi` | ほしぽん |
| `kumo` | くもじい |
| `ryu` | りゅうた |
| `kira` | きらりん |

画像は正方形で、背景を透明にしてください。

## 手元で動かす

Node.js が必要です。

```sh
npm install
npx playwright install chromium   # 初回だけ
npm run serve                     # http://localhost:4173 で開く
npm test                          # 自動テスト
```

`npm test` は本番の Supabase には接続しません（テスト用の仮サーバーを使います）。本番での確認は、テスト用アカウントを環境変数で渡したときだけ動きます。

```sh
PROD_TEST=1 T1_EMAIL=... T1_PW=... T2_EMAIL=... T2_PW=... npx playwright test tests/prod.spec.js
```

書き順判定（`js/judge.js`）のしきい値を変えたときは、`tests/judge.spec.js` で5年生193字・全画の判定結果が基準と変わっていないかを確かめてください。

## Supabase の設定

- テーブル定義は `supabase/schema.sql` です。変更するときは、新しいマイグレーションとして追加します
- `service_role` キーは、リポジトリやブラウザ側のコードに絶対に入れないでください
- Authentication → URL Configuration の Site URL を `https://sanny114.github.io/kanji-dojo/` にしておくと、確認メールのリンクからアプリに戻れます

## ライセンス

- プログラム：MIT License（`LICENSE`）
- 書き順データ：[KanjiVG](https://kanjivg.tagaini.net/)（copyright Ulrich Apel）、[CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)
- 読みデータ（音読み・訓読み）：[KANJIDIC](https://www.edrdg.org/wiki/index.php/KANJIDIC_Project) を [EDRDG のライセンス](https://www.edrdg.org/edrdg/licence.html)にしたがって使っています（[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)）
- この2つをもとにした `data/g1.js`〜`g6.js` は、それぞれ全体を CC BY-SA 4.0 で配布します（KanjiVG の CC BY-SA 3.0 は、新しい版のライセンスで配布することを認めています）
- supabase-js：MIT License（`vendor/supabase-js-LICENSE.txt`）
- フォント：Google Fonts の Klee One・Yomogi（SIL Open Font License）を Google から読み込んでいます
