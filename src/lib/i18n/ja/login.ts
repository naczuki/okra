// ログイン（nostr-login の画面）。nostr-login は英語で出すので、左の英語を右の言葉に置き換えて出す
// 左の英語は nostr-login が出す文字そのもの。直すのは右だけ
export const login = {
	description: '拡張機能・Nostr Connect（NIP-46）・秘密鍵（nsec）でログインします', // ログイン画面の説明
	errorPrefix: 'エラー：', // nostr-login のエラーの前に付ける
	nsecWord: '秘密鍵（nsec）',
	readOnlyWord: 'npubログイン', // 見るだけのボタンを見分けるのに使う // 秘密鍵（nsec）のボタンを見分けるのに使う（「秘密鍵を作る」などは含めない）
	version: (v: string) => `バージョン：${v}`, // ⓘ の画面の「Version: 1.15.3」
	library: {
		'Log in': 'ログイン',
		'Sign up': '新規登録',
		Connect: 'アプリで接続',
		'Read only': 'npubログイン（見るだけ）', // わかっている人しか使わないので、nostrLoginUi.ts で目立たない色にして一番下に置く
		'With extension': 'ブラウザ拡張（NIP-07）',
		'With nsec': '秘密鍵（nsec）',
		"If you don't have a profile please": 'アカウントをお持ちでない方は',
		'If you already have a profile please': 'すでにアカウントをお持ちの方は',
		'sign up': '新規登録',
		'log in': 'ログイン',
		'Select key store:': 'アプリを選んでください',
		'Other key stores': 'ほかのアプリ', // nostrLoginUi.ts で隠している（Amber の行と同じ動きなので）
		Amber: 'Amber,nokandroなど、このスマホの署名アプリ', // 接続の一覧。スマホでは入っている署名アプリが開き、PC では QR コードの画面を開く（nostrLoginUi.ts）
		offline: 'オフライン',
		'User name': 'ユーザー名（nsec.app など）', // 「もっと見る」の中。name@nsec.app のような、秘密鍵を預けたサービスの名前でつなぐ
		'Connection string': '他端末の署名アプリとの接続用QRコード',
		'Bunker URL': 'Bunker URL',
		'Establishing connection to your key storage.': '秘密鍵を預けたアプリに接続しています…',
		'Press Cancel to abort': '中止するにはキャンセルを押してください',
		// 署名などを依頼してから5秒たっても応答が無いときに右上に出る案内（キャンセルで待つのをやめる）
		'No response from signer. Check your key storage app.':
			'秘密鍵を預けたアプリから応答がありません。アプリを開いて確認してください。',
		Cancel: 'キャンセル',
		'Signing in...': 'ログインしています…',
		'Nostr profiles are based on cryptographic keys. You can create keys right here, or with a key storage app.':
			'Nostr にはメールアドレスの登録がありません。かわりに、ここで作る秘密鍵（パスワードのようなもの）でログインします。',
		'Install browser extension!': 'ブラウザ拡張をインストールしてください',
		'Try Alby, nos2x or Nostore': 'nos2x（Chrome）、nos2x-fox（Firefox）、Nostash（iOS）など',
		'Scan or copy the connection string with key store app':
			'秘密鍵を預けたアプリ（Amber など）でQRコードを読み取るか、URLをコピーしてください',
		'Login with nsec': '秘密鍵でログイン',
		'Enter your private key (nsec) to log in.': 'nsec1 から始まる秘密鍵を貼り付けてください。',
		'Use at your own risk': 'お知らせ',
		'Entering your private key directly is not recommended. We suggest migrating to a key store service for better security.':
			'秘密鍵をそのまま貼り付けるより、ブラウザ拡張や秘密鍵を預けるアプリを使うほうが安全です。',
		'Please enter your nsec': '秘密鍵（nsec）を入力してください',
		'Invalid nsec format': '秘密鍵（nsec）の形式が正しくありません',
		'Invalid key type, expected nsec': 'nsec1 から始まる秘密鍵を入力してください',
		'Secret key (nsec)': '秘密鍵（nsec）',
		Login: 'ログイン',
		Back: '戻る',
		Close: '閉じる',
		Confirm: '確認',
		'Confirming...': '確認中…',
		Continue: '続ける',
		'Continue to confirm the connection to your key storage.': '秘密鍵を預けたアプリで接続の確認を続けてください。',
		Extension: '拡張機能',
		'No extension': 'ブラウザ拡張が見つかりません',
		'No Nostr extension!': 'ブラウザ拡張が見つかりません',
		'Connect with bunker url': 'Bunker URLで接続',
		'Please enter the user name.': 'ユーザー名を入力してください。',
		'Please enter a bunker url provided by key store.': '秘密鍵を預けたアプリの Bunker URL を貼り付けてください。',
		'Invalid code': 'コードが正しくありません',
		'Invalid name': '名前が正しくありません',
		'Service unavailable': 'サービスが利用できません',
		'Copied!': 'コピーしました！',
		// ログイン画面の NIP-46 のリレー設定（開閉の ▶・▼ と同じテキストに入っている。translate で分けて訳す）
		'Advanced: Relay Settings': 'NIP-46 のリレー設定',
		'Nip46 Relays:': 'NIP-46 のリレー：',
		'Reset to defaults': '既定に戻す',
		Add: '追加',
		'Remove relay': 'リレーを削除',
		'Relay URL': 'リレーの URL',
		'Connect to key store': 'アプリで接続',
		Advanced: 'もっと見る', // 接続の一覧の下。開くと接続用コード（QR）と Bunker URL が出る
		'checking...': '確認中…',
		'Copy to clipboard': 'クリップボードにコピー',
		// 見出しの右のボタン（読み上げ用の文字）
		'Nostr Login': 'Nostr ログイン',
		'Change theme': '明るさを切り替える',
		Info: 'このログイン画面について',
		// アカウントの切り替え（okra では出さない設定だが、隠れた部品に入っている）
		'Switch profile': 'アカウントを切り替える',
		'Add profile': 'アカウントを追加',
		// ⓘ の画面。リンクの前後で文が分かれているので、つなげて読める日本語にしている
		'Learn more about Nostr': 'Nostr について詳しくは',
		here: 'こちら',
		'.': '。',
		'This is a': 'このログイン画面は',
		fork: '派生版',
		of: 'です。元は',
		"'s open-source tool.": ' のオープンソースのツールです。',
		'Source:': 'ソースコード：',
		// 新規登録。「キーストアで作る」と、登録後の「キーストアに取り込む」は nostrLoginUi.ts で隠している（秘密鍵を預けるサービスが止まりがちなので）
		'Create keys': '秘密鍵を作る',
		'With key store': 'キーストアで作る',
		'Create keys with key store': 'アプリで秘密鍵を作る',
		'Choose some username and a key store service.': 'ユーザー名と、秘密鍵を預けるサービスを選んでください。',
		Name: '名前',
		'Display name': '表示名',
		'Create profile': 'アカウントを作成',
		'Create Nostr profile': 'Nostr のアカウントを作成',
		'Choose any username, you can always change it later.':
			'お好きなユーザー名を決めてください。あとからいつでも変えられます。',
		Username: 'ユーザー名',
		'Enter username': 'ユーザー名を入力',
		'Get started': 'はじめる',
		'Proceed to creating your Nostr profile in a new tab.': '新しいタブで Nostr のアカウントを作ります。',
		'Creating...': '作成しています…',
		'Almost ready!': 'もうすぐです',
		'Publishing your profile on Nostr.': 'Nostr にプロフィールを公開しています。',
		// 新規登録のあとの秘密鍵の保存（文は <br> で区切られた4つに分かれている）
		'Back up your keys': '秘密鍵を保存してください',
		'Nostr profiles are controlled by cryptographic keys.': '秘密鍵は、このアカウントのパスワードのようなものです。',
		'Your keys are currently only stored in this browser tab, and may be lost if you close it.':
			'いまはこのタブの中にしかなく、タブを閉じると消えて、このアカウントに二度とログインできなくなります。',
		'You should backup your keys.': '下のボタンから秘密鍵を保存してください。',
		'We recommend to import your keys into a key store service, to protect them and to use with other apps.':
			'メモアプリやパスワード管理アプリに貼り付けておくと安心です。',
		'Import to key store': 'キーストアに取り込む',
		'Export keys': '秘密鍵を保存する',
		'Key export': '秘密鍵の保存',
		'Copy your keys and store them in a safe place, like a password manager.':
			'秘密鍵をコピーして、メモアプリやパスワード管理アプリに保存してください。',
		'You can sign into other Nostr apps by pasting your keys into them.':
			'ほかの Nostr アプリでも、この秘密鍵を貼り付けるとログインできます。',
		'Your keys must be kept secret, never share them with anyone.': '秘密鍵を知られると、誰でもあなたになりすませます。人に見せないでください。',
		'Import keys to storage service': '秘密鍵をアプリに預ける',
		'Choose a service': 'サービスを選んでください',
		'Your Nostr keys will be imported into the service you choose. You will manage your keys on their website.':
			'秘密鍵を、選んだサービスに預けます。秘密鍵はそのサービスのサイトで管理します。',
		'Default provider is a fine choice to start with.': '迷ったら、最初から選ばれているサービスで大丈夫です。',
		'Start importing': '取り込みを始める',
		'You will be prompted to import keys to the chosen service, and this website will connect to your keys.':
			'選んだサービスで秘密鍵を預ける画面が開きます。預けると、okra はそのサービスを通してログインします。',
		// ログアウトで秘密鍵が消えるときの確認
		'Delete keys?': '秘密鍵が消えます',
		'Your profile keys are stored in this browser tab and will be deleted if you log out, and your profile will be inaccessible.':
			'このアカウントの秘密鍵はこのタブの中にしかありません。保存しないままログアウトすると消えて、二度とログインできなくなります。',
		'Backup keys': '秘密鍵を保存する',
		'Logout and delete keys': '保存せずにログアウト',
		'Log out': 'ログアウト',
		// ユーザー名（Nostr アドレス）で接続
		'Please enter your user name.': 'ユーザー名を入力してください。',
		'Nostr address': 'Nostr アドレス（NIP-05）',
		// 見るだけ
		'Log in to read only': '見るだけでログイン',
		'Please enter the user name or npub of any Nostr user.':
			'見たいユーザーの npub か Nostr アドレス（NIP-05）を入力してください。',
		'Public key or Nostr address': '公開鍵（npub）または Nostr アドレス',
		'npub or name@domain': 'npub または name@domain',
		// Bunker URL の QR コードの読み取り
		'Scan QR Code': 'QRコードを読み取る',
		'Camera not available': 'カメラが使えません',
		'Camera not found.': 'カメラが見つかりません。',
		'Failed to access camera': 'カメラにアクセスできませんでした',
		'No QR code found': 'QRコードが見つかりません',
		// 接続を待つあいだ
		'Waiting for connection': '接続を待っています',
		'Connecting...': '接続しています…',
		'Please confirm the connection in your key storage app.': '秘密鍵を預けたアプリで接続を確認してください。',
		// アカウントの一覧（切り替え）
		'Your profiles': 'アカウント',
		'Switch between active profiles or choose a recent one for fast login.':
			'ログイン中のアカウントを切り替えるか、最近使ったアカウントですぐにログインできます。',
		'Active profiles': 'ログイン中',
		'Recent profiles': '最近使ったアカウント',
		'You can also': 'または',
		'add another profile': '別のアカウントを追加',
		// DM で届く一度きりのコードでログイン（okra では使っていない）
		'Log in with DM': 'DM でログイン',
		'Please enter your user name or npub, and we will send you a direct message with a one-time code.':
			'ユーザー名か npub を入力すると、一度だけ使えるコードを DM で送ります。',
		'Enter the code': 'コードを入力',
		'Please enter the one-time code we sent to you as a direct message on Nostr.':
			'Nostr の DM で届いたコードを入力してください。',
		'One-time code': '一度だけ使えるコード',
		// エラー（「Error: 〜」の形で出るものと、そのまま出るものがある）
		'Already taken': 'このユーザー名はすでに使われています',
		'Name not found': 'ユーザー名が見つかりません',
		'Select service': 'サービスを選んでください',
		'Please enter some nickname': 'ユーザー名を入力してください',
		'Rejected by user': '拒否されました',
		'Cancelled by user': 'キャンセルしました',
		Cancelled: 'キャンセルしました',
		'Bad bunker url': 'Bunker URL が正しくありません',
		'Bad connect info': '接続の情報が正しくありません',
		'Bad npub': 'npub が正しくありません',
		'Bad nsec value': '秘密鍵（nsec）が正しくありません',
		'Invalid user name or bunker url': 'ユーザー名か Bunker URL が正しくありません',
		'Domain required': 'ドメインを入れてください',
		'Popup blocked. Try again, please!': 'ポップアップがブロックされました。もう一度お試しください',
		'Failed to connect to any relay': 'どのリレーにも接続できませんでした',
		'Connect timeout: no response from signer': '秘密鍵を預けたアプリから応答がなく、時間切れになりました',
		'Connection timeout: no response from signer': '秘密鍵を預けたアプリから応答がなく、時間切れになりました',
		'Failed to get pubkey from signer': '秘密鍵を預けたアプリから公開鍵を受け取れませんでした',
		'Timeout getting user pubkey': '公開鍵の受け取りが時間切れになりました',
		'Timeout creating account': 'アカウントの作成が時間切れになりました',
		'Signer is not initialized. Please reconnect.': '秘密鍵を預けたアプリとの接続が切れています。もう一度接続してください。'
	} as Record<string, string>
};
