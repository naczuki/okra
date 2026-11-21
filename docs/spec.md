# 自分専用Nostrクライアント 仕様メモ

Nov 19, 2026 · @なつき（更新：2026-11-21 日本時間、PR #1・#2 の実装と、タブ・チャンネル・設定の改善、ミュートなどの追加、検索の絞り込み・設定の折りたたみ・カラーコードの色見本の追加、ステータスとザップの追加、プロフィールの検索・投稿メニューのポップアップ・前後のタイムラインの追加、プロフィールのメディア・リアクションのタブの追加、プロフィール画面の再読み込みとプロフィールの更新の購読の追加、使う端末の明記、フォロー・フォローされているかの表示・その人のTL・自分のリポストとリアクションの表示の追加、カスタム絵文字の行間の修正、名前の無い人の表示・JSONと受け取ったリレー・その人のリレーとリレーのタイムライン・自己紹介のリンクとカード・IDで開く（検索欄とURL）・ログインなしで読む・ほかの人のカスタム絵文字の追加、↑と「最新に戻る」の統一・一番上にいないときに新着を差し込まないこと・案内画面のログインボタンの修正、アプリ名の変更（okra）・名前の無い人の npub を先頭12文字に・スレッド画面のリポストの直後の投稿・ピッカーの最近使った絵文字、投稿の via（クライアント名）の表示と client タグを付けるかの設定・ヘッダーのアプリ名の後ろのアイコン、eHagaki を Host-owned Composer Lite にして投稿とアップロードを okra で送ることに合わせて）

## 目的

既存のクライアントは、どれも欲しい機能が少しずつ足りなかったり、好きなところがばらばらだったりして、ひとつに定まらない。そこで、気に入った機能を集めた自分専用のクライアントを作る。

## 決まっていること

アプリ名は okra、リポジトリ名と Cloudflare の Worker 名も okra（2026-11-21 にユーザーから頼まれて「のすまど。」から変えた。アイコンはオクラの輪切り）。保存してあるデータの名前（端末の localStorage のキー `okra.…`、アプリ専用データ（NIP-78）の `d` の `okra/…`）も揃えた。そのため、端末の設定と、端末間で同期するデフォルトのリアクション・チャンネルのピン留めは okra では最初から（リセットされてよいとユーザーから聞いた。前の名前の `nosmado.…`・`nosmado/…` で保存したものは読まない）

- Webアプリとして作る方向（端末通知がいらず、投稿はeHagakiを埋め込むため）
- 使う端末は、メインがAndroidのChrome、サブがiPadのSafariとWindowsのChrome（2026-11-21に確認）。画面の作りや実機での確認は、この3つを前提にする
- 端末通知は使わない。通知はnostterのようにタイムラインの中に出す（ホームTLに自分宛ての通知を混ぜる。設定でオフにできる）。別に通知タブも置く
- 投稿画面はeHagakiのHost-owned Composer Lite（Web Component）を埋め込む。入力欄・カスタム絵文字の入力・画像と動画の圧縮はeHagaki、投稿の組み立て・署名・送信と画像・動画のアップロードはokra（2026-11-21 にユーザーと決めて Full Web Component から替えた。投稿に client タグ「okra」を付けるため。ユーザーは「画像・動画の圧縮さえできればeHagakiじゃなくてもいいくらい」）。eHagakiは投稿画面を初めて開いたとき（またはタイムラインが出てしばらくしてから）読み込む
- 投稿の組み立ては、それまでのeHagaki（Full）の作り方と既定の設定に合わせる。チャンネルはkind:42（チャンネルのrootのeタグを先頭に）、リプライ先がkind:1ならkind:1（NIP-10のマーカー付きeタグ。スレッドの最初の投稿をroot、リプライ先をreplyにし、作者を5番目に入れる）、kind:7かkind:1111ならNIP-22のkind:1111（コメントへのリプライはスレッドの元の大文字のタグを引き継ぐ）。それ以外のkindにはリプライしない。リプライのpタグはリプライ先の作者だけ（eHagakiの「リプライ通知」の既定）。引用はqタグで、作者のpタグは付けない（「引用通知」の既定はオフ）。本文に無い引用は末尾に`nostr:nevent…`を足す。本文中の`nostr:nevent…`・`nostr:note…`もqタグにする。ハッシュタグ・CW・カスタム絵文字・imetaはeHagakiが作ったタグをそのまま使う
- 投稿の送り先は、自分の書き込みリレーに、チャンネルのリレーと、宛先（pタグ）の人の読み込みリレー（NIP-65、1人3つまで）を足す（eHagakiもそうしていた）
- 画像・動画のアップロード先は設定の「投稿」で選ぶ（NIP-96かBlossom、端末ごと）。初期値は、前にeHagakiの設定で選んだNIP-96の送り先が端末に残っていればそれ（localStorageの`ehagaki.web-component.v1:uploadEndpoint`）、無ければeHagakiの日本語の既定と同じshare.yabu.me。eHagakiがIndexedDBに持っていたアップロード先の一覧（Blossomを含む）は読まない。認証はNIP-96がNIP-98（kind:27235）、BlossomがBUD-11（kind:24242。Base64url、blossom.primal.netだけふつうのBase64。eHagakiと同じ）
- 画像・動画の圧縮の強さ（オリジナル・高・中・低。eHagakiの画面と同じ4段階・同じ名前）は設定の「投稿」で選ぶ（2026-11-21 にユーザーから頼まれた。端末ごと、初期値は前にeHagakiで選んだもの、無ければ中）。Liteには設定画面が無いので、eHagakiを読み込んだときと設定を変えたときに `setSettings()` の `imageQualityLevel`・`videoQualityLevel` で渡す。Liteでも `setSettings()` は使え（[Web Component API](https://github.com/Lokuyow/ehagaki/blob/main/docs/WEB_COMPONENT.md)の「Full self-publish と Lite Host-owned」）、渡した値をeHagakiが保存して圧縮のたびに読むことは配布コードで確かめた。画像は高が短い辺2048px・中が1024px・低が800pxのWebP、20KB以下とGIFは縮めない（配布コードで確認）
- eHagakiの投稿履歴・下書き・上げた画像の管理（一覧・削除）は、Liteには無いので使えなくなった
- ログインはnostr-loginで行う（拡張機能・NIP-46・nsecの直接入力）。nsecのボタンはまとめたーと同じく目立たない色にする。Androidの署名アプリ連携（NIP-55）は後回し
- 左右スワイプで切り替えるタブ：ホーム（フォローTL）、通知、ピン留めチャンネル（1チャンネル1タブ）、チャンネル一覧、グローバル、リスト（タブの中でフォローセットkind:30000を選ぶ）
- タブはアニメーションなしでパッと切り替える（スワイプでも見出しを押しても）。タブごとのスクロール位置は覚えておいて戻す
- 開いていたタブを端末に覚えておき、再読み込み（引っ張って更新を含む）や次に開いたときも同じタブから始める
- 各タブ（ピン留めチャンネルも1つずつ）の表示・非表示を設定画面で切り替えられる。設定は端末ごと。少なくとも1つは表示する
- ブラウザ標準の「引っ張って更新」を使えるようにする（タブの中身はページ自体をスクロールさせる。重ねた画面・投稿画面を開いている間はページを動かさない）
- プロフィール画面（タブの上に重ねて開く画面）でも、一番上で下に引っ張って離すと、その画面の中身（プロフィール・ステータス・開いているタブ）を読み直す。PC 向けに、ヘッダーにも再読み込みのボタンを置く（もとは PC でブラウザの再読み込みをするとプロフィール画面が閉じたため。今はアドレス欄が /npub1… になるので、ブラウザの再読み込みでもその画面が開き直す）。プロフィールが前に見つからなかった人でも探し直し、取れればホームなどの表示も変わる
- ホームTLには、フォローしている人のチャンネルへの書き込み（NIP-28 kind:42）も出す。どのチャンネルかを添え、タップでそのチャンネルを開く
- チャンネル一覧のタブ：ピン留めと参加中のチャンネル（kind:10005）を並べ、タップでそのチャンネルを開く。検索（NIP-50）で探して、一覧（kind:10005）に追加・ピン留めできる
- 通知に出すもの：リアクション、リプライ・メンション、リポスト・引用、ザップ、NIP-22コメント（kind:1111）
- 通信量を抑えるモードで止めるもの：画像・動画（タップしたときだけ読み込む）、アイコン、リンクプレビュー、記事のサムネイル。カスタム絵文字は設定で止められる（初期値は止めない。止めたときはショートコードを文字で出す）
- 通信量モードの切り替えは、ヘッダーに常設したボタンで1タップ。設定は端末ごと
- リアクション数：各ポストでは最初は出さない。一覧のボタンでリアクション（絵文字ごとの数と誰が付けたか）とリポスト（誰か）の一覧を開く。一覧は開いたときだけ取得する
- リアクションのボタンは「デフォルトの絵文字（1タップで送信、付けてあれば取り消し）」「プラスのアイコン（ピッカー）」「下向きの山形のアイコン（一覧）」の3つ。「+」のリアクションは星（SVGのアイコン）で表示（まとめたーと同じ、るみるみ準拠）
- デフォルトのリアクションは設定画面でピッカーから選ぶ（カスタム絵文字も可）。アプリ専用データ（[NIP-78](https://github.com/nostr-protocol/nips/blob/master/78.md)、kind:30078、`d`＝`okra/settings`）に保存して端末間で同期する。初期値は「+」
- リアクションのピッカーの上の一覧は、最近使った絵文字（2026-11-21 にユーザーから頼まれた。前は「+」「❤️」「😂」などの固定の並び）。ピッカーから送ったもの（入力した文字・カスタム絵文字・その場で作った絵文字）を新しい順に14個まで、端末ごと（localStorage）に覚える。見た目が同じもの（リアクション一覧でまとめるものと同じ基準）は1つにする。1タップのデフォルトのリアクションと、設定でデフォルトを選んだときは数えない（いつでも1タップで送れるので）。まだ何も送っていないときは前の固定の並びを出す
- チャンネルのピン留めは、アプリ専用データ（[NIP-78](https://github.com/nostr-protocol/nips/blob/master/78.md)、kind:30078、`d`＝`okra/pinned-channels`）に保存して端末間で同期する。チャンネル一覧のタブ・チャンネルの画面、または設定画面（参加中のチャンネル（kind:10005）か、nevent／note／IDの入力）からピン留めする
- リレーリスト（[NIP-65](https://github.com/nostr-protocol/nips/blob/master/65.md)、kind:10002）は設定画面で編集できる（読み込み・書き込みの切り替え・追加・削除）。確認してから送る
- アプリ専用データは暗号化しない（JSON のまま）
- カスタム絵文字は、文字から作るか、画像（ファイルかURL）から作る。どちらも設定の「投稿」のアップロード先に送る（前はeHagaki（Full）の`uploadFile()`だった。Liteには無い）
- 文字から作るときは、ブラウザのcanvasで描く。高さ128px（正方形は128×128、横長は幅256〜384）、背景は透明。字数で並べ方を決め、プリセット（色・縁取り・書体）を選べる。並べ方とプリセットはstreetsに合わせる。書体はGoogle Fontsの3つ（ゴシック・丸ゴシック・明朝）で、使う字の分だけ読み込む。ピッカーの検索欄に入れた文字から作れる
- ショートコードは、文字から作るときは付けなくてよい（`okra_`＋見た目のハッシュ6桁）。同じ見た目のものが自分の絵文字リスト・絵文字セットにあれば、アップロードせずにそれを使う（アプリ名が「のすまど。」だったころに作った `nosmado_`＋同じハッシュのものも探す）
- 表示は大きくても32pxなので、画像ファイルは高さ128px・幅384pxまでに縮めてから送る。PNG・WebP（・透明な部分が無ければJPEG）のうち小さいものにする。動く画像（GIF・APNG・動くWebP／AVIF）は縮めない
- その場で作った絵文字の追加先は、その都度選ぶ。初期値は「追加しない（リアクションを送るだけ）」で、ほかに自分の絵文字リスト（kind:10030）か既存の絵文字セット（kind:30030）
- 検索リレーは設定で変えられるようにする。初期値はsearch.nos.todayとnostr.wine
- kind:10002が見つからないときのリレーは、まとめたーと同じyabu.me・r.kojira.io・nos.lol・relay.primal.net。プロフィール・フォロー・リレーリストはdirectory.yabu.meとpurplepag.esにも探しに行く（どちらも設定で変えられる）
- 長文記事（[NIP-23](https://github.com/nostr-protocol/nips/blob/master/23.md)、kind:30023）は、タイムライン（ホーム・リスト・グローバル・プロフィール）と引用（naddr）にカードで出し、タップで全文をMarkdownで表示する。プロフィールには「記事」タブを置く
- NIP-22コメント（kind:1111）は、タイムライン・通知・スレッド・記事のコメント欄に出し、何へのコメントか（記事・投稿・URL）を添える。kind:1にもkind:1111で返信するクライアントがあるので、スレッドの返信にも含める
- 削除（[NIP-09](https://github.com/nostr-protocol/nips/blob/master/09.md)、kind:5）は、自分の投稿・リポスト・記事・リアクションでできる。確認してから送る
- タイムラインは1本200件まで。古い方を読み込むと新しい方を外す。↑（一番上に戻る）で一番上に戻ると最新から読み直す（前にあった「最新に戻る」のボタンは↑にまとめた。重ねた画面にも↑を出す。2026-11-21にユーザーから）
- タイムラインの一番上（先頭）が見えていないときは、新着を上に差し込まない（見ている投稿が動かないように）。一番上に戻ったときにまとめて入れる。タブも重ねた画面も同じ。取っておいた新着の件数は出さない（2026-11-21にユーザーから）
- タイムラインは途中を抜かさない。古い方へ読み進めるときは、全部のリレーの分が揃っているところまでだけ表示し、続きは揃っていないリレーにだけ聞く。つながらなくなったリレーはつなぎ直し、切れている間の投稿も読む
- 時刻は絶対時刻で出す（端末の時刻）。今日は「22:16」、今年は「11/20 22:16」、ほかの年は「2025/11/20 22:16」
- リポストは、元の投稿をふつうの投稿と同じ大きさで出す。content が空のリポスト（kind:6 に多い）は、e タグの ID で元の投稿を取ってくる
- 前回の内容（リレー・フォロー・絵文字・ピン留め・設定など）を端末に覚えておき、次に開いたときはすぐ表示して裏で最新にする
- ミュートは[NIP-51](https://github.com/nostr-protocol/nips/blob/master/51.md)のミュートリスト（kind:10000）を使う。対象はユーザーとスレッド。読むときは公開・非公開の両方を読み、追加するときは非公開（[NIP-44](https://github.com/nostr-protocol/nips/blob/master/44.md)で暗号化）にする。ほかのクライアントが入れた項目は残す
- リアクション一覧は、見た目が同じリアクション（「+」と「⭐」、異体字セレクタだけ違うもの、画像のURLが同じカスタム絵文字など）をまとめて数え、「絵文字＋数」の右に付けた人を字下げして並べる（例：「⭐2 ◯あああ／　　◯いいい」）
- リアクション（kind:7）そのものをリポストできる（[NIP-18](https://github.com/nostr-protocol/nips/blob/master/18.md)のkind:16、kタグは7）
- アイコンのタップでもプロフィールを開く。名前はdisplay_nameとnameの両方を出す（同じなら1つ）
- 名前（display_name・name）の無い人は、npub の先頭12文字（例：`npub1nlnjcak`）で出す。もとは公開鍵（16進）の先頭8文字だったが、プロフィール画面に出す npub と見比べても同じ人か分からなかったため npub の先頭9文字と末尾4文字（`npub1nlnj…j7fd`）にし、さらに先頭からだけにした（どちらも2026-11-21 にユーザーと決めた）。アイコンの無い人の丸には、名前の1文字目（名前が無ければ npub の「npub1」の次の文字）を出す
- ほかの人のプロフィール（kind:0）が更新されたら、タイムラインを見ている間もその場で反映する。直近に画面に出た500人分の新着を購読する（ステータスと同じやり方）
- グローバルタブでは見るリレーを選べる（端末ごと）。タイムラインには一番上に戻るボタンを出す（下の真ん中。右下は投稿ボタン）
- 長文記事の表示はまとめたーを踏襲する（本文中のnevent・naddrを段落の途中でもカードにする、見出しなどの見た目）。ただしNIP-23に従い、本文中のHTMLは文字として出す
- 投稿の「その他」に「JSON・受け取ったリレー」を置く。イベントの JSON（NIP-01 の項目だけ）と、そのイベントを返したリレー（届いた順。自分が送ったものは受け付けたリレーも）を出し、JSON はコピーできる。プロフィール画面の「その他」からは、プロフィール（kind:0）とリレーリスト（kind:10002）の同じものを開ける。ログインしていないときも、投稿の「その他」に読むだけの項目（nevent のコピーと JSON・受け取ったリレー）を出す
- プロフィール画面の「その他」の「リレー」で、その人のリレーリスト（NIP-65 kind:10002）を、読み込み・書き込みの別つきで一覧にする。押すと、そのリレーだけに問い合わせるタイムライン（グローバルタブと同じ種類。NIP-11 の名前と説明も出す）を開く。「受け取ったリレー」のリレーからも開ける
- プロフィール画面の自己紹介（kind:0 の about）は、投稿の本文と同じ部品で出す（URL はリンクとリンクプレビュー、画像、`nostr:npub…`・`nevent…` などのカード、#タグ、カスタム絵文字）。kind:0 の website もリンクで出す（`https://` などが無ければ `https://` を補う。http(s) 以外は出さない）
- 検索欄に ID を入れたら、検索せずにそれを開く。npub・nprofile はプロフィール、note・nevent はスレッド（取ってきたものがチャンネル kind:40 ならチャンネル、長文記事 kind:30023 なら記事の画面で開き直す）、naddr は長文記事（kind:30023）と絵文字セット（kind:30030。絵文字の一覧を出す）。`nostr:` 付き・大文字・njump.me などの URL の中にあるものも読む。16進64桁はイベントIDとして探し、無ければ公開鍵としてプロフィールを探す。空白を含むもの（文章）は ID を含んでいても検索の言葉にする。秘密鍵（nsec）は検索リレーに送らず、入力欄を空にして注意を出す（個人ページ内検索も同じ）
- ほかのクライアントと同じく、URL のパスに ID を付けて開ける（`/npub1…`・`/nprofile1…`・`/note1…`・`/nevent1…`・`/naddr1…`）。重ねた画面を開くとアドレス欄もその形（プロフィールは npub、スレッドとチャンネルはリレーヒント・作者・kind 付きの nevent、記事は naddr）にし、検索・設定などの ID の無い画面ではその下の画面の URL のままにする（どれにも無ければ `/`）。「okra のリンクをコピー」は置かない（URL は自分が okra とほかのクライアントの両方で開くためのもので、扱いをほかのクライアントと同じにしたいだけ。2026-11-21 にユーザーから聞いた）
- URL で開いた画面は、ログインしていなくても読むだけで表示する（ログインしていないときは、既定のリレー（kind:10002 が見つからないときのリレー）を読み込み専用で使う）。その画面の戻るボタンは、履歴を戻るとアプリの外に出てしまうので、履歴を増やさずにホームにする
- ほかの人のカスタム絵文字（投稿の本文・リアクション・プロフィールの名前と自己紹介・ステータス）を押すと、その絵文字を大きく出し、NIP-30 の emoji タグの4つ目の値（絵文字セット kind:30030 のアドレス）があれば、そのセットの絵文字を一覧にする。1つだけ追加（自分の絵文字リスト kind:10030 か自分の絵文字セット kind:30030 を選ぶ。一覧の絵文字を押すと選び直せる）と、セットごと追加（自分の絵文字リストに `a` タグで入れる。中身は写さないので、作った人が更新すると自分の側も変わる。2026-11-21 にユーザーと決めた）ができる。4つ目の値の無い絵文字は、どのセットのものか探す手段が無いので1つだけ追加できる。ボタンやリンクの中の絵文字（名前のボタン・リアクションの送信ボタンなど）は押せない
- 検索は種類（kind）と期間で絞り込める。種類は投稿（kind:1）・チャンネルの書き込み（kind:42）・コメント（kind:1111）・長文記事（kind:30023）・プロフィール（kind:0）から選び（初期値は投稿だけ）、ほかのkindも数字で入れられる。プロフィールは1人1行（アイコン・名前・自己紹介）で出し、タップでその人のページを開く。期間は日付で始まりと終わりを指定し（片方だけでも可）、端末の時刻での始まりの日の0時から終わりの日の終わりまでにする
- 設定画面は項目ごとに折りたたむ。開いている項目は端末に覚えておく（初期値はすべて閉じる）
- ハッシュタグがカラーコード（`#`＋16進6桁）なら、すぐ後ろにその色の丸を出す（nostterと同じ）
- UIには原則として絵文字・記号の文字を使わず、SVGのアイコンを使う（端末ごとに見た目が変わらないように）。例外は、リアクションとして送る・表示する絵文字そのものと、`@名前`・`#タグ`のような書き方
- 各投稿に、送ったクライアントの名前（[NIP-89](https://github.com/nostr-protocol/nips/blob/master/89.md) の client タグの2つ目の値）を、カードの右下に「via 〇〇」と小さく出す（2026-11-21 にユーザーから頼まれた。最初は時刻の左に出していたが、同じ日にユーザーから右下に移すよう頼まれた）。「その他」はボタンの行の右端と決めてあるので、ボタンの行の下に右寄せで出し、長いときは行の幅で「…」にする。client タグの無いものには出さない。リアクション（kind:7）の投稿も同じ。リポストは、リポストした人の行（上の行）の時刻の左に出す（カードの右下は中の投稿の via になるため。名前の方から縮め、via は9文字分ほどで「…」にする）。省略は見た目だけで、文字列は切らない（読み上げ・コピー・ページ内検索には全部の名前が使われる。modern-web-guidance の single-line-overflow に合わせた）。PC ではポインターを乗せると全部の名前が出る。スマホでは投稿の「JSON・受け取ったリレー」で client タグを見られる
- 自分が送るもの（投稿・リプライ・引用・リポスト・リアクション）に client タグ `["client", "okra"]` を付けるかを、設定の「投稿」の項目で切り替える（2026-11-21 にユーザーから頼まれた。端末ごと、初期値はオン。NIP-89 は、利用者が付けないことを選べるようにするべき（SHOULD）としている。ハンドラーのイベント（kind:31990）を出していないので名前だけ）。最初は投稿をeHagaki（Full）が送っていて、eHagakiが付ける `["client", "eHagaki", "31990:…"]` の名前は変えられないので、投稿の via は「eHagaki」にしていた（ユーザーも、eHagaki経由で投稿するならeHagakiと付くのが筋、と言っていた）。同じ日に、eHagakiを入力欄と圧縮だけに使うLiteに替えて投稿をokraが組み立てることにしたので、投稿にも「okra」と付ける。削除・ステータス・フォロー・ミュート・リスト・リレーリスト・アプリ専用データ・ザップリクエストには付けない
- ヘッダーのアプリ名「okra」の後ろに、アプリのアイコン（`static/icon.svg`、オクラの輪切り）を 24px・角丸で出す（2026-11-21 にユーザーから頼まれた）。アプリ本体と一緒にキャッシュする画像なので、モバイル用のときも出す
- タイムラインの投稿の名前の下に、その人のステータス（[NIP-38](https://github.com/nostr-protocol/nips/blob/master/38.md)、kind:30315）を出す。設定でオン・オフでき（初期値オン）、モバイル用のときに出すかは別の設定（初期値オフ）。出さないときは取得もしない。プロフィール画面にはいつも出す
- 自分のステータス（`d`＝`general`）は、自分のプロフィール画面から編集・消去する。ひとこと・リンク・期限（[NIP-40](https://github.com/nostr-protocol/nips/blob/master/40.md)）を付けられる。期限つきは、NIP-40に対応していると書いている書き込みリレーにだけ送る
- ザップ（[NIP-57](https://github.com/nostr-protocol/nips/blob/master/57.md)）を、各投稿（稲妻のアイコン）と各ユーザー（プロフィール画面）に送れる。支払いは請求書のQRコード（ほかの端末のウォレットで読み取る）、WebLN（拡張機能）、請求書を「ウォレットアプリで開く」・コピー。NWC（NIP-47）は使わない（ウォレットを動かせる秘密の文字列を端末に置かないため）
- リアクション・リポストの一覧に、ザップ（誰がいくら・コメント）も並べる。受領書はNIP-57のとおり、受け取り手のLNURLサーバーの公開鍵と照合して、正しいものだけ出す（通知のザップも同じ）
- リアクション・リポスト・zap の一覧に、引用も並べる（2026-11-21にユーザーから頼まれた）。その投稿を `q` タグ（[NIP-18](https://github.com/nostr-protocol/nips/blob/master/18.md)）で指している投稿・チャンネルの書き込み・コメント（kind:1・42・1111。通知の引用と同じ種類）を、一覧を開いたときに取る。記事などは今の版の ID とアドレスの両方で探す。1行目に名前と時刻、2行目に本文の抜粋（`nostr:` の参照を除き、改行を空白にまとめたもの）を出し、押すとその投稿を開く。本文に `nostr:nevent…` を書いただけで `q` タグの無い引用は、リレーに問い合わせる手段が無いので出ない
- スレッド画面では、一覧のリポストの欄に「直後の投稿を取得」を出し、押すと、リポストした人がそれぞれリポストのあとに最初に書いた投稿（kind:1。返信も含む）を探して、その人の行の2行目に「3分後」のような間と本文の抜粋で出す（押すとその投稿を開く）。押したときだけ取る（2026-11-21 にユーザーから頼まれた。「スレッド表示画面、取得をタップした時だけでok」）。リポストと同じ秒の投稿も「直後」に含める。リレーは新しい順にしか返さないので、リポストの時刻から先を1時間の窓で区切って抜けなく読み、無ければ窓を4倍ずつ広げ、多すぎれば狭めて読み直す（前後のタイムラインと同じ読み方）。探す先は、その人の書き込みリレー（NIP-65、4つまで）・リポストを受け取ったリレー・既定の読み込みリレー。今まで探して無ければ「見つかりませんでした」、リレーから返事が無ければそう出して、押し直せる
- アプリの画面では「ザップ」と書かずに「zap」と書く。稲妻のアイコンだけで意味が通じる所（ボタン・見出し・通知の絞り込みなど）はアイコンだけにする
- リアクション・リポスト・引用・zap を並べるときは、縦も横も原則この順にする（一覧の項目など）。ただし投稿のボタンは「リプライ・リポスト・リアクション・zap・▽（一覧）」の順で、「その他」は右端（どちらも2026-11-21にユーザーと決めた）
- 投稿の「その他」（ミュート・IDのコピーなど）と「リポスト・引用」のメニューは、投稿の下に開くのではなく、ボタンのそばに浮かせて出す（アイコン付きの縦の一覧。ミュートは見出しで分ける）
- 投稿の「その他」から「前後のタイムライン」を開ける。その投稿が出ていたタイムライン（ホーム・グローバル・リスト・プロフィール・チャンネル）の条件で、その投稿の時刻の前後を出し、新しい方・古い方の両方へ読み進められる。どのタイムラインか決まらない所（通知・スレッド・検索など）はホームにする
- プロフィール画面のタブは「投稿」「メディア」「記事」「リアクション」「TL」。メディアは、その人の投稿（kind:1）のうち本文に画像・動画があるもの（リポストは除く）を、投稿と同じ形で並べる。リアクションは、その人が付けたリアクション（[NIP-25](https://github.com/nostr-protocol/nips/blob/master/25.md)、kind:7）を、何に付けたかと一緒に並べる
- プロフィール画面からフォロー・フォロー解除できる（[NIP-02](https://github.com/nostr-protocol/nips/blob/master/02.md)、kind:3）。解除だけ確認してから送る（2026-11-21に決めた）
- プロフィール画面に、その人にフォローされていれば「フォローされています」と出す。その人のフォロー一覧が見つからないときは何も出さない
- プロフィール画面の「TL」タブに、その人が npub でログインしたときに見るタイムライン（その人のフォロー＋本人の、ホームと同じ種類）を出す。読みに行くのはその人の読み込みリレー（[NIP-65](https://github.com/nostr-protocol/nips/blob/master/65.md)）だけで、見つからなければ自分の読み込みリレー（2026-11-21に決めた）。前後のタイムラインもこの条件で出す
- 自分がリポストした投稿は、タイムラインでリポストのボタンに色を付ける。自分がデフォルト以外のリアクションを付けた投稿は、1タップのボタンにそのリアクションを出して付けた色にし、押すと取り消す（2026-11-21に決めた）
- 本文など複数行になる所では、カスタム絵文字の高さを行の高さと同じにして上にそろえ、絵文字のある行の行間が開かないようにする（まとめたーと同じやり方）

## 機能一覧

最初に挙げた11個に、あとから4つ、さらにタブ・チャンネルまわりで4つ、ミュートなどで6つ、検索の絞り込みなどで3つ、ステータスとザップで3つ、投稿のメニューと前後のタイムラインで2つ、プロフィールのタブで2つ、フォローまわりとタイムラインの表示で4つ、表示・ID・絵文字まわりで6つ、引用の一覧で1つ、リポストの直後の投稿と最近使った絵文字で2つ、via の表示と client タグの設定で2つ足して50個。

| 機能 | 内容 | 参考 | 関係する仕様 |
| --- | --- | --- | --- |
| タイムライン内の通知 | 通知をタイムラインの中に表示する（端末通知なし） | nostter | — |
| リアクションへのリアクション | リアクション（kind:7）そのものにリアクションする（通知のリアクション行と、リアクションの一覧から） | るみるみ | [NIP-25](https://github.com/nostr-protocol/nips/blob/master/25.md) |
| リアクション数の表示 | 一覧のボタンで開いた一覧に、絵文字ごとの数と誰が付けたかを出す（最初は非表示）。見た目が同じものはまとめ、付けた人は字下げして並べる | — | [NIP-25](https://github.com/nostr-protocol/nips/blob/master/25.md) |
| リアクションのリポスト | リアクション（kind:7）そのものをリポストする（通知のリアクション行と、リアクションの一覧から） | — | [NIP-18](https://github.com/nostr-protocol/nips/blob/master/18.md)（kind:16） |
| フォロー内検索 | フォローしている人の投稿だけから検索する | るみるみ | [NIP-50](https://github.com/nostr-protocol/nips/blob/master/50.md)（authorsにフォロー一覧） |
| 個人ページ内検索 | その人のページから、その人の投稿だけを検索する | Twitter | [NIP-50](https://github.com/nostr-protocol/nips/blob/master/50.md)（authorsにその人） |
| 画像・動画の圧縮投稿 | 圧縮してから投稿する（圧縮はeHagaki、アップロードはokra） | eHagaki | eHagaki埋め込み（Host-owned Composer Lite）、[NIP-96](https://github.com/nostr-protocol/nips/blob/master/96.md)、[Blossom BUD-02](https://github.com/hzrd149/blossom/blob/master/buds/02.md) |
| 画像の管理・削除 | アップロードした画像を管理・削除する（eHagakiをLiteにしたので今は使えない） | eHagaki | [BUD-12](https://github.com/hzrd149/blossom/blob/master/buds/12.md) |
| チャンネルのピン留め | チャンネルを使いやすくピン留めする | — | [NIP-28](https://github.com/nostr-protocol/nips/blob/master/28.md)、[NIP-51](https://github.com/nostr-protocol/nips/blob/master/51.md) kind:10005、[NIP-78](https://github.com/nostr-protocol/nips/blob/master/78.md) |
| スワイプでタブ切替 | 左右スワイプでタブを切り替える（アニメーションなし） | streets | — |
| カスタム絵文字をその場で作る | 文字や画像からその場で作って送る。選べば絵文字リストにも追加する | streets | [NIP-30](https://github.com/nostr-protocol/nips/blob/master/30.md)、[NIP-51](https://github.com/nostr-protocol/nips/blob/master/51.md) kind:10030 / 30030 |
| 通信量モード切替 | WiFi用（画像など全部表示）とモバイル用（通信量を抑える）をすぐ切り替える。モバイル用でカスタム絵文字を出すかは設定で選ぶ | — | — |
| デフォルトリアクション | 決めておいた絵文字を1タップで送る。端末間で同期 | — | [NIP-25](https://github.com/nostr-protocol/nips/blob/master/25.md)、[NIP-78](https://github.com/nostr-protocol/nips/blob/master/78.md) |
| 長文記事のMarkdown表示 | 長文記事をカードで出し、全文をMarkdownで読む | — | [NIP-23](https://github.com/nostr-protocol/nips/blob/master/23.md) |
| NIP-22コメントの表示 | kind:1111をタイムライン・通知・スレッド・記事のコメント欄に出す | — | [NIP-22](https://github.com/nostr-protocol/nips/blob/master/22.md) |
| 削除 | 自分の投稿・リポスト・記事・リアクションを削除する | — | [NIP-09](https://github.com/nostr-protocol/nips/blob/master/09.md) |
| チャンネル一覧 | ピン留め以外のチャンネルも見る。検索して一覧に追加する | — | [NIP-28](https://github.com/nostr-protocol/nips/blob/master/28.md)、[NIP-50](https://github.com/nostr-protocol/nips/blob/master/50.md)、[NIP-51](https://github.com/nostr-protocol/nips/blob/master/51.md) kind:10005 |
| ホームにチャンネルの書き込み | フォローしている人のチャンネルへの書き込みをホームTLに出す | — | [NIP-28](https://github.com/nostr-protocol/nips/blob/master/28.md) kind:42 |
| タブの表示・非表示 | 使わないタブを隠す | — | — |
| リレーリストの編集 | 読み込み・書き込みリレーを編集して保存する | — | [NIP-65](https://github.com/nostr-protocol/nips/blob/master/65.md) kind:10002 |
| ミュート・ミュート解除 | ユーザーとスレッドをミュートする・解除する。端末・クライアント間で共有 | — | [NIP-51](https://github.com/nostr-protocol/nips/blob/master/51.md) kind:10000、[NIP-44](https://github.com/nostr-protocol/nips/blob/master/44.md) |
| アイコンからプロフィール | タイムラインのアイコンをタップしてもユーザーページを開く | — | — |
| display_nameとnameの表示 | 両方出す（同じなら1つだけ） | — | [NIP-01](https://github.com/nostr-protocol/nips/blob/master/01.md)・[NIP-24](https://github.com/nostr-protocol/nips/blob/master/24.md)（kind:0） |
| グローバルのリレー選択 | グローバルタブで見るリレーを選ぶ | — | — |
| 一番上に戻るボタン | タイムラインを下までスクロールしたときに、一番上に戻るボタン（↑）を出す（下の真ん中）。タブと、タイムラインのある重ねた画面で出す。新しい方を外したタイムラインでは一番上でも出し、押すと最新から読み直す | — | — |
| 検索の絞り込み | 検索結果を種類（kind。プロフィールも）と期間（日付）で絞り込む | — | [NIP-50](https://github.com/nostr-protocol/nips/blob/master/50.md)、[NIP-01](https://github.com/nostr-protocol/nips/blob/master/01.md)（kinds・since・until、置き換え可能イベント） |
| 設定の折りたたみ | 設定画面を項目ごとに折りたたむ | — | — |
| カラーコードの色見本 | `#RRGGBB` のハッシュタグの後ろに、その色の丸を出す | nostter | — |
| ステータスの表示 | タイムラインの名前の下とプロフィール画面に、その人のステータスを出す（設定でオン・オフ。モバイル用では初期値オフ） | — | [NIP-38](https://github.com/nostr-protocol/nips/blob/master/38.md) kind:30315、[NIP-40](https://github.com/nostr-protocol/nips/blob/master/40.md) |
| 自分のステータスの編集 | ひとこと・リンク・期限を付けて保存する。消す | — | [NIP-38](https://github.com/nostr-protocol/nips/blob/master/38.md)、[NIP-40](https://github.com/nostr-protocol/nips/blob/master/40.md)、[NIP-11](https://github.com/nostr-protocol/nips/blob/master/11.md) |
| ザップ | 各投稿と各ユーザーにザップする。リアクション・リポストの一覧に受け取ったザップを出す | — | [NIP-57](https://github.com/nostr-protocol/nips/blob/master/57.md)、[LUD-06](https://github.com/lnurl/luds/blob/luds/06.md)・[LUD-16](https://github.com/lnurl/luds/blob/luds/16.md) |
| 投稿のメニュー | 「その他」と「リポスト・引用」のメニューを、ボタンのそばに浮かせて出す | — | — |
| 前後のタイムライン | 投稿の時刻の前後を、その投稿が出ていたタイムラインの条件で読む | — | [NIP-01](https://github.com/nostr-protocol/nips/blob/master/01.md)（since・until・limit） |
| プロフィールのメディア | プロフィール画面の「メディア」タブ。その人の投稿のうち、画像・動画があるものだけを並べる | — | [NIP-01](https://github.com/nostr-protocol/nips/blob/master/01.md)、[NIP-92](https://github.com/nostr-protocol/nips/blob/master/92.md)（imeta） |
| プロフィールのリアクション | プロフィール画面の「リアクション」タブ。その人が付けたリアクションを、対象の投稿と一緒に並べる | — | [NIP-25](https://github.com/nostr-protocol/nips/blob/master/25.md) kind:7 |
| フォロー・フォロー解除 | プロフィール画面のボタンでフォロー・解除する（解除だけ確認） | — | [NIP-02](https://github.com/nostr-protocol/nips/blob/master/02.md) kind:3 |
| フォローされているかの表示 | プロフィール画面に「フォローされています」を出す | — | [NIP-02](https://github.com/nostr-protocol/nips/blob/master/02.md) kind:3 |
| その人のTL | プロフィール画面の「TL」タブ。その人が npub でログインしたときと同じタイムラインを出す | npubでのログイン | [NIP-02](https://github.com/nostr-protocol/nips/blob/master/02.md) kind:3、[NIP-65](https://github.com/nostr-protocol/nips/blob/master/65.md) kind:10002 |
| 自分のリポスト・リアクションの表示 | 自分がリポスト・リアクションした投稿を、タイムラインのボタンの色で分かるようにする | — | [NIP-18](https://github.com/nostr-protocol/nips/blob/master/18.md)、[NIP-25](https://github.com/nostr-protocol/nips/blob/master/25.md) |
| JSON・受け取ったリレー | 投稿の「その他」とプロフィール画面から、イベントの JSON と、どのリレーから届いたかを出す | — | [NIP-01](https://github.com/nostr-protocol/nips/blob/master/01.md) |
| その人のリレーとリレーのタイムライン | プロフィール画面でその人のリレーリストを一覧にし、押すとそのリレーだけのタイムラインを開く | — | [NIP-65](https://github.com/nostr-protocol/nips/blob/master/65.md) kind:10002、[NIP-11](https://github.com/nostr-protocol/nips/blob/master/11.md) |
| 自己紹介のリンク・カード | プロフィールの自己紹介を投稿と同じ部品で出し、website もリンクで出す | — | [NIP-01](https://github.com/nostr-protocol/nips/blob/master/01.md)・[NIP-24](https://github.com/nostr-protocol/nips/blob/master/24.md)（kind:0）、[NIP-21](https://github.com/nostr-protocol/nips/blob/master/21.md) |
| ID で開く（検索欄） | 検索欄に npub・nevent・naddr・16進のIDなどを入れたら、その画面を開く | — | [NIP-19](https://github.com/nostr-protocol/nips/blob/master/19.md)、[NIP-21](https://github.com/nostr-protocol/nips/blob/master/21.md) |
| URL で開く・ログインなしで読む | `/nevent1…` などの URL で開く。アドレス欄も開いた画面に合わせる。ログインしていなくても読むだけで表示する | ほかのクライアント | [NIP-19](https://github.com/nostr-protocol/nips/blob/master/19.md) |
| ほかの人のカスタム絵文字の追加 | 絵文字を押して、その絵文字と入っている絵文字セットを出し、1つだけかセットごと自分のリストに追加する | — | [NIP-30](https://github.com/nostr-protocol/nips/blob/master/30.md)、[NIP-51](https://github.com/nostr-protocol/nips/blob/master/51.md) kind:10030 / 30030 |
| 引用の一覧 | リアクション・リポスト・zap の一覧に、その投稿を引用している投稿を並べる。押すとその投稿を開く | — | [NIP-18](https://github.com/nostr-protocol/nips/blob/master/18.md)（q タグ） |
| リポストの直後の投稿 | スレッド画面の一覧で「直後の投稿を取得」を押すと、リポストした人がそれぞれリポストのあとに最初に書いた投稿を出す | — | [NIP-18](https://github.com/nostr-protocol/nips/blob/master/18.md)、[NIP-65](https://github.com/nostr-protocol/nips/blob/master/65.md) |
| 最近使った絵文字 | リアクションのピッカーの上に、最近ピッカーから送ったものを並べる（端末ごと） | — | [NIP-25](https://github.com/nostr-protocol/nips/blob/master/25.md)、[NIP-30](https://github.com/nostr-protocol/nips/blob/master/30.md) |
| via（クライアント名）の表示 | 各投稿の時刻の左に、送ったクライアントの名前を「via 〇〇」で出す | — | [NIP-89](https://github.com/nostr-protocol/nips/blob/master/89.md)（client タグ） |
| client タグを付けるかの設定 | 自分が送るもの（投稿・リポスト・リアクション）にクライアント名「okra」を付けるかを設定で切り替える | — | [NIP-89](https://github.com/nostr-protocol/nips/blob/master/89.md)（client タグ） |

作るときの注意：

- 設定ページの横のはみ出しは、開発環境では再現しなかった。最初はiPhoneのSafariの入力欄の拡大が原因と見て、スマホでは入力欄の文字を16px以上にした（c7b6bfc）。しかし使っている端末で直ったのは、ページ全体に付けていた`overscroll-behavior: none`を外し、タブの中身をページ自体のスクロールにしてブラウザ標準の「引っ張って更新」を戻したとき（b0ff4c6）だった（2026-11-21にユーザーから聞いた）。どちらの変更で何が直ったのかは確かめていない。入力欄を16px以上にする指定はそのまま残している
- 案内画面（ログインしていないとき）の真ん中のログインボタンは、右上のボタンでは開けるのに真ん中では開けないとユーザーから聞いた（2026-11-21）。真ん中のボタンだけ nostr-login の準備（init）が終わるまで押せないようにしていたので、それをやめた。init は前回のログインの確かめ（拡張機能の返事など）を待つため、返事が無いと終わらない。ユーザーの端末で起きていたのがこれかは確かめていない
- フォロー内検索と個人ページ内検索は同じ仕組み。authorsに入れるのが全員か1人かの違いだけ。リレーが絞らなかったときに備えて、手元でも絞り直す。
- 自分の絵文字リスト（kind:10030）は丸ごと置き換わる形式。最新版を取ってから追記しないと、今ある絵文字が消える。content（非公開項目の暗号文）と既存のタグはそのまま残す。
- 置き換え可能イベント（kind:30078・10030・30030）は、取得した最新版より新しいcreated_atで保存する（端末の時計がずれていても上書きが負けないように）。
- Blossomのアップロード一覧（/list）は「任意・非推奨」。画像管理を自作する場合は、上げた画像の記録を自分で持つ必要がある。
- チャンネルの仕様（NIP-28）には「NIP-29を推奨」という注記がある。
- 長文記事（NIP-23）は「MarkdownにHTMLを混ぜない」ので、本文中のHTMLは文字として出す。表示前にDOMPurifyでも消毒する。書き直された記事は最新版だけを残す。
- 長文記事への返信はNIP-22のkind:1111と決まっている（NIP-23）。eHagakiは記事へのリプライを受け付けないので、記事にはリプライのボタンを出さない。
- eHagaki（Full）は、リプライ先がkind:1ならkind:1、kind:7かkind:1111ならNIP-22のkind:1111で送る（配布コードで確認）。Liteにしたのでokraが同じように作る。Liteから投稿のときに渡される返信・引用・チャンネルは「イベントID・リレーヒント・作者」だけで相手のkindは入らないので、リプライ先の投稿は okra が渡したもの・手元にあるものを使い、無ければリレーに聞く（Liteの配布コードで確認）
- eHagakiの `setSettings()` は、知らない key や型の違う値が1つでもあると全体を拒否する（部分適用しない）。Full が付ける client タグは `["client", "eHagaki", "31990:ec42c765…:1754918316480"]` に決まっていて、名前を変える設定は無い（配布コードで確認）
- Liteの `setCustomEmojis()` も、1つでも不正な絵文字（ショートコードが `^[\p{L}\p{N}_+-]{1,64}$` でない、URLがhttp(s)でない）があると全体を拒否するので、okraが先に除いてから渡す。絵文字セットのアドレスは `setAddress` で渡す（Liteの配布コードで確認）。Liteは自分ではリレーからカスタム絵文字を読まないので、自分の絵文字リスト（kind:10030）と、そこから参照している絵文字セットを渡す
- Liteの `uploadMedia` には、eHagakiが圧縮したファイルが渡る。返す imeta は alt・blurhash・dim・m・ox・size・x だけ受け付ける（Liteの配布コードで確認）
- NIP-96 は「unrecommended（NIP-B7 を勧める）」になっているが、eHagaki の設定にあった送り先（share.yabu.me など）が NIP-96 なので使う。NIP-96 の Delayed Processing では、サーバーは処理が終わるまで元のファイルを出す決まりなので、応答に URL があればそれを使い、無いときだけ processing_url を見て待つ
- eHagaki は、署名してもらったイベントの kind・content・created_at・tags が、署名を頼んだものと完全に同じかを確かめ、違えば投稿エラーにする（Full Web Component の配布コードで確認）。そのため okra の `window.nostr` 側で client タグを書き換えて「okra」にすることはできない。iframe 版の設定も client タグは付ける・付けないだけ（`embedClientTag`・`defaultClientTag`。[iframe埋め込みガイド](https://github.com/Lokuyow/ehagaki/blob/main/docs/IFRAME_EMBEDDING.md)で確認）。Host-owned Composer Lite なら、イベントを組み立てて署名・送信するのは okra なので client タグも okra が決められる（Lite の出力のタグには client が入らない）
- NIP-89 の client タグは「名前・ハンドラーのイベント（kind:31990）のアドレス・リレーヒント」の組。付けるかどうかは任意（MAY）で、利用者の情報が分かることになるので、付けないことを選べるようにするべき（SHOULD）
- 返信の「〜への返信」に出す人は `p` タグから決める。`p` タグを付けずに返信するクライアントがある（2026-11-21に、`p` タグが無く `e` タグの5番目にだけ作者が入った返信を確認した。NIP-10では、返信の `p` タグに返信先の作者を入れるのは should、`e` タグの5番目は optional で SHOULD）。`p` タグが無いときは、返信先の `e` タグの5番目、それも無ければ手元にある返信先の投稿の作者を出し、どれも分からなければ「投稿への返信」と出す。なお、`p` タグの無い返信・引用は通知（自分の公開鍵の `p` タグで問い合わせている）にも出ない。自分の投稿の ID で `#e`・`#q` を問い合わせれば拾えるが、2026-11-21の時点では入れないことにした
- 削除要求（NIP-09）は、要求の作者と対象の作者が同じものだけ「削除された」とみなす（NIP-09のMUST）。今は自分の削除要求だけを読み込み、ほかの端末での削除も購読して反映する。
- リアクションが多い投稿は、リレーの1回の上限で途中までしか返ってこない。上限まで返したリレーの最古時刻（watermark）まで遡って取り切る（まとめたーで分かった問題）。
- タイムラインも同じ問題があった。リレーごとに limit 件で届く時間の幅が違うので、全部まとめて一番古いところから続きを読むと、多く持つリレーの途中が抜ける（フォロー200人・リレー4つの模擬計算で、表示範囲の8割以上が抜けた）。リレー×フィルタごとに続きの位置を持ち、全部の続きの位置のうち一番新しいところ（床）より新しい分だけを表示する。「もっと見る」では床を決めているリレー×フィルタにだけ続きを聞き、先に届いていた分は取り直さない。1つのREQに複数のフィルタがあると別のフィルタの分が混ざるので、床は各フィルタに合うものの limit 件目の時刻で決める。
- rx-nostr 3.7.8 は、切れたリレーに指数的に間隔を延ばして5回（約1・2・4・8・16秒）つなぎ直し、だめなら error のまま止まる。error のリレーには、REQ を送っても保留されるだけでつなぎ直さない（`reconnect()` が要る）。画面に戻ったとき（visibilitychange）・通信が戻ったとき（online）・定期的に（30秒から10分まで延ばす）`reconnect()` を呼ぶ。つなぎ直すと rx-nostr が新着の購読（REQ）を元の since のまま送り直すので、切れている間の投稿も届く。2026-11-20にこの作業環境で、本物の rx-nostr と手元の偽リレー（ws）を止めて・再開して確かめた。なお、この作業環境の Node 22 の標準の WebSocket は、接続を拒否されると error だけを出して close を出さない（rx-nostr は close を見てつなぎ直すので止まって見える）ため、確認には close を出す ws のクライアントを使った。WebSockets Standard（WHATWG）では、接続に失敗したときも error のあとに close を出すことになっている。
- 検索リレーで見つけた投稿は、リレーヒントに検索リレーを使わない（ID指定の取得に応じないことがあるため。まとめたーと同じ）。
- 引用が既定リレー＋ヒントで見つからなければ、作者の書き込みリレー（[NIP-65](https://github.com/nostr-protocol/nips/blob/master/65.md)）も探す。
- 公開チャットリスト（kind:10005）とリレーリスト（kind:10002）も丸ごと置き換わる形式。最新版を取ってから書き換え、content とほかのタグはそのまま残す。リレーリストは、読み込んだあとにほかの端末で変わっていたら上書きせずに読み込み直す。
- NIP-65 は、kind:10002 をなるべく多くのリレー（リレーリストを探しに来るインデックスリレーなど）に配ること、各区分を2〜4個に抑えるよう利用者を導くことを勧めている（SHOULD）。保存先は今と新しい書き込みリレー＋インデックスリレーにし、4個を超えたら画面で知らせる。
- NIP-28 では、チャンネルの更新（kind:41）は作成者（kind:40 の作者）以外のものを無視する（SHOULD）。kind:42 はどのチャンネルかを root マーカーの e タグで示す。
- 検索リレー（search.nos.today・nostr.wine）が NIP-50 で kind:40／41 を返すことは、2026-11-20 にこの作業環境から「雑談」などで検索して確かめた。
- Chrome の「引っ張って更新」は「ページの一番上で下にスワイプすると更新」で、止めるときはページ全体（多くは html か body）に overscroll-behavior を指定する（Chrome for Developers の記事）。内側のスクロール領域から起きるかは書かれていないので、タブの中身はページ自体をスクロールさせる形にした。
- ミュートリスト（kind:10000）も丸ごと置き換わる形式。最新版を取って、非公開の項目を復号してから変える。復号できないまま保存すると非公開の項目が消えるので、そのときは保存しない。NIP-51では、非公開の項目はNIP-44で暗号化する（以前はNIP-04で、暗号文に「iv」があるかで見分ける）。追加は末尾に（SHOULD）。
- NIP-46の署名アプリには、接続するときにミュートの保存（sign_event:10000）と暗号化・復号（nip44_encrypt・nip44_decrypt・nip04_decrypt）の権限も求める。
- NIP-01では、フィルタの since／until は `since <= created_at <= until` を満たすものが一致する。NIP-50には、検索のフィルタにも kinds などを入れて結果を絞れること、結果は検索の質の高い順に返すべき（SHOULD）ことが書かれている。
- 検索リレーの kind・期間の扱いは、2026-11-20にこの作業環境から「nostr」で検索して確かめた。search.nos.today・nostr.wineとも since／until で絞った結果を返した。kind:1と42を1つのフィルタにまとめると、どちらも kind:1 だけで上限（limit）に達したので、kindごとにフィルタを分けて送る。search.nos.todayは kind:1111 の検索に EOSE を返さず（25秒待っても）、同じREQにほかのフィルタがあるとREQ全体のEOSEも来なかった（ほかのkindの結果は届く）。nostr.wineは kind:1111 も返した。そのため検索結果は届いた分から表示する。
- NIP-01では、kind:0・3・10000〜19999（`10000 <= n < 20000 || n == 0 || n == 3`）は置き換え可能イベントで、`pubkey` と `kind` の組ごとに最新の1つだけが有効（リレーは古い版を捨ててよい）。検索のプロフィール（kind:0）は、2026-11-20 にこの作業環境から「fiatjaf」で検索して、search.nos.today・nostr.wine とも kind:0 を返し EOSE も返すことを確かめた。nostr.wine は同じ人の kind:0 を何件も返したので、手元で同じ人の最新版だけ残す。
- リレーは条件に合うものを新しい順に limit 件返す（NIP-01）ので、ある時刻より後を古い方から読む指定はできない。前後のタイムラインの新しい方は、since と until で時刻の幅を区切り、その中を新しい方から読み切ってから幅を新しい方へずらす。
- NIP-38：ステータスは kind:30315 の置き換え可能イベントで、`d` が種類（`general` と `music` が決まっている）。`r`・`p`・`e`・`a` タグでリンクを付けてよい（MAY）。content にはカスタム絵文字（NIP-30）を入れてよい。content が空なら、クライアントはステータスを消すべき（should）。名前の横（投稿やプロフィール）に出してよい（MAY）。
- NIP-40：`expiration` タグの時刻を過ぎたものは期限切れとみなすべき（SHOULD）。クライアントは、リレーの `supported_nips`（NIP-11）で対応を確かめるべきで（SHOULD）、対応していないリレーには期限つきのイベントを送らないべき（SHOULD NOT）。2026-11-20にこの作業環境から確かめたところ、yabu.me・nos.lol・relay.primal.net・r.ydg.works は 40 に対応と書いていた。r.kojira.io と relay-jp.nostr.wirednet.jp はこの環境からは 403 で確かめられなかった。
- NIP-11：リレーは CORS の要求を受け付けなければならない（MUST）ので、ブラウザから `Accept: application/nostr+json` で問い合わせる。
- NIP-57：ザップリクエスト（kind:9734）はリレーに送らず、受け取り手の LNURL サーバーの callback に GET で送る。投稿へのザップには `e` を必ず付ける（MUST）。`zap` タグがある投稿は、そこに書かれた人へ送るべき（SHOULD）。受領書（kind:9735）は、発行者が受け取り手の LNURL サーバーの `nostrPubkey` と同じこと、bolt11 の金額がザップリクエストの `amount` と同じこと（MUST）を確かめてから出す。受領書は支払いの証明ではない（受け取り手側の実装を信じているだけ）。
- LNURL（LUD-01）：サーバーは `Access-Control-Allow-Origin: *` を返さなければならない（ブラウザから使えるように）。HTTP の状態コードには意味がなく、中身の JSON で判断する。LUD-06：ウォレットは、もらった請求書の金額が指定した額と同じか確かめてから払う。LUD-16：ライトニングアドレス `user@domain` は `https://domain/.well-known/lnurlp/user` に問い合わせる。
- callback に付けるザップリクエストの JSON は、空白を `%20` にする（`+` にすると、`+` を空白に戻さないサーバーで JSON が変わって署名が合わなくなるため）。
- NIP-02：フォロー一覧は kind:3 で、フォローは `["p", 公開鍵, リレーのURL, ペットネーム]`（リレーとペットネームは空でも省いてもよい）。content は使わない。新しく出した一覧が前のものを上書きするので、全部の項目を入れるべき（should）。新しいフォローは末尾に足して古い順に並べるべき（SHOULD）。保存の直前に最新版を取り、p タグだけを足す・外す（content とほかのタグはそのまま残す。content に昔のリレーの JSON を入れているクライアントがあるため）。最新版が取れないのに手元にフォローがあるとき、取れた版が前に知っていた版より古いときは、フォローが全部消える事故を防ぐため保存しない
- 「その人のTL」の読みに行くリレーは、okra にその人の npub でログインしたときと同じく、その人の kind:10002 の読み込みリレー（全部）にした。取りこぼしを減らすために自分の読み込みリレーも足すことはしない（2026-11-21に決めた）
- カスタム絵文字の行間：前は本文（line-height 1.6）の中で、絵文字を高さ 1.5em・縦の中央そろえで出していて、絵文字のある行だけ行の高さが少し増えていた。2026-11-21にこの作業環境の Chromium で、Noto Sans JP（Android の Chrome の日本語の書体に近いもの）を使って、本文が2行の実際の投稿で測ったところ、前のやり方は 49.17px、行の高さと同じ 1.6em・上そろえ（`vertical-align: top`）にすると 48px（24px×2）だった。まとめたーも、本文の行の高さと絵文字の高さをそろえて上そろえにしている（`NoteCard.svelte` の `line-height: 1.85` と `.emoji-img` の `max-height: 1.85em; vertical-align: top`）。実機での見え方は確かめていない
- nostterの色見本は、ハッシュタグ（`t` タグにあるもの）の文字が `#`＋16進6桁のときに、その色の丸（1rem）をハッシュタグの後ろに出す（2026-11-20時点のmainブランチで確認）。nostterはAGPL-3.0なのでコードは写さず、判定（16進6桁）と見た目だけ合わせた。okra は本文から拾ったハッシュタグ全部が対象。
- NIP-30：emoji タグは `["emoji", ショートコード, 画像のURL, 絵文字セットのアドレス]` で、4つ目（kind:30030 の `kind:pubkey:d`）は付けなくてもよい（optional）。NIP-51：自分の絵文字リスト（kind:10030）には `emoji` タグと、絵文字セットを指す `a` タグを入れる。NIP-01：リレーが索引を作るのは1文字のタグだけ（`emoji` は対象外）なので、絵文字の画像の URL から入っているセットを探すことはできない。いずれも2026-11-21に原文を確認
- 自分の絵文字リストに1つだけ追加するときは、元の絵文字セットのアドレス（4つ目）を残す。自分の絵文字セットに入れるときは、その絵文字はそのセットのものになるので付けない。セットごと追加は、最新版を取ってから末尾に `a` タグを足す（content とほかのタグは残す。最新版が取れないのに手元にリストがあるときは送らない）
- NIP-19：bech32（npub・note など）は表示・入力用で、クライアントは今のところ16進と npub の両方を受け付けるべき（should）。NIP-21：`nostr:` の後ろは NIP-19 と同じ（nsec を除く）。2026-11-21に原文を確認
- SvelteKit 3 の浅いナビゲーション（`goto(url, { shallow: true, state })`）では、`page.url` は元のページの URL のままで、アドレス欄だけ変わる。再読み込みしたときは `page.state` が空になる（`persistState` を付けたときを除く）。そのため、重ねた画面の一覧（`page.state.stack`）が無いときは、URL のパスの ID から画面を1つ開いていることにする。パラメータの判定は `src/params.ts` の `defineParams` で書く（SvelteKit 2 の `src/params/*.ts` の `match` ではない）。どれもインストールした @sveltejs/kit 3.4.0 のソースと型定義で確認した（ドキュメントのページでは確認していない）
- `/npub1…` などのページは事前生成できないので `prerender = false` にし、Cloudflare の Worker が `/` と同じ空の画面を返す（SSR はしない）。アプリ本体は `/` と `/npub1…` のどちらでも同じものを出すので、ページではなくレイアウトに置いた（URL が変わってもタブなどを作り直さない）。2026-11-21 にこの作業環境の `wrangler dev` で、`/` と `/npub1…` が 200、`/foo` が 404 になることを確かめた
- 受け取ったリレーは、届いたイベントごとに全部のリレーを覚えるようにした（もとはリレーヒント用に最初の1つだけ）。リレーヒントは、そのうち最初の検索リレーでないもの

## 技術構成

まとめたーと同じ構成を軸にした。

| 項目 | 構成 | メモ |
| --- | --- | --- |
| フレームワーク | SvelteKit 3＋Svelte 5（SSRなしのSPA、トップは事前生成） | `/npub1…` などの ID のページは事前生成せず、Worker が空の画面を返す |
| Nostr通信 | rx-nostr＋@rx-nostr/crypto（署名検証） | まとめたーで使用。eHagakiも使っている |
| ログイン・署名 | [nostr-login](https://www.npmjs.com/package/@konemono/nostr-login)（@konemono/nostr-login） | window.nostrを用意し、拡張機能（NIP-07）・NIP-46・nsecの直接入力をまとめて扱う。まとめたーと同じパッチ（QR接続を取り消したあとAmberなどで接続できなくなる問題）を当て、画面を日本語化する。NIP-55は後回し |
| 投稿 | eHagaki Host-owned Composer Lite | 入力欄・カスタム絵文字の入力・画像と動画の圧縮はeHagaki。投稿の組み立て・署名・送信とアップロードはokra（Fullから2026-11-21に替えた） |
| 長文記事の表示 | marked＋DOMPurify | まとめたーと同じ |
| QRコード | uqr（MIT） | ザップの請求書のQR。BOLT 11のとおり大文字にして作り、白地に黒のSVGで描く |
| ホスティング | Cloudflare Workers＋Static Assets（@sveltejs/adapter-cloudflare、wrangler.jsonc） | まとめたーと同じ。SvelteKitのドキュメントでは、adapter-cloudflareはWorkers Static Assets向けに出力する（Pagesからの移行手順も載っている）。リンクプレビューのOGP取得はWorker上のサーバールート（/api/ogp） |
| デプロイ | Workers Builds（Git連携） | `main`へのpushで本番、それ以外のブランチはプレビュー（PRにプレビューURL）。設定の注意はREADMEに書いた |
| 形式 | PWA | ホーム画面からアプリのように開ける |
| テスト | vitest | まとめたーと同じ |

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

画像管理までeHagakiに任せるならFullかiframe。メディア管理機能は2026年10月13日に追加され、[PR #321](https://github.com/Lokuyow/ehagaki/pull/321)の説明では通常版・iframe・Fullで共通。okraは、投稿に client タグ「okra」を付けるためにLiteにした（画像管理はあきらめた）。[埋め込み・統合ガイド](https://github.com/Lokuyow/ehagaki/blob/main/docs/EMBEDDING.md)にも、投稿の組み立てと送信をすでに持っているクライアントはまずLiteを選ぶように書かれている。

## 未決事項

- 長文記事への新しいコメント（kind:1111）をどう書くか。eHagakiは記事へのリプライを受け付けないので、自前で作るかどうか
- ほかの人の削除要求をどこまで反映するか（今は自分の削除要求だけ）
- [NIP-42](https://github.com/nostr-protocol/nips/blob/master/42.md)のAUTHに対応するか。NIP-78はkind:30078の読み書きにAUTHを求めることを勧めている（SHOULD）ので、そうしているリレーではピン留め・設定が読み書きできない
- 分割ザップ（`zap` タグで受け取り手が複数）に対応するか

## まだ確認できていないこと

- ほかの人のカスタム絵文字の追加（1つだけ・セットごと）の実際の送信。開発環境では、使い捨ての公開鍵でログインしたことにし、署名を偽物にして`debug:dryrun`で、送る kind:10030 の中身（1つだけは4つ目のアドレス付きの emoji タグ、セットごとは `a` タグ）と、追加後のボタンの表示までを確かめた
- `/npub1…` などの URL を Cloudflare に置いたもので開くこと（この作業環境の `wrangler dev` では確かめた）。実機（AndroidのChrome・iPadのSafari）での、URL で開く・戻る・再読み込み、JSON とリレーの画面、絵文字の画面

- 実機でのログインと、投稿・リアクション・削除・デフォルトリアクションの保存・絵文字作成などの書き込み（開発環境に署名手段がないため。確かめるときは`localStorage`の`debug:dryrun`を`1`にすると、署名だけして送らない）
- 絵文字作成の実際のアップロード（開発環境では`uploadFile()`を差し替え、署名も偽物にして、送る内容までを確かめた）。Safari・Firefoxでの文字の描画と書き出し（WebPを書き出せないブラウザではPNGになる）
- スマホでキーボードを出したときの投稿画面（eHagaki）のはみ出し（投稿シートを見えている範囲＝visualViewportに合わせる対策をした。開発環境ではvisualViewportを差し替えて位置だけ確かめた。実機では未確認）
- 実際のリレーで、コメント（kind:1111）・リアクションへのリプライとチャンネルの書き込みを送ること（組み立てはテストで確かめた。開発環境の Chromium では、偽のリレーと偽の署名で、ふつうの投稿とkind:1へのリプライが正しいタグで送られることまでを確かめた）
- チャンネル一覧（kind:10005）の追加・削除とリレーリスト（kind:10002）の保存の書き込み（署名手段がないため）
- 実機でのブラウザ標準の「引っ張って更新」とスワイプでのタブ切り替え（開発環境の Chromium で、ページ自体がスクロールしていること・縦の overscroll-behavior が auto であること・タッチのスワイプで切り替わることまで確かめた）。ホーム画面に追加したアプリ（PWA）で「引っ張って更新」が使えるかは確認できていない
- 実機（AndroidのChrome・iPadのSafari）でのプロフィール画面の引っ張って更新（開発環境の Chromium で、タッチの操作を送って、読み直すこと・プロフィールが見つからなかった人の名前とアイコンがプロフィール画面とホームに出ること・ふつうのスクロールを邪魔しないことまで確かめた）
- ミュートの保存（非公開の項目の暗号化・復号を含む）と、リアクションのリポストの送信（リレーと署名を差し替えたテストと、表示の確認まで）
- 実機（AndroidのChrome・iPadのSafari）での検索の絞り込み（日付の入力欄）と設定の折りたたみ（開発環境のChromiumで、表示・期間で絞った結果・開いた項目を覚えることまで確かめた）
- ステータスの保存（実際の署名で送ること）。開発環境では`debug:dryrun`で、期限つきのときにNIP-40対応のリレーだけを選ぶところと、保存・消したあとの表示までを確かめた
- 実機（AndroidのChrome・iPadのSafari）でのプロフィールのメディア・リアクションのタブ（開発環境のChromiumで、ログインしたことにして実際のリレーから読み、表示・古い方への読み進め・狭い画面でのタブの見出しまでを確かめた）
- フォロー・フォロー解除の保存（実際の署名で送ること）。開発環境では、ログインしたことにして`debug:dryrun`で、解除の確認、送るkind:3が最新版のタグを残してpだけ外れる・末尾に足されること、ボタンの表示が変わることまでを確かめた
- 実機（AndroidのChrome・iPadのSafari）での「フォローされています」「TL」タブ・自分のリポストとリアクションの表示・カスタム絵文字の行間（開発環境のChromiumで、ログインしたことにして実際のリレーから読み、表示を確かめた）
- 請求書のQRコードを実際のウォレットで読み取れるか（開発環境には読み取る手段がなく、表示までを確かめた）
- ザップの実際の支払いと、受領書が届いて画面が閉じるところ。開発環境では、署名と相手のLNURLサーバーの応答を差し替えて（実際のサーバーには請求書を作らせずに）、ザップリクエストの中身・callbackに送るパラメータ・金額が違う請求書で止まること・WebLN（偽物）で払うところまでを確かめた。一覧のザップは、実際の受領書を受け取り手のLNURLサーバーの`nostrPubkey`と照合して出すところまで確かめた
- 実機（AndroidのChrome・iPadのSafari・WindowsのChrome）での↑と、一番上にいないときに新着を差し込まないこと（開発環境のChromiumで、ログインしたことにして実際のリレーから読み、下にいる間は投稿が足されず位置も変わらないこと・一番上に戻ると新着が入ること・重ねた画面でも同じこと・新しい方を外したあとの↑で読み直すことまでを確かめた）。iPadのSafariが27より前だと、上の方の画像などが後から読み込まれたときに位置がずれることがある（ブラウザのスクロールの固定に対応していないため）
- 実機での案内画面の真ん中のログインボタン（開発環境のChromiumで、返事をしない偽の拡張機能を置いた場合に、修正後は真ん中でも開くことまでを確かめた）
- 実際のリレーでの「リポストの直後の投稿」（この作業環境からはリレーに WebSocket でつなげないため、開発環境の Chromium で、ページの中に偽のリレーを置き、署名したテスト用の投稿を返して確かめた：3分後・2時間後の投稿が出ること、リポストの前の投稿とその次の投稿は出ないこと、何も書いていない人は「見つかりませんでした」になること、押すとその投稿を開くこと、プロフィール画面の一覧にはボタンが出ないこと）
- 実機でのピッカーの最近使った絵文字（開発環境の Chromium で、偽の拡張機能でログインしたことにして、入力欄から送ったものが先頭に入ること・保存が無いときは前の固定の並びになることを確かめた）
- 実際のリレー・実際の署名での投稿（client タグ「okra」を含む）と、実際のアップロード先へのアップロード（開発環境の Chromium で、偽のログイン・偽のリレー・偽のアップロード先を置いて、eHagaki Lite で画像を選ぶと NIP-98 の認証つきで送ること、投稿に imeta・ハッシュタグ・client タグが入り署名が正しいこと、リプライが相手の読み込みリレーにも送られることまでを確かめた）。Blossom へのアップロードは、組み立て（認証ヘッダーと応答の読み取り）をテストで確かめただけ
- 実機（AndroidのChrome・iPadのSafari・WindowsのChrome）での Lite の投稿画面（キーボードを出したときの見た目、画像の選び方）
- 実機（AndroidのChrome・iPadのSafari・WindowsのChrome）での via の表示とヘッダーのアイコン（開発環境の Chromium で、ページの中に偽のリレーを置き、client タグ付きの投稿を返して、スレッド画面で via が出ること・タグの無い投稿には出ないこと・長い名前の切り方・ライトとダークの見た目を確かめた）

## 出典

- [NIP-01 Basic protocol flow description](https://github.com/nostr-protocol/nips/blob/master/01.md) — nostr-protocol/nips（GitHub）。kind:0 の name。1文字のタグだけが索引の対象（2026-11-21に確認）
- [NIP-07（window.nostr）](https://github.com/nostr-protocol/nips/blob/master/07.md) — nostr-protocol/nips（GitHub）
- [NIP-02 Follow List](https://github.com/nostr-protocol/nips/blob/master/02.md) — nostr-protocol/nips（GitHub）。kind:3 の形、content は使わないこと、全部の項目を入れること、新しいフォローは末尾に足すこと（SHOULD）。2026-11-21に確認
- [NIP-09 Event Deletion Request](https://github.com/nostr-protocol/nips/blob/master/09.md) — nostr-protocol/nips（GitHub）
- [NIP-11 Relay Information Document](https://github.com/nostr-protocol/nips/blob/master/11.md) — nostr-protocol/nips（GitHub）。2026-11-20に確認
- [NIP-19 bech32-encoded entities](https://github.com/nostr-protocol/nips/blob/master/19.md) — nostr-protocol/nips（GitHub）。2026-11-21に確認
- [NIP-21 `nostr:` URI scheme](https://github.com/nostr-protocol/nips/blob/master/21.md) — nostr-protocol/nips（GitHub）。nsec は除く。2026-11-21に確認
- [NIP-10 Text Notes and Threads](https://github.com/nostr-protocol/nips/blob/master/10.md) — nostr-protocol/nips（GitHub）
- [NIP-18 Reposts](https://github.com/nostr-protocol/nips/blob/master/18.md) — nostr-protocol/nips（GitHub）
- [NIP-22 Comment](https://github.com/nostr-protocol/nips/blob/master/22.md) — nostr-protocol/nips（GitHub）
- [NIP-23 Long-form Content](https://github.com/nostr-protocol/nips/blob/master/23.md) — nostr-protocol/nips（GitHub）
- [NIP-25 Reactions](https://github.com/nostr-protocol/nips/blob/master/25.md) — nostr-protocol/nips（GitHub）。リアクションは kind:7、対象は最後の `e` タグ（アドレス指定のイベントには `a` タグも）。2026-11-21に確認
- [NIP-92 Media Attachments Metadata (imeta)](https://github.com/nostr-protocol/nips/blob/master/92.md) — nostr-protocol/nips（GitHub）。imeta は本文の URL に合わせる（SHOULD）、本文に無い URL の imeta は無視してよい（MAY）。`m` などの項目は NIP-94 に従うとあり、NIP-94 は読んでいない。2026-11-21に確認
- [NIP-28 Public Chat](https://github.com/nostr-protocol/nips/blob/master/28.md) — nostr-protocol/nips（GitHub）
- [NIP-30 Custom Emoji](https://github.com/nostr-protocol/nips/blob/master/30.md) — nostr-protocol/nips（GitHub）。emoji タグの4つ目（絵文字セットのアドレス、optional）。2026-11-21に確認
- [NIP-38 User Statuses](https://github.com/nostr-protocol/nips/blob/master/38.md) — nostr-protocol/nips（GitHub）。2026-11-20に確認
- [NIP-40 Expiration Timestamp](https://github.com/nostr-protocol/nips/blob/master/40.md) — nostr-protocol/nips（GitHub）。2026-11-20に確認
- [NIP-89 Recommended Application Handlers](https://github.com/nostr-protocol/nips/blob/master/89.md) — nostr-protocol/nips（GitHub）。「Client tag」の節（2026-11-21に確認）
- [NIP-42 Authentication of clients to relays](https://github.com/nostr-protocol/nips/blob/master/42.md) — nostr-protocol/nips（GitHub）
- [NIP-24 Extra metadata fields and tags](https://github.com/nostr-protocol/nips/blob/master/24.md) — nostr-protocol/nips（GitHub）。kind:0 の display_name
- [NIP-44 Encrypted Payloads (Versioned)](https://github.com/nostr-protocol/nips/blob/master/44.md) — nostr-protocol/nips（GitHub）
- [NIP-46 Nostr Remote Signing](https://github.com/nostr-protocol/nips/blob/master/46.md) — nostr-protocol/nips（GitHub）
- [NIP-50 Search Capability](https://github.com/nostr-protocol/nips/blob/master/50.md) — nostr-protocol/nips（GitHub）
- [NIP-51 Lists](https://github.com/nostr-protocol/nips/blob/master/51.md) — nostr-protocol/nips（GitHub）。kind:10030 は `emoji` と `a`（kind:30030）、kind:30030 は `emoji`。2026-11-21に確認
- [NIP-55 Android Signer Application](https://github.com/nostr-protocol/nips/blob/master/55.md) — nostr-protocol/nips（GitHub）
- [NIP-57 Lightning Zaps](https://github.com/nostr-protocol/nips/blob/master/57.md) — nostr-protocol/nips（GitHub）。2026-11-20に確認
- [NIP-65 Relay List Metadata](https://github.com/nostr-protocol/nips/blob/master/65.md) — nostr-protocol/nips（GitHub）
- [NIP-78 Arbitrary custom app data](https://github.com/nostr-protocol/nips/blob/master/78.md) — nostr-protocol/nips（GitHub）
- [BUD-12 Blob management endpoints](https://github.com/hzrd149/blossom/blob/master/buds/12.md) — hzrd149/blossom（GitHub）
- [LUD-01 Base LNURL encoding and decoding](https://github.com/lnurl/luds/blob/luds/01.md) — lnurl/luds（GitHub）。CORS と状態コードの扱い。2026-11-20に確認
- [LUD-06 payRequest base spec](https://github.com/lnurl/luds/blob/luds/06.md) — lnurl/luds（GitHub）。2026-11-20に確認
- [LUD-12 Comments in payRequest](https://github.com/lnurl/luds/blob/luds/12.md) — lnurl/luds（GitHub）。2026-11-20に確認
- [LUD-16 Paying to static internet identifiers](https://github.com/lnurl/luds/blob/luds/16.md) — lnurl/luds（GitHub）。2026-11-20に確認
- [BOLT #11: Invoice Protocol for Lightning Payments](https://github.com/lightning/bolts/blob/master/11-payment-encoding.md) — lightning/bolts（GitHub）。QRコードには大文字を使う（SHOULD）。2026-11-20に確認
- [uqr](https://www.npmjs.com/package/uqr) — npm（リポジトリ：[unjs/uqr](https://github.com/unjs/uqr)）。MIT。版・ライセンスはnpmレジストリで2026-11-20に確認
- [eHagaki README](https://github.com/Lokuyow/ehagaki) — Lokuyow/ehagaki（GitHub）
- [eHagaki 埋め込み・統合ガイド](https://github.com/Lokuyow/ehagaki/blob/main/docs/EMBEDDING.md) — Lokuyow/ehagaki（GitHub）
- [eHagaki Web Component API（Full self-publish と Lite Host-owned、setSettings、setContext）](https://github.com/Lokuyow/ehagaki/blob/main/docs/WEB_COMPONENT.md) — Lokuyow/ehagaki（GitHub）。2026-11-21に確認
- [eHagaki iframe埋め込みガイド](https://github.com/Lokuyow/ehagaki/blob/main/docs/IFRAME_EMBEDDING.md) — Lokuyow/ehagaki（GitHub）
- [PR #321 Add uploaded media management](https://github.com/Lokuyow/ehagaki/pull/321) — Lokuyow/ehagaki（GitHub）。マージ日はリポジトリのコミット履歴で確認
- eHagakiのリプライ先の種類と送るkind — <https://lokuyow.github.io/ehagaki/web-component/>の配布物（Web Componentのassets）を2026-11-19に取得して確認。掲載ページ（ドキュメント）では確認できていない
- eHagakiの client タグの値と `clientTagEnabled` の初期値・受け付ける型、Full の投稿の組み立て（リプライ・引用・チャンネル・kind:1111 のタグ、リプライ通知・引用通知の既定）、アップロードの認証（NIP-98・Blossom のヘッダー）と設定の保存場所 — <https://lokuyow.github.io/ehagaki/web-component/>の配布物（`ehagaki-composer.js` と assets）を2026-11-21に取得して確認。掲載ページ（ドキュメント）では確認できていない
- eHagaki Lite の submit に渡る内容（context の形）・uploadMedia に渡る情報と受け付ける imeta・setCustomEmojis の検証 — <https://lokuyow.github.io/ehagaki/web-component/host-owned/>の配布物を2026-11-21に取得して確認。Lite の使い方は[Host-owned Composer Lite のサンプル](https://github.com/Lokuyow/ehagaki/blob/main/public/host-owned-composer-lite-example.html)（Lokuyow/ehagaki（GitHub））も見た
- [NIP-96 HTTP File Storage Integration](https://github.com/nostr-protocol/nips/blob/master/96.md)・[NIP-98 HTTP Auth](https://github.com/nostr-protocol/nips/blob/master/98.md) — nostr-protocol/nips（GitHub）。2026-11-21に確認
- [BUD-02 Blob upload](https://github.com/hzrd149/blossom/blob/master/buds/02.md)・[BUD-11 Nostr Authorization](https://github.com/hzrd149/blossom/blob/master/buds/11.md) — hzrd149/blossom（GitHub）。2026-11-21に確認
- [@konemono/nostr-login](https://www.npmjs.com/package/@konemono/nostr-login) — npm。READMEはnpmレジストリから取得して確認（リポジトリ：[TsukemonoGit/nostr-login](https://github.com/TsukemonoGit/nostr-login)）
- [まとめたー（matometr）](https://github.com/naczuki/matometr) — naczuki/matometr（GitHub）。nostr-loginのパッチ・日本語化、既定リレー、リアクションの取り切り方、設定の同期などを参考にした
- [nostter web/src/lib/components/content/Hashtag.svelte（カラーコードの色見本）](https://github.com/SnowCait/nostter/blob/main/web/src/lib/components/content/Hashtag.svelte) — SnowCait/nostter（GitHub）。2026-11-20時点のmainブランチで確認。ハッシュタグの判定は同じリポジトリの web/src/lib/Content.ts
- [るみるみ src/lib/func/constants.ts（検索リレー一覧と開発者コメント）](https://github.com/TsukemonoGit/lumilumi/blob/main/src/lib/func/constants.ts) — TsukemonoGit/lumilumi（GitHub）。2026-11-19時点のmainブランチで確認
- [Cloudflare（SvelteKit Docs › Adapters）](https://svelte.dev/docs/kit/adapter-cloudflare) — Svelte（svelte.dev）。2026-11-20に確認
- [Configuration（Workers › CI/CD › Builds）](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) — Cloudflare Workers docs（Cloudflare）。2026-11-20に確認
- [Build branches（Workers › CI/CD › Builds）](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/) — Cloudflare Workers docs（Cloudflare）。2026-11-20に確認
- [Troubleshooting builds（Workers › CI/CD › Builds）](https://developers.cloudflare.com/workers/ci-cd/builds/troubleshoot/) — Cloudflare Workers docs（Cloudflare）。2026-11-20に確認
- [Previews（Workers）](https://developers.cloudflare.com/workers/previews/) — Cloudflare Workers docs（Cloudflare）。2026-11-20に確認
- [Take control of your scroll - customizing pull-to-refresh and overflow effects](https://developer.chrome.com/blog/overscroll-behavior) — Chrome for Developers（Google）のブログ。2026-11-20に確認
- [overscroll-behavior](https://developer.mozilla.org/en-US/docs/Web/CSS/overscroll-behavior) — MDN Web Docs（Mozilla）。2026-11-20に確認
- [WebSockets Standard](https://websockets.spec.whatwg.org/) — WHATWG。接続に失敗したときに error のあと close を出すこと（「Feedback from the protocol」）。2026-11-20に確認
