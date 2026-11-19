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

Workers Builds（Git 連携）の設定（**Settings** > **Build**）：

| 項目 | 値 |
| --- | --- |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy`（既定のまま） |
| Preview command | `npx wrangler preview`（既定のまま。`wrangler.jsonc` の `previews` が必須なので空で入れてある） |

- ダッシュボードの Worker 名と `wrangler.jsonc` の `name`（`nosmado`）は一致させる。
- 手元で Worker として確かめるときは `npm run cf:dev`（ビルドして `wrangler dev`）。

## 構成

| 項目 | 使っているもの |
| --- | --- |
| フレームワーク | SvelteKit 3（SSRなしのSPA、トップは事前生成）＋ Svelte 5 |
| Nostr 通信 | rx-nostr ＋ @rx-nostr/crypto（署名検証） |
| ログイン・署名 | @konemono/nostr-login（拡張機能 NIP-07 と NIP-46）。`window.nostr` を用意する |
| 投稿 | eHagaki Full Web Component（`auto-login`）。`https://lokuyow.github.io/ehagaki/web-component/` から読み込む |
| PWA | `static/manifest.webmanifest` と `src/service-worker/`（アプリ本体だけキャッシュ） |
| ホスティング | Cloudflare Workers ＋ Static Assets（`@sveltejs/adapter-cloudflare`、`wrangler.jsonc`） |

```
src/
  lib/nostr/        通信・キャッシュ・セッション・各NIPの処理
  lib/stores/       設定・ログイン・投稿画面・画面遷移・トーストなど
  lib/components/   ノート・本文・リアクション・ピッカー・投稿シートなど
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
| リアクション数 | 合計を表示し、タップで内訳（絵文字ごとの数と、誰が付けたか） |
| フォロー内検索 | 検索画面の「フォロー内」。NIP-50 の `authors` にフォロー一覧（500人ずつに分割）。リレーが絞らなかった場合に備えて手元でも絞る |
| 個人ページ内検索 | プロフィール画面の検索欄。`authors` にその人だけ |
| 画像・動画の圧縮投稿／画像の管理・削除 | eHagaki の画面で行う |
| チャンネルのピン留め | NIP-78 kind:30078（`d` = `nosmado/pinned-channels`、content は `{"version":1,"channels":[{"id","relays"}]}`）に保存。変更時は最新版を取り直してから書く。候補は kind:10005、または nevent / note / ID を入力 |
| スワイプでタブ切替 | 横スクロール＋scroll-snap。`scrollsnapchange` が使えないブラウザはスクロール位置で判定 |
| カスタム絵文字をその場で作る | ピッカーの「＋ 作る」。画像は eHagaki の `uploadFile()` でアップロードするか URL を入力。リアクションとして送ったあと、その都度選んだ kind:10030 か自分の kind:30030 に追記（最新版を取得してから、既存のタグと content はそのまま残す） |
| デフォルトリアクション | リアクションのボタン（左）を押すと1タップでデフォルトの絵文字を送る。横の ▾ でピッカー。設定画面でピッカーから選ぶ（カスタム絵文字も可）。NIP-78 kind:30078（`d` = `nosmado/settings`、content は `{"version":1,"defaultReaction":{"content","emoji"}}`、暗号化なし）に保存して端末間で同期。初期値は「+」（⭐ で表示） |
| 長文記事（NIP-23） | kind:30023 をホーム・リスト・グローバル・プロフィールにカードで表示（同じ記事は最新版だけ）。本文中の `nostr:naddr…` もカードに。プロフィールに「記事」タブ。タップで全文を Markdown で表示（marked＋DOMPurify。HTML は表示しない、`nostr:` はアプリ内で開く、単独行の引用はカード、通信量モードでは画像をタップで読み込み）。リアクションは a タグでも数える。コメント（NIP-22 kind:1111）は未対応 |
| 通信量モード | ヘッダーのボタンで1タップ切替。モバイル用では画像・動画はタップで読み込み、アイコン・リンクプレビュー・バナーは止める。カスタム絵文字は止めない。設定は端末ごと（localStorage） |

### 決めたこと（仕様に書かれていなかった部分）

- kind:10002 が見つからないときのリレー：まとめたーの既定と同じ `wss://yabu.me`、`wss://r.kojira.io`、`wss://nos.lol`、`wss://relay.primal.net`（設定で変更可）
- kind:0 / kind:3 / kind:10002 を探すリレー：`wss://directory.yabu.me`、`wss://purplepag.es`（設定で変更可）
- チャンネルのタブは他のタブと同じく新しい順
- eHagaki は公開配布物の最新版をそのまま読み込む（バージョン固定なし）

### まとめたーから取り入れたこと

- `patches/`：nostr-login のパッチ（QR 接続を取り消したあとに Amber などのボタンから接続できなくなる問題の修正）。`npm install` のときに patch-package が当てる
- nostr-login の画面の日本語化と見た目合わせ（`src/lib/stores/nostrLoginUi.ts`）。仕様にない nsec ログインのボタンは隠す
- 検索リレーで見つけた投稿は、リレーヒントに検索リレーを使わない（ID 指定の取得に応じないことがあるため）
- 置き換え可能イベント（kind:30078・10030・30030）は、取得した最新版より新しい created_at で保存し、自分の書き込みリレーからも最新版を探す
- 引用が既定リレー＋ヒントで見つからなければ、作者の書き込みリレー（NIP-65）も探す。見つからなければ「見つかりませんでした」と出す
- 本文の NIP-08 形式（`#[N]`）を展開し、引用のヒントを q タグからも補う。絵文字・アイコンの URL は http(s) だけ使う
- リアクションが多い投稿は、上限まで返したリレーの最古時刻（watermark）まで遡って取り切る
- 「+」のリアクションは ⭐ で表示（まとめたーと同じ lumilumi 準拠）
- 送信しないお試しモード：ブラウザの開発者ツールで `localStorage.setItem('debug:dryrun', '1')` にすると、署名だけして送信しない（戻すときは `removeItem`）
- vitest のテスト（`src/**/*.test.ts`）

### まだ確認できていないこと・未対応

- 実際のログイン（拡張機能・NIP-46）と、投稿・リアクション送信・絵文字作成・ピン留め保存の書き込み系は、開発環境に署名手段がないため未確認
- NIP-42 の AUTH には対応していない。NIP-78 にはリレーが kind:30078 の読み書きに AUTH を求めるべき（SHOULD）とあるため、そうしたリレーではピン留めが読み書きできない
- NIP-55（Android の署名アプリ）は後回し
