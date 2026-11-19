# のすまど。（nosmado）

自分専用の Nostr クライアント。仕様は [docs/spec.md](docs/spec.md)。

## 動かし方

Node.js 22.17 以上（SvelteKit 3 の要件）。

```sh
npm install
npm run dev      # 開発サーバー
npm run check    # 型チェック（svelte-check）
npm test         # テスト（vitest）
npm run build    # build/ に静的出力
npm run preview  # ビルド結果の確認
```

### Cloudflare Workers に置く

まとめたーと同じく Cloudflare Workers ＋ Static Assets（`@sveltejs/adapter-cloudflare`）。設定は `wrangler.jsonc`。
Worker の入口と assets の置き場所はビルド時に adapter が `.svelte-kit/cloudflare/` に書き出し、`wrangler` はそれを読む。

Workers Builds（Git 連携）の設定（**Settings** > **Build**）。設定は「プロダクション」（`main` への push）と「プレビューのベース」（それ以外のブランチ＝PR のプレビュー）に分かれていて、**両方に** Build command が要る：

| 項目 | プロダクション | プレビューのベース |
| --- | --- | --- |
| Build command | `npm run build` | `npm run build` |
| Deploy / Preview command | `npx wrangler deploy`（既定のまま） | `npx wrangler preview`（既定のまま。`wrangler.jsonc` の `previews` が必須なので空で入れてある） |

- 「プレビューのベース」は、これから作られるブランチのプレビューのひな形。**変えても、もうプレビューがあるブランチには効かない**（そのブランチの設定は作ったときのまま残る）。ベースを直したら、PR を出しているブランチの設定も開いて Build command を確かめる。
- ビルドしないで wrangler を動かすと、`wrangler.jsonc` に assets の置き場所が無いので `The assets property … is missing the required directory property` などで失敗する（置き場所はビルド時に adapter が書き出す）。ビルドのログに `Executing user build command: npm run build` が出ているか確かめる。出ていなければ、そのビルドで使われた設定（ビルドの画面の「ビルドの設定」）とブランチの設定を見る。
- Build command が効かないときは、コマンドを `npm run build && npx wrangler preview`（本番は `… && npx wrangler deploy`）にすれば必ずビルドしてから動く。
- ダッシュボードの Worker 名と `wrangler.jsonc` の `name`（`nosmado`）は一致させる。
- 手元で Worker として確かめるときは `npm run cf:dev`（ビルドして `wrangler dev`）。ブランチのプレビューを手元から作るときは `npm run cf:preview`（ビルドして `wrangler preview`。Cloudflare へのログインが要る）。

## 構成

| 項目 | 使っているもの |
| --- | --- |
| フレームワーク | SvelteKit 3（SSRなしのSPA、トップは事前生成）＋ Svelte 5 |
| Nostr 通信 | rx-nostr ＋ @rx-nostr/crypto（署名検証） |
| ログイン・署名 | @konemono/nostr-login（拡張機能 NIP-07・NIP-46・秘密鍵 nsec）。`window.nostr` を用意する |
| 投稿 | eHagaki Full Web Component（`auto-login`）。`https://lokuyow.github.io/ehagaki/web-component/` から読み込む |
| PWA | `static/manifest.webmanifest` と `src/service-worker/`（アプリ本体だけキャッシュ） |
| ホスティング | Cloudflare Workers ＋ Static Assets（`@sveltejs/adapter-cloudflare`、`wrangler.jsonc`） |

```
src/
  lib/nostr/        通信・キャッシュ・セッション・各NIPの処理
  lib/stores/       設定・ログイン・投稿画面・画面遷移・トーストなど
  lib/components/   ノート・本文・リアクション・ピッカー・投稿シートなど
  lib/emoji/        絵文字メーカー（文字から描く・画像を縮める）
  lib/tabs/         ホーム／通知／チャンネル／グローバル／リスト
  lib/views/        プロフィール／スレッド／検索／設定（タブの上に重ねて開く）
  routes/api/ogp/   リンクプレビュー用の OGP 取得（Worker 上で動くサーバールート）
  service-worker/   Service Worker
```

## 機能と実装メモ

| 機能 | 実装 |
| --- | --- |
| タイムライン内の通知 | 通知タブに加えて、ホームTLにも自分宛ての通知（リアクション・リプライ・メンション・リポスト・引用・ザップ）を混ぜて表示。設定でオフにできる |
| リアクションへのリアクション | 通知のリアクション行と、リアクション内訳の各行から kind:7 自体にリアクションできる（`k` タグは `7`） |
| リアクション数 | 最初は出さない。各ポストの ▽ で、リアクション（絵文字ごとの数と誰が付けたか）とリポスト（誰か）の一覧を開く。開いたときだけ取得する（自分のリアクションだけは先に調べて、1タップのボタンに反映） |
| フォロー内検索 | 検索画面の「フォロー内」。NIP-50 の `authors` にフォロー一覧（500人ずつに分割）。リレーが絞らなかった場合に備えて手元でも絞る |
| 個人ページ内検索 | プロフィール画面の検索欄。`authors` にその人だけ |
| 画像・動画の圧縮投稿／画像の管理・削除 | eHagaki の画面で行う |
| チャンネルのピン留め | NIP-78 kind:30078（`d` = `nosmado/pinned-channels`、content は `{"version":1,"channels":[{"id","relays"}]}`）に保存。変更時は最新版を取り直してから書く。候補は kind:10005、または nevent / note / ID を入力 |
| スワイプでタブ切替 | 横スクロール＋scroll-snap。`scrollsnapchange` が使えないブラウザはスクロール位置で判定 |
| カスタム絵文字をその場で作る | ピッカーの「＋ 作る」（検索欄に文字があれば「＋ この文字で作る」）。「文字から」は canvas で描く（`src/lib/emoji/`。高さ 128px、背景は透明、PNG と WebP の小さい方）。並べ方とプリセットは streets（MIT）に合わせた。書体は Google Fonts（Noto Sans JP Black／M PLUS Rounded 1c ExtraBold／Noto Serif JP Black）を使う字の分だけ読み込み、読めなければ端末の書体。ショートコードは空なら `nosmado_`＋見た目のハッシュ6桁で、同じものが自分の絵文字にあればアップロードせずに使う。「画像から」はファイルを高さ 128px・幅 384px までに縮めてから送る（動く画像はそのまま）か URL を入力。アップロードは eHagaki の `uploadFile()`。追加先の初期値は「追加しない」。追加するときは kind:10030 か自分の kind:30030 に追記（最新版を取得してから、既存のタグと content はそのまま残す） |
| デフォルトリアクション | リアクションのボタン（左）を押すと1タップでデフォルトの絵文字を送る（付けてあれば取り消し）。横の ＋ でピッカー。設定画面でピッカーから選ぶ（カスタム絵文字も可）。NIP-78 kind:30078（`d` = `nosmado/settings`、content は `{"version":1,"defaultReaction":{"content","emoji"}}`、暗号化なし）に保存して端末間で同期。初期値は「+」（⭐ で表示） |
| 長文記事（NIP-23） | kind:30023 をホーム・リスト・グローバル・プロフィールにカードで表示（同じ記事は最新版だけ）。本文中の `nostr:naddr…` もカードに。プロフィールに「記事」タブ。タップで全文を Markdown で表示（marked＋DOMPurify。HTML は表示しない、`nostr:` はアプリ内で開く、単独行の引用はカード、通信量モードでは画像をタップで読み込み）。リアクションは a タグでも数える。記事画面の下にコメント（kind:1111）を表示（新しいコメントはまだ書けない） |
| NIP-22 コメント（kind:1111） | タイムライン・通知・スレッド・記事のコメント欄に表示し、何へのコメントか（記事・投稿・URL）を出す。kind:1 にも kind:1111 で返信するクライアントがあるので、スレッドの返信にも含める。💬 で返信すると eHagaki が kind:1111 で送る |
| 削除（NIP-09） | 自分の投稿・リポスト・記事は「⋯」→削除、リポストは「取り消す」、リアクションは1タップのボタンをもう一度押すか一覧の「取り消す」。確認してから kind:5 を送る。削除要求と同じ作者のものだけ消えたとみなし、自分の削除要求は起動時に読み込んでほかの端末とも合わせる |
| 通信量モード | ヘッダーのボタンで1タップ切替。モバイル用では画像・動画はタップで読み込み、アイコン・リンクプレビュー・バナーは止める。カスタム絵文字は止めない。設定は端末ごと（localStorage） |

### 決めたこと（仕様に書かれていなかった部分）

- kind:10002 が見つからないときのリレー：まとめたーの既定と同じ `wss://yabu.me`、`wss://r.kojira.io`、`wss://nos.lol`、`wss://relay.primal.net`（設定で変更可）
- kind:0 / kind:3 / kind:10002 を探すリレー：`wss://directory.yabu.me`、`wss://purplepag.es`（設定で変更可）
- チャンネルのタブは他のタブと同じく新しい順
- eHagaki は公開配布物の最新版をそのまま読み込む（バージョン固定なし）
- 文字から作る絵文字の書体は Google Fonts から読み込む（絵文字を作る画面を開いたときだけ。使う字を含む分割ファイルだけが読まれる）
- その場で作る絵文字の大きさ：表示は大きくても 32px（ピッカー）なので高さ 128px まで。eHagaki は 20KB 以下の画像を圧縮せずにそのまま送り、超えると eHagaki の圧縮設定に従う（設定が「なし」以外なら WebP にして、元より小さくなったときだけ使う）

### 表示の速さ・軽さ

- 前回の内容（リレー・フォロー・絵文字・ピン留め・設定など）を端末に覚えておき、次に開いたときはすぐタイムラインを出して裏で最新にする
- リレーリストとフォローは全部のリレーの返事を待たず、そろった時点でタイムラインを出す。タイムラインも届いた分から順に出す
- eHagaki は投稿画面を初めて開いたとき（またはタイムラインが出てしばらくしてから）読み込む
- タイムラインは1本あたり 200 件まで。古い方を読み込むと新しい方を外し、上に「最新に戻る」を出す

### まとめたーから取り入れたこと

- `patches/`：nostr-login のパッチ（QR 接続を取り消したあとに Amber などのボタンから接続できなくなる問題の修正）。`npm install` のときに patch-package が当てる
- nostr-login の画面の日本語化と見た目合わせ（`src/lib/stores/nostrLoginUi.ts`）。秘密鍵（nsec）のボタンは目立たない色にし、入力欄はブラウザのパスワード保存の対象外にする
- 検索リレーで見つけた投稿は、リレーヒントに検索リレーを使わない（ID 指定の取得に応じないことがあるため）
- 置き換え可能イベント（kind:30078・10030・30030）は、取得した最新版より新しい created_at で保存し、自分の書き込みリレーからも最新版を探す
- 引用が既定リレー＋ヒントで見つからなければ、作者の書き込みリレー（NIP-65）も探す。見つからなければ「見つかりませんでした」と出す
- 本文の NIP-08 形式（`#[N]`）を展開し、引用のヒントを q タグからも補う。絵文字・アイコンの URL は http(s) だけ使う
- リアクションが多い投稿は、上限まで返したリレーの最古時刻（watermark）まで遡って取り切る
- 「+」のリアクションは ⭐ で表示（まとめたーと同じ lumilumi 準拠）
- 送信しないお試しモード：ブラウザの開発者ツールで `localStorage.setItem('debug:dryrun', '1')` にすると、署名だけして送信しない（戻すときは `removeItem`）
- vitest のテスト（`src/**/*.test.ts`）

### まだ確認できていないこと・未対応

- 実際のログイン（拡張機能・NIP-46）と、投稿・リアクション送信・絵文字作成・ピン留め保存の書き込み系は、開発環境に署名手段がないため未確認。絵文字作成は、`uploadFile()` と署名を偽物に差し替えて、送る内容（kind:7 の emoji タグ、追加するときの kind:10030）までは開発環境で確認した。Safari・Firefox での文字の描画と書き出しも未確認。nsec のログインは、使い捨ての鍵で `window.nostr` から公開鍵が取れるところまで開発環境で確認した
- NIP-42 の AUTH には対応していない。NIP-78 にはリレーが kind:30078 の読み書きに AUTH を求めるべき（SHOULD）とあるため、そうしたリレーではピン留めが読み書きできない
- NIP-55（Android の署名アプリ）は後回し
