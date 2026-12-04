// npub で見るだけログイン（nostr-login の「見るだけ（npub）」）。署名が要る操作はできない
export const readOnly = {
	welcomeButton: 'npub で見るだけ', // ログイン前の画面の、ログインの下のボタン
	badge: '見るだけ', // 右上の自分のアイコンの左の札
	myProfileLabel: '自分のプロフィール（見るだけでログイン中）', // 右上の自分のアイコンの読み上げ名
	// 投稿・リアクションなど署名が要る操作を押したときの案内
	blockedTitle: '見るだけでログインしています',
	blockedMessage: '投稿・リアクション・フォローなどをするには、拡張機能や署名アプリなどでログインし直してください。',
	relogin: 'ログインし直す',
	// 設定のアカウント欄
	settingsNote: '見るだけでログインしています（投稿・リアクションなどはできません）',
	methodName: '見るだけ（npub）'
};
