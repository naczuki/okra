# 自分専用Nostrクライアント 仕様メモ

Nov 19, 2026 · @なつき

## 目的

既存のクライアントは、どれも欲しい機能が少しずつ足りなかったり、好きなところがばらばらだったりして、ひとつに定まらない。そこで、気に入った機能を集めた自分専用のクライアントを作る。

## 決まっていること

アプリ名は「のすまど。」（仮）、リポジトリ名は nosmado。

- Webアプリとして作る方向（端末通知がいらず、投稿はeHagakiを埋め込むため）
- 端末通知は使わない。通知はnostterのようにタイムラインの中に出す
- 投稿画面はeHagakiのFull Web Componentを埋め込み、auto-loginを使う
- ログインはnostr-loginで行う（拡張機能とNIP-46）。Androidの署名アプリ連携（NIP-55）は後回し
- 左右スワイプで切り替えるタブ：ホーム（フォローTL）、通知、ピン留めチャンネル（1チャンネル1タブ）、グローバル・リスト
- 通知に出すもの：リアクション、リプライ・メンション、リポスト・引用、ザップ
- 通信量を抑えるモードで止めるもの：画像・動画（タップしたときだけ読み込む）、アイコン、リンクプレビュー。カスタム絵文字は止めない
- 通信量モードの切り替えは、ヘッダーに常設したボタンで1タップ
- リアクション数：合計を表示し、タップで内訳を出す
- チャンネルのピン留めは、アプリ専用データ（[NIP-78](https://github.com/nostr-protocol/nips/blob/master/78.md)、kind:30078）に保存して端末間で同期する
- その場で作った絵文字の追加先は、その都度選ぶ（既存の絵文字セットkind:30030か、自分の絵文字リストkind:10030）
- 検索リレーは設定で変えられるようにする。初期値はsearch.nos.todayとnostr.wine

## 機能一覧

欲しい機能は11個。どれも仕様の上ではWebで作れる。

| 機能 | 内容 | 参考 | 関係する仕様 |
| --- | --- | --- | --- |
| タイムライン内の通知 | 通知をタイムラインの中に表示する（端末通知なし） | nostter | — |
| リアクションへのリアクション | リアクション（kind:7）そのものにリアクションする | るみるみ | [NIP-25](https://github.com/nostr-protocol/nips/blob/master/25.md) |
| リアクション数の表示 | リアクションの数を数字で出す | — | [NIP-25](https://github.com/nostr-protocol/nips/blob/master/25.md) |
| フォロー内検索 | フォローしている人の投稿だけから検索する | るみるみ | [NIP-50](https://github.com/nostr-protocol/nips/blob/master/50.md)（authorsにフォロー一覧） |
| 個人ページ内検索 | その人のページから、その人の投稿だけを検索する | Twitter | [NIP-50](https://github.com/nostr-protocol/nips/blob/master/50.md)（authorsにその人） |
| 画像・動画の圧縮投稿 | 圧縮してから投稿する | eHagaki | eHagaki埋め込み |
| 画像の管理・削除 | アップロードした画像を管理・削除する | eHagaki | eHagaki埋め込み、[BUD-12](https://github.com/hzrd149/blossom/blob/master/buds/12.md) |
| チャンネルのピン留め | チャンネルを使いやすくピン留めする | — | [NIP-28](https://github.com/nostr-protocol/nips/blob/master/28.md)、[NIP-51](https://github.com/nostr-protocol/nips/blob/master/51.md) kind:10005 |
| スワイプでタブ切替 | 左右スワイプでタブを切り替える | streets | — |
| カスタム絵文字をその場で作る | その場で作って送り、そのまま絵文字リストにも追加する | streets | [NIP-30](https://github.com/nostr-protocol/nips/blob/master/30.md)、[NIP-51](https://github.com/nostr-protocol/nips/blob/master/51.md) kind:10030 / 30030 |
| 通信量モード切替 | WiFi用（画像など全部表示）とモバイル用（通信量を抑える）をすぐ切り替える | — | — |

作るときの注意：

- フォロー内検索と個人ページ内検索は同じ仕組み。authorsに入れるのが全員か1人かの違いだけ。ただし、検索リレーが実際にauthorsで絞るかは要確認。
- 自分の絵文字リスト（kind:10030）は丸ごと置き換わる形式。最新版を取ってから追記しないと、今ある絵文字が消える。
- Blossomのアップロード一覧（/list）は「任意・非推奨」。画像管理を自作する場合は、上げた画像の記録を自分で持つ必要がある。
- チャンネルの仕様（NIP-28）には「NIP-29を推奨」という注記がある。

## 技術構成（案）

まとめたーと同じ構成を軸にする案。経験をそのまま活かせる。

| 項目 | 構成 | メモ |
| --- | --- | --- |
| フレームワーク | SvelteKit（静的出力）（案） | まとめたーと同じ |
| Nostr通信 | rx-nostr（案） | まとめたーで使用。eHagakiも使っている |
| ログイン・署名 | [nostr-login](https://www.npmjs.com/package/@konemono/nostr-login)（@konemono/nostr-login）（決定） | window.nostrを用意し、拡張機能（NIP-07）とNIP-46をまとめて扱う。まとめたーと同じ。NIP-55は後回し |
| 投稿 | eHagaki Full Web Component＋auto-login（決定） | eHagakiは自分側のwindow.nostrでログインするので、ログインは1回。アップロード・画像管理・送信はeHagaki |
| ホスティング | Cloudflare Pages（案） | まとめたーと同じ |
| 形式 | PWA（案） | ホーム画面からアプリのように開ける |

検索リレーの確認結果（2026-11-19、この作業環境から「nostr」で検索＋authorsで絞り込み）：

| リレー | authorsでの絞り込み | 500人分のauthors | メモ |
| --- | --- | --- | --- |
| search.nos.today | 動いた | 結果が返った | るみるみも使用 |
| nostr.wine | 動いた | 結果が返った | るみるみも使用。開発者コメントに「データが抜けているかも」とある |
| cagliostr.compile-error.net | 未確認 | 未確認 | この環境からは接続拒否（403）。るみるみも使用 |
| relay.nostr.band | 未確認 | 未確認 | 接続がタイムアウト。るみるみのコメントでは長い条件で結果が返らない |

eHagakiの埋め込み方式（[埋め込み・統合ガイド](https://github.com/Lokuyow/ehagaki/blob/main/docs/EMBEDDING.md)より）：

| 方式 | ログイン・署名・送信 | アップロード・メディア管理 |
| --- | --- | --- |
| Full Web Component | eHagakiが担当。NIP-07は自分のクライアントのwindow.nostrをそのまま使う。NIP-46はeHagakiの画面から。nsec直接ログインは不可 | eHagaki |
| iframe | eHagakiが担当。親クライアント連携を使うと署名を自分のクライアントに任せられる | eHagaki |
| Host-owned Composer Lite | 自分のクライアントが担当 | 圧縮などの処理はeHagaki。アップロードとメディア管理は自分側 |

画像管理までeHagakiに任せるならFullかiframe。メディア管理機能は2026年10月13日に追加され、[PR #321](https://github.com/Lokuyow/ehagaki/pull/321)の説明では通常版・iframe・Fullで共通。

## 未決事項

今のところなし。

## 出典

- [NIP-07（window.nostr）](https://github.com/nostr-protocol/nips/blob/master/07.md) — nostr-protocol/nips（GitHub）
- [NIP-25 Reactions](https://github.com/nostr-protocol/nips/blob/master/25.md) — nostr-protocol/nips（GitHub）
- [NIP-28 Public Chat](https://github.com/nostr-protocol/nips/blob/master/28.md) — nostr-protocol/nips（GitHub）
- [NIP-30 Custom Emoji](https://github.com/nostr-protocol/nips/blob/master/30.md) — nostr-protocol/nips（GitHub）
- [NIP-46 Nostr Remote Signing](https://github.com/nostr-protocol/nips/blob/master/46.md) — nostr-protocol/nips（GitHub）
- [NIP-50 Search Capability](https://github.com/nostr-protocol/nips/blob/master/50.md) — nostr-protocol/nips（GitHub）
- [NIP-51 Lists](https://github.com/nostr-protocol/nips/blob/master/51.md) — nostr-protocol/nips（GitHub）
- [NIP-55 Android Signer Application](https://github.com/nostr-protocol/nips/blob/master/55.md) — nostr-protocol/nips（GitHub）
- [BUD-12 Blob management endpoints](https://github.com/hzrd149/blossom/blob/master/buds/12.md) — hzrd149/blossom（GitHub）
- [eHagaki README](https://github.com/Lokuyow/ehagaki) — Lokuyow/ehagaki（GitHub）
- [eHagaki 埋め込み・統合ガイド](https://github.com/Lokuyow/ehagaki/blob/main/docs/EMBEDDING.md) — Lokuyow/ehagaki（GitHub）
- [PR #321 Add uploaded media management](https://github.com/Lokuyow/ehagaki/pull/321) — Lokuyow/ehagaki（GitHub）。マージ日はリポジトリのコミット履歴で確認

* [eHagaki Web Component API（auto-login）](https://github.com/Lokuyow/ehagaki/blob/main/docs/WEB_COMPONENT.md) — Lokuyow/ehagaki（GitHub）
* [eHagaki iframe埋め込みガイド](https://github.com/Lokuyow/ehagaki/blob/main/docs/IFRAME_EMBEDDING.md) — Lokuyow/ehagaki（GitHub）
* [@konemono/nostr-login](https://www.npmjs.com/package/@konemono/nostr-login) — npm。READMEはnpmレジストリから取得して確認（リポジトリ：[TsukemonoGit/nostr-login](https://github.com/TsukemonoGit/nostr-login)）

- [NIP-78 Arbitrary custom app data](https://github.com/nostr-protocol/nips/blob/master/78.md) — nostr-protocol/nips（GitHub）
- [るみるみ src/lib/func/constants.ts（検索リレー一覧と開発者コメント）](https://github.com/TsukemonoGit/lumilumi/blob/main/src/lib/func/constants.ts) — TsukemonoGit/lumilumi（GitHub）。2026-11-19時点のmainブランチで確認
