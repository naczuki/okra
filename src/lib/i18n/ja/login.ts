// ログイン（nostr-login の画面）。nostr-login は英語で出すので、左の英語を右の言葉に置き換えて出す
// 左の英語は nostr-login が出す文字そのもの。直すのは右だけ
export const login = {
	description: '拡張機能・Nostr Connect（NIP-46）・秘密鍵（nsec）でログインします', // ログイン画面の説明
	errorPrefix: 'エラー：', // nostr-login のエラーの前に付ける
	nsecWord: '秘密鍵', // 秘密鍵（nsec）のボタンを見分けるのに使う
	library: {
		'Log in': 'ログイン',
		'Sign up': '新規登録',
		Connect: '接続',
		'Read only': '見るだけ（npub）',
		'With extension': 'ブラウザ拡張（NIP-07）',
		'With nsec': '秘密鍵（nsec）',
		"If you don't have a profile please": 'アカウントをお持ちでない方は',
		'If you already have a profile please': 'すでにアカウントをお持ちの方は',
		'sign up': '新規登録',
		'log in': 'ログイン',
		'Select key store:': 'キーストアを選択してください',
		'Other key stores': 'その他',
		offline: 'オフライン',
		'User name': 'ユーザー名',
		'Connection string': '接続用コード',
		'Bunker URL': 'Bunker URL',
		'Establishing connection to your key storage.': 'キーストアに接続しています…',
		'Press Cancel to abort': '中止するにはキャンセルを押してください',
		// 署名などを依頼してから5秒たっても応答が無いときに右上に出る案内（キャンセルで待つのをやめる）
		'No response from signer. Check your key storage app.':
			'キーストアから応答がありません。キーストアのアプリを開いて確認してください。',
		Cancel: 'キャンセル',
		'Signing in...': 'ログインしています…',
		'Nostr profiles are based on cryptographic keys. You can create keys right here, or with a key storage app.':
			'Nostrのプロフィールは暗号鍵で管理されています。ここで鍵を作成するか、キーストアアプリを使えます。',
		'Install browser extension!': 'ブラウザ拡張をインストールしてください',
		'Try Alby, nos2x or Nostore': 'nos2x（Chrome）、nos2x-fox（Firefox）、Nostash（iOS）など',
		'Scan or copy the connection string with key store app':
			'キーストアアプリでコードを読み取るか、URLをコピーしてください',
		'Login with nsec': '秘密鍵（nsec）でログイン',
		'Enter your private key (nsec) to log in.': 'nsec1 から始まる文字列を入力してください',
		'Use at your own risk': 'お知らせ',
		'Entering your private key directly is not recommended. We suggest migrating to a key store service for better security.':
			'安全のため、秘密鍵を直接入力するのではなく、ブラウザ拡張やキーストアの使用をおすすめします。',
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
		'Continue to confirm the connection to your key storage.': 'キーストア側で接続の確認を続けてください。',
		Extension: '拡張機能',
		'No extension': '拡張機能なし',
		'No Nostr extension!': 'ブラウザ拡張が見つかりません',
		'Connect with bunker url': 'Bunker URLで接続',
		'Please enter the user name.': 'ユーザー名を入力してください。',
		'Please enter a bunker url provided by key store.': 'キーストアのBunker URLを入力してください。',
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
		'Connect to key store': 'キーストアに接続',
		Advanced: '詳細',
		'checking...': '確認中…',
		'Copy to clipboard': 'クリップボードにコピー'
	} as Record<string, string>
};
