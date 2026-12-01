# okra

<img src="static/icon.svg" alt="" width="64" height="64" align="right">

機能寄せあつめ系 Nostr クライアント。

既存のクライアントの「ここが好き」を1つに集めて作っている、日本語 UI の Web アプリ（PWA）です。

**https://okra.naczuki.workers.dev**

> [!WARNING]
> 個人で作っているクライアントです。管理者が時たま破壊的変更を加えます。覚悟してご利用ください。

## 主な機能

**タイムライン**

- 左右スワイプで切り替えるタブ：ホーム・通知・ピン留めしたチャンネル・チャンネル一覧・グローバル・リスト
- ホームのタイムラインに自分宛ての通知を混ぜて表示（オフにもできる）。フォローしている人のチャンネルへの書き込みも流れる
- タブごとの表示・非表示を選べる。開いていたタブとスクロール位置を覚える
- リレーのタイムライン、ある投稿の前後のタイムライン

**投稿・リアクション**

- 投稿画面：リプライ・引用・CW・ハッシュタグ・カスタム絵文字の候補・メンションの候補
- 画像・動画をブラウザの中で圧縮してアップロード（NIP-96 / Blossom）
- カスタム絵文字のリアクション、その場で文字から絵文字を作る絵文字メーカー
- リアクションへのリアクション・リポスト
- zap（NIP-57）、投票（NIP-88）

**プロフィール・リスト**

- プロフィール画面（投稿・メディア・リアクションのタブ、NIP-05 の確認、バッジ、ステータス）
- フォロー・ミュート・ブックマーク・リスト（非公開の項目も扱える）
- プロフィールの編集、リレーリストの編集

**そのほか**

- ログインなしで読む。`/npub1…` などの URL で直接開ける
- NIP-50 の検索（日付などの絞り込み）
- 長文記事（NIP-23）とコメント（NIP-22）
- 通信量を抑えるモード、文字の大きさ・書体の設定
- ブリッジ経由の投稿の印、via（クライアント名）の表示

## 動作環境

モダンブラウザ（Popover API が使えるもの）。主に Android の Chrome、iPad の Safari、Windows の Chrome で使っています。

## 開発

Node.js 22.17 以上が必要です。

```sh
npm install
npm run dev      # 開発サーバー
npm run check    # 型チェック（svelte-check）
npm test         # テスト（vitest）
npm run build    # ビルド
npm run cf:dev   # ビルドして Cloudflare Workers の形で手元で動かす（wrangler dev）
```

ブラウザの開発者ツールで `localStorage.setItem('debug:dryrun', '1')` とすると、イベントを送信しないお試しモードになります。

### 使っているもの

- [SvelteKit](https://svelte.dev/docs/kit) ＋ Svelte 5（SSR なしの SPA）
- [rx-nostr](https://github.com/penpenpng/rx-nostr) / [nostr-tools](https://github.com/nbd-wtf/nostr-tools)
- [nostr-login](https://www.npmjs.com/package/@konemono/nostr-login)（ログイン・署名。`patches/` にパッチあり）
- [Mediabunny](https://www.npmjs.com/package/mediabunny)（動画の圧縮）、[@jsquash/webp](https://github.com/jamsinclair/jSquash)（画像の圧縮）
- [DiceBear](https://www.dicebear.com/)（アイコンの無いユーザーの絵）
- Cloudflare Workers ＋ Static Assets でホスティング

### ディレクトリ

```
src/
  lib/nostr/        通信・キャッシュ・各 NIP の処理
  lib/stores/       設定・ログイン・投稿画面・画面遷移など
  lib/components/   ノート・本文・リアクション・ピッカー・投稿シートなど
  lib/emoji/        絵文字メーカー
  lib/media/        画像・動画の圧縮
  lib/tabs/         ホーム／通知／チャンネル／グローバル／リスト
  lib/views/        プロフィール／スレッド／検索／設定など（タブの上に重ねて開く画面）
  routes/api/ogp/   リンクプレビュー用の OGP 取得（Worker 上で動く）
  service-worker/   Service Worker
```

## ドキュメント

- [docs/spec.md](docs/spec.md)：仕様メモ（何をどう決めたか）
- [docs/notes.md](docs/notes.md)：開発メモ（機能ごとの実装メモ、デプロイ設定の注意、未確認のことなど）

## ライセンス

[MIT](LICENSE)。ただし、使っているライブラリや素材はそれぞれのライセンスに従います（例：Mediabunny は MPL-2.0、DiceBear の Gaze の絵は CC0 1.0）。

アプリに含まれているライブラリのライセンスは、ビルドのときに [/licenses.txt](https://okra.naczuki.workers.dev/licenses.txt) にまとめて一緒に配っています（`licenses.vite.ts`）。
