// 設定の画面
import { k } from '../detail.svelte';
export const settings = {
	// 画面
	title: '設定',

	// 表示
	display: '表示',
	theme: 'テーマ',
	themeSystem: '端末の設定',
	themeLight: 'ライト',
	themeDark: 'ダーク',
	dataSaver: 'モバイル用（通信量を抑える）',
	dataSaverHint: '画像・動画は押したときだけ読み込み、アイコンとリンクプレビューは読み込みません。カスタム絵文字とステータスは、下の2つの設定で決まります。ヘッダーのボタンでも切り替えられます。',
	emojiInSaver: 'モバイル用でもカスタム絵文字を表示する',
	emojiInSaverHint: 'オフにすると、モバイル用モード中はカスタム絵文字を「:name:」のショートコードで表示します。絵文字を選択する画面も同じです。',
	showStatus: 'タイムラインにステータスを表示する',
	showStatusHint1: '名前の下に、その人のステータス（NIP-38。', // このあとに吹き出しのアイコン
	showStatusHint2: ' はひとこと、', // このあとに音符のアイコン
	showStatusHint3: ' は聴いている曲）を表示します。オフにすると取得もしません。プロフィール画面には、この設定にかかわらず表示します。',
	statusInSaver: 'モバイル用でもステータスを表示する',
	statusInSaverHint: 'オフにすると、モバイル用モード中はステータスの取得と表示を停止します。',
	showBirthday: 'タイムラインに誕生日のケーキを表示する',
	get showBirthdayHint1() { // このあとにケーキのアイコン
		return k('誕生日（NIP-24）が今日のユーザーのアイコンの右下に、');
	},
	showBirthdayHint2: ' を重ねて表示します。プロフィール画面には、この設定にかかわらず表示します。',
	animation: 'アニメーション画像の再生',
	animationOption: {
		system: 'アクセシビリティの設定に従う',
		play: '常に再生',
		still: '静止画',
		'3': '3秒',
		'5': '5秒',
		'10': '10秒',
		'15': '15秒',
		'30': '30秒'
	},
	animationHint: 'GIFなどの動く画像とカスタム絵文字の設定です。',
	animationDevice: (reduce: boolean) =>
		reduce ? 'この端末は今、アニメーション効果がオフ（動きを減らす）です。' : 'この端末は今、アニメーション効果がオンです。',
	// 通知
	notifications: '通知',
	notificationScope: '通知を受け取る範囲',
	notificationScopeOption: {
		all: 'すべてのユーザー',
		fof: 'フォローのフォローまで',
		follows: 'フォローしているユーザーだけ'
	},
	notificationScopeFofHint: 'フォローしているユーザーと、その人たちがフォローしているユーザー',
	notificationZapAlways: 'zap は範囲の外でも表示する',
	homeNotifications: 'ホームTLに通知を流す',
	homeNotificationsHint:
		'チェックを入れた通知をホームTLに表示します。フォローしているユーザーからのリプライ・メンション・リポスト・引用は設定にかかわらず表示されます。',
	homeNotificationTypesLabel: 'ホームTLに流す通知の種類', // 種類のチェックのまとまりの読み上げ名
	homeNotificationGroup: {
		reaction: 'リアクション',
		reply: 'リプライ・メンション',
		repost: 'リポスト',
		quote: '引用',
		zap: 'zap',
		other: 'バッジ・投票の回答'
	},
	channelInHome: 'ホームTLにチャンネルの作成・書き込みを流す',
	get channelInHomeHint() {
		return k('フォローしているユーザーが作ったチャンネル（kind:40）と、チャンネルへの投稿（kind:42）をホームTLに表示します。');
	},
	keepSearch: '直近の検索結果を保持',
	expertMode: 'わかる人用モード',
	expertModeHint:
		'Nostr のしくみが分かる人向けです。投稿などの「その他」に、JSON（受け取ったリレー）・ブロードキャスト・16進数の ID のコピーを出し、ID は「ID（nevent）をコピー」のように形まで表示します。説明の文に種類の番号（kind:3 など）を添え、設定の「リレー」に検索などに使うリレーを出します。この端末のみの設定です。',
	keepSearchHint: '検索画面を閉じても、検索ワード・絞り込み・結果を残し、次に開いたときにそのまま表示します。ページを再読み込みすると消えます。',

	// 文字・タブ
	text: '文字',
	tabs: 'タブ',
	tabsHint:
		'表示するタブと並び順を選びます。左のつまみをドラッグすると並べ替えられます（つまみを選んで ↑↓ キーでも）。1つ以上表示する必要があります。この端末のみの設定です。',
	tabReorder: (name: string) => `${name}の並べ替え（↑↓で動かす）`, // つまみの読み上げ名
	tabReorderTip: 'ドラッグで並べ替え',
	tabMoved: (name: string, pos: number, total: number) => `${name}を${total}個中${pos}番目に動かしました`, // 読み上げ用
	tabOrderReset: '元の並びに戻す',
	wheelSwitchTabs: 'タブバーの上でホイールを回して、タブを切り替える',
	wheelSwitchTabsHint: 'Shift を押しながら回すと、タブバーをスクロールします。',

	// リアクション
	reaction: 'リアクション',
	loginRequired: 'ログインすると使えます。',
	defaultReaction: 'デフォルトのリアクション',
	change: '変更',
	defaultReactionHint1: 'リアクションボタンを押すと、ここで選択した絵文字を送信します（もう一度押すと取り消します）。横の ', // このあとに＋のアイコン
	defaultReactionHint2: ' でほかの絵文字を選択でき、', // このあとに▽のアイコン
	get defaultReactionHint3() {
		return k(' でリアクション・リポスト・引用・zap の一覧を開けます。この設定はアプリ専用データ（NIP-78 kind:30078）として保存され、端末間で同期されます。');
	},
	// 自分の絵文字リスト（NIP-51 kind:10030）。「リアクション」の中の折りたたみ。ミュートの一覧と同じ形
	emojiList: '自分の絵文字リスト',
	emojiListNone: '絵文字リストに何も入っていません',
	emojiListSet: (count: number) => `セット・${count}個`,
	emojiListSetLoading: 'セット・読み込み中',
	emojiListSingle: '1つずつ足した絵文字',
	emojiListRemove: '外す',
	emojiListOpenLabel: (name: string) => `「${name}」の中身を見る`,
	emojiListRemoveLabel: (name: string) => `「${name}」を外す`,
	toastEmojiListRemoved: (name: string) => `「${name}」を絵文字リストから外しました`,

	// 投稿
	post: '投稿',
	postHint: '投稿画面では、「:」に続けて文字を打つとカスタム絵文字、「@」に続けて打つとメンションの候補が出ます。Ctrl＋Enter（Mac は ⌘＋Enter）でも投稿できます。',
	clientTag: '投稿にクライアント名を付ける',
	get clientTagHint() {
		return k('投稿・リプライ・引用・リポスト・リアクションに、クライアント名「okra」（NIP-89 の client タグ）を付けます。対応しているクライアントでは「via okra」と表示されます。この端末のみの設定です。');
	},
	compress: '画像・動画の圧縮',
	compressHint: 'アップロードの前に、画像・動画を縮小するサイズを選択します。「オリジナル」は縮小せずにそのまま送信します。この端末のみの設定です。',
	compressImage: '画像',
	compressImageHint: '「高」は短い辺 2048px、「中」は 1024px、「低」は 800px の WebP に変換します。20KB 以下のファイルと GIF は、縮小せずにそのまま送信します。',
	compressVideo: '動画',
	compressVideoHint: '「高」は長い辺 1280px、「中」は 640px、「低」は 320px の MP4（H.264・AAC）に変換します。200KB 以下のファイルは、縮小せずにそのまま送信します。',
	qualityNone: 'オリジナル',
	qualityHigh: '高',
	qualityMedium: '中',
	qualityLow: '低',
	upload: '画像・動画のアップロード先',
	uploadHint: '投稿に添付する画像・動画（圧縮後）と、絵文字メーカーで作った絵文字をアップロードするサーバーです。この端末のみの設定です。',
	uploadProtocol: '方式',
	uploadNip96Url: 'アップロードの API の URL',
	uploadBlossomUrl: 'Blossom サーバーの URL',
	uploadInvalid: 'https:// で始まる URL を入力してください。',
	uploadNip96Hint: (presets: string) => `URL を入力するか、入力欄の候補から選択できます（${presets}）。`,
	uploadBlossomHint: 'Blossom（BUD-02）サーバーの URL を入力してください（例：https://blossom.primal.net）。',
	uploadCurrent: (protocol: string, url: string) => `現在の設定：${protocol}　${url}`,
	toastUploadSaved: 'アップロード先を保存しました',

	// ミュート
	mute: 'ミュート',
	get muteHint() {
		return k('ミュートの一覧です（NIP-51 kind:10000）。このアプリで追加したものは、暗号化（NIP-44）して非公開で保存します。');
	},
	mutePrivateFailed: (error: string) => `非公開の項目を読み込めませんでした：${error}。読み込めるまでは、ミュートの変更を保存しません。`,
	muteUsers: 'ユーザー',
	muteThreads: 'スレッド',
	muteHashtags: 'ハッシュタグ',
	muteWords: '単語',
	mutePrivate: '非公開',
	mutePublic: '公開',
	unmute: '解除',
	muteUsersNone: 'ミュートしているユーザーはいません',
	muteThreadsNone: 'ミュートしているスレッドはありません',
	muteHashtagsNone: 'ミュートしているハッシュタグはありません',
	muteWordsNone: 'ミュートしている単語はありません',
	hashtagPlaceholder: '#なしで入力',
	hashtagLabel: 'ミュートするハッシュタグ',
	add: '追加',
	wordPlaceholder: '単語を入力',
	wordLabel: 'ミュートする単語',
	muteWordsHint: '本文とカスタム絵文字（ショートコード・画像の URL）に含まれていれば隠します。リアクションにも効きます。',
	// 「ほかのクライアントで登録した項目のうち 1 件は、…」。「1 件」を押すと中身が開く
	muteOthersBefore: 'ほかのクライアントで登録した項目のうち ',
	muteOthersCount: (n: number) => `${n} 件`,
	muteOthersAfter: 'は、このアプリでは使いません。保存しても消えずに残ります。',
	muteOthersLabel: (n: number) => `${n} 件の中身を見る`,
	// 中身の一覧の1行目。「言葉（タグ名）」の形で出す。知らないタグは muteOtherUnknown
	muteOtherKinds: {
		p: 'ユーザー',
		e: 'スレッド',
		t: 'ハッシュタグ',
		word: '単語',
		a: 'リストや記事など',
		client: '作ったクライアント',
		alt: '説明文',
		emoji: 'カスタム絵文字',
		r: 'URL'
	} as Record<string, string>,
	muteOtherUnknown: '知らない種類',
	muteOtherNoName: '名前のないタグ',
	muteOtherNoValue: '（値なし）',
	muteOtherBadId: 'ID の形が読めないため使いません',
	muteOtherEmpty: '中身が空のため使いません',
	toastHashtagSpace: 'ハッシュタグには空白を入れられません',

	// ピン留め（設定の「タブ」の中。ふだんはチャンネル・リストのタブのピンから足す）
	unpin: 'ピン留めを外す',
	tabUnpin: (name: string) => `${name}のピン留めを外す`, // 読み上げ名
	searchTabRemove: 'タブから外す', // 検索を保存したタブ
	searchTabRemoveLabel: (name: string) => `${name}をタブから外す`, // 読み上げ名
	pinAdd: 'ピン留めしてタブを足す',
	get pinAddHint() {
		return k('ふだんはチャンネル・リストのタブのピンから足せます。そのタブを隠しているときはここから足せます。どれをピン留めしたかはアプリ専用データ（kind:30078）に保存し、端末間で同期します。');
	},
	pinAddNone: 'ピン留めできる参加中のチャンネル・リストはありません',
	pinPick: 'ピン留めするもの',
	pinGroupChannels: '参加中のチャンネル',
	pinGroupLists: 'リスト',
	pin: 'ピン留め',
	pinPlaceholder: 'チャンネルの nevent / note / ID',
	pinNip28Note: 'このアプリが扱うのは NIP-28 のチャンネルです。NIP-28 の仕様には「NIP-29 を推奨」という注記があります。',
	toastPinned: 'ピン留めしました',
	toastUnpinned: 'ピン留めを外しました',
	toastNeedChannelId: 'nevent / note / 16進数64桁の ID を入力してください',
	toastChannelNotFound: 'チャンネル（kind:40）が見つかりませんでした',

	// リレー
	relays: 'リレー',
	// わかる人用モード：リレーのつながりの印の読み上げ名（ふつうに切れているだけのものは印を出さない）
	relayMark: { ok: '接続中', retry: '再接続中', error: 'エラー' },
	// わかる人用モード：自分のリレーリスト以外に okra が自動で接続しているリレー
	auxRelays: '自動で接続しているリレー',
	auxRelaysSub: '今つながっているものと、最近使ったもの',
	// 何に使うか（読み込みだけのときと、書き込むとき）。箇条書きで出す
	auxRelaysNote: '自分のリレーリスト以外に、okra が接続しているリレーです（補助リレー）。',
	auxRelaysUses: [
		'ふだん：検索、プロフィールの取得、ほかのユーザーの投稿の読み込み（読み込み（REQ）のみ）',
		'リプライ・メンション：宛先のユーザーの読み込みリレー（NIP-65）に書き込み（EVENT）',
		'チャンネルへの投稿：チャンネルのリレーに書き込み',
		'投票の回答：投票で指定されたリレーに書き込み',
		'削除リクエスト（kind:5）：その投稿を受け取ったリレーと、宛先のユーザーの読み込みリレーに書き込み'
	],
	auxRelaysLegend: 'リレーリストには入りません。丸の付いているものが接続中、付いていないものは最近使ったものです。',
	auxRelaysNone: '補助リレーはまだありません',
	auxRelayUse: {
		search: '検索',
		index: 'プロフィールの取得',
		fallback: 'リレーリストが無いときの代わり',
		other: 'ほかのユーザーのリレー'
	},
	get relayList() {
		return k('リレーリスト（NIP-65 kind:10002）');
	},
	relayListSaved: '保存済みのリレーリストを使用しています。',
	get relayListFallback() {
		return k('リレーリスト（kind:10002）が見つからないため、代替リレーを使用しています。保存すると新しく作成されます。');
	},
	relayRead: '読み込み',
	relayWrite: '書き込み',
	relayRemove: '削除',
	relaysNone: 'リレーがありません',
	relayAddLabel: '追加するリレーの URL',
	relayListSave: 'リレーリストを保存',
	revert: '元に戻す',
	relayCount: (read: number, write: number) => `読み込み ${read} 件・書き込み ${write} 件。`,
	relayNeedBoth: '読み込み・書き込みのリレーがそれぞれ1つ以上必要です。',
	relayTooMany: 'NIP-65 では、それぞれ2〜4個に抑えるよう勧めています。',
	relaySaveNote: '保存の前に最新のリレーリストを取り直して、リレーの部分だけを書き換えます。保存すると、プロフィール・フォロー・リレーリストを新しい書き込みリレーにも送信します。',
	otherRelays: '追加のリレー（この端末のみ）',
	otherRelaysSub: '検索・予備・プロフィール探索用に、自分で設定したリレー',
	searchRelays: '検索に使うリレー（NIP-50。1行に1つ）',
	indexRelays: 'プロフィール・フォロー・リレーリストを検索するリレー',
	fallbackRelaysNote: '「リレーリスト（kind:10002）が見つからないときに使うリレー」の変更は次回ログイン時から反映されます。',
	fallbackRelays: 'リレーリスト（kind:10002）が見つからないときに使うリレー',
	resetRelays: '初期値に戻す',
	toastRelaySettingsSaved: 'リレー設定を保存しました',
	toastNeedWss: 'wss:// で始まる URL を入力してください',
	toastRelayExists: '既にリストにあるリレーです',
	confirmRelaysTitle: 'リレーリストを保存しますか？',
	confirmRelaysMessage: (read: number, write: number, create: boolean) => k(`リレーリスト（kind:10002）を送信します（読み込み ${read} 件・書き込み ${write} 件）。${create ? 'リレーリスト（kind:10002）が見つからないため、新規作成します。' : ''}`),
	confirmRelaysOk: '保存する',
	toastRelayListSaved: 'リレーリストを保存しました',

	// アカウント
	account: 'アカウント',
	// 一番下（バージョンの上）。ご新規さんに送る、ログインせずにのぞける画面のリンク
	introduce: 'okra を紹介する',
	introduceNote: 'ログインしなくても、日本語のユーザーの投稿をのぞける画面のリンクです。初めての人に送るときに。',
	// raw は nostr-login が返す値（extension など）。わかる人用モードのときだけ添える
	loginMethod: (name: string, raw?: string) => `ログイン方法：${name}${raw ? `（${raw}・nostr-login）` : ''}`,
	loginMethodNames: {
		extension: 'ブラウザの拡張機能',
		connect: '署名アプリ（Nostr Connect）',
		local: '秘密鍵（この端末に保存）',
		otp: 'ワンタイムコード',
		readOnly: '見るだけ（npub）'
	},
	loginMethodUnknown: '不明',
	logout: 'ログアウト',
	// 秘密鍵がこの端末にしか無いとき（秘密鍵の貼り付け・新規登録）に、ログアウトの前に出す確認
	logoutKeyTitle: 'ログアウトの前に',
	logoutKeyMessage: '次にログインするときは、秘密鍵（パスワードのようなもの）が必要です。このままログアウトすると okra から消えて取り出せなくなります。',
	logoutKeySteps: [
		'「秘密鍵をコピーする」を押す',
		'メモアプリやパスワード管理アプリに貼り付けて保存する',
		'下のチェックを入れて、ログアウトする'
	],
	logoutKeyCopy: '秘密鍵をコピーする',
	logoutKeyCopied: 'コピーしました。メモアプリなどに貼り付けて保存してください',
	logoutKeyCopyFailed: 'コピーできませんでした。下の秘密鍵を長押しか右クリックでコピーしてください',
	logoutKeyFieldLabel: '秘密鍵', // コピーできなかったときに出す欄の読み上げ名
	logoutKeySaved: '保存しました',
	logoutKeyOk: 'ログアウトする',
	// いつでも秘密鍵をコピーする（鍵がこの端末にあるときだけ。ほかのクライアントにログインするときなど）
	nsecCopy: '秘密鍵をコピー…',
	nsecCopyTitle: '秘密鍵をコピー',
	nsecCopyMessage: '秘密鍵はアカウントのパスワードのようなものです。ほかのクライアントにログインするときや、控えておくときに使います。',
	nsecCopyWarnings: [
		'人に見せたり送ったりしないでください。知られるとアカウントを乗っ取られ、取り戻せません',
		'貼り付けるのは、信頼できるクライアントやパスワード管理アプリだけにしてください'
	],
	nsecCopyOk: 'コピーする',
	nsecCopied: 'コピーしました',
	nsecCopyClipboardNote: 'コピーした内容は、Windows のクリップボード履歴などに残ることがあります。',
	// 拡張機能・署名アプリでログインしているとき。okra からは取り出せない
	nsecElsewhere: {
		extension: '秘密鍵はブラウザの拡張機能の中にあります。取り出すときは拡張機能から。',
		connect: '秘密鍵は署名アプリの中にあります。取り出すときは署名アプリから。'
	} as Record<string, string>,
	commitLink: (commit: string) => `コミット ${commit} を GitHub で見る`
};
