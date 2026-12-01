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

## 対応している NIP

| NIP | 内容 |
| --- | --- |
| [01](https://github.com/nostr-protocol/nips/blob/master/01.md) | 基本のプロトコル |
| [02](https://github.com/nostr-protocol/nips/blob/master/02.md) | フォローリスト |
| [04](https://github.com/nostr-protocol/nips/blob/master/04.md) | 古い形式の暗号文の復号（読むだけ） |
| [05](https://github.com/nostr-protocol/nips/blob/master/05.md) | ドメインの確認 |
| [07](https://github.com/nostr-protocol/nips/blob/master/07.md) | ブラウザ拡張機能でのログイン |
| [09](https://github.com/nostr-protocol/nips/blob/master/09.md) | 削除 |
| [10](https://github.com/nostr-protocol/nips/blob/master/10.md) | リプライのタグ |
| [11](https://github.com/nostr-protocol/nips/blob/master/11.md) | リレーの情報 |
| [18](https://github.com/nostr-protocol/nips/blob/master/18.md) | リポスト |
| [19](https://github.com/nostr-protocol/nips/blob/master/19.md) / [21](https://github.com/nostr-protocol/nips/blob/master/21.md) | `npub`・`nevent` などの ID と `nostr:` リンク |
| [22](https://github.com/nostr-protocol/nips/blob/master/22.md) | コメント（kind:1111） |
| [23](https://github.com/nostr-protocol/nips/blob/master/23.md) | 長文記事（読む） |
| [24](https://github.com/nostr-protocol/nips/blob/master/24.md) | プロフィールの追加項目 |
| [25](https://github.com/nostr-protocol/nips/blob/master/25.md) | リアクション |
| [27](https://github.com/nostr-protocol/nips/blob/master/27.md) | 本文中のメンション |
| [28](https://github.com/nostr-protocol/nips/blob/master/28.md) | パブリックチャット（チャンネル） |
| [30](https://github.com/nostr-protocol/nips/blob/master/30.md) | カスタム絵文字 |
| [36](https://github.com/nostr-protocol/nips/blob/master/36.md) | CW（注意書き） |
| [38](https://github.com/nostr-protocol/nips/blob/master/38.md) | ステータス |
| [39](https://github.com/nostr-protocol/nips/blob/master/39.md) | 外部アカウント（表示） |
| [40](https://github.com/nostr-protocol/nips/blob/master/40.md) | 期限つきイベント |
| [44](https://github.com/nostr-protocol/nips/blob/master/44.md) | 暗号化（非公開のリスト） |
| [46](https://github.com/nostr-protocol/nips/blob/master/46.md) | リモート署名（Amber など） |
| [48](https://github.com/nostr-protocol/nips/blob/master/48.md) | ブリッジ経由の投稿の印 |
| [50](https://github.com/nostr-protocol/nips/blob/master/50.md) | 検索 |
| [51](https://github.com/nostr-protocol/nips/blob/master/51.md) | ミュート・ブックマーク・リストなど |
| [57](https://github.com/nostr-protocol/nips/blob/master/57.md) | zap |
| [58](https://github.com/nostr-protocol/nips/blob/master/58.md) | バッジ（表示） |
| [65](https://github.com/nostr-protocol/nips/blob/master/65.md) | リレーリスト |
| [78](https://github.com/nostr-protocol/nips/blob/master/78.md) | アプリの設定の同期 |
| [88](https://github.com/nostr-protocol/nips/blob/master/88.md) | 投票 |
| [89](https://github.com/nostr-protocol/nips/blob/master/89.md) | client タグ（via の表示） |
| [92](https://github.com/nostr-protocol/nips/blob/master/92.md) | メディアの情報（imeta） |
| [96](https://github.com/nostr-protocol/nips/blob/master/96.md) / [98](https://github.com/nostr-protocol/nips/blob/master/98.md) | 画像・動画のアップロードと認証 |

まだ対応していないもの：NIP-42（AUTH）、NIP-47（NWC）、NIP-55（Android の署名アプリ）。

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
