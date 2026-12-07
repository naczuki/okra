// ご新規さんが覗ける TL（「いまの日本語 Nostr」）。ログイン前の画面の「ログインせずにのぞく」と、フォローが0人のホーム
export const peek = {
	// ログイン前の画面
	peekButton: 'ログインせずにのぞく',
	// のぞいている画面の上
	start: 'はじめる', // 新規登録の画面を開く
	login: 'ログイン',
	backLabel: 'はじめの画面に戻る', // 左上の okra の読み上げ名
	title: 'いまの日本語 Nostr',
	explain: '日本語のユーザーの投稿を機械的に絞って流しています。bot・ほかのサービスから転送された投稿は出しません。',
	empty: '投稿を探しています…',
	// フォローが0人のホームのカード
	cardTitle: 'まだ誰もフォローしていません',
	cardText: 'いま日本語で話しているユーザーです。気になったらフォローすると、ホームに投稿が流れます。',
	cardUserMeta: (time: string, count: number) => `${time}・${count}件の投稿`,
	cardMore: 'ほかのユーザーも見る',
	cardListLabel: 'いま日本語で話しているユーザー',
	// のぞいている人がリアクションなどを押したとき
	guestTitleReaction: 'リアクションするにはアカウントが要ります',
	guestTitleRepost: 'リポストするにはアカウントが要ります',
	guestTitlePost: '投稿するにはアカウントが要ります',
	guestTitleZap: 'ザップするにはアカウントが要ります',
	guestTitle: 'この操作にはアカウントが要ります',
	guestMessage: 'メールアドレスは要りません。すぐ作れます。',
	guestLogin: 'アカウントを持っている方はログイン',
	// 画像・動画のぼかし
	showImage: '画像を表示',
	showVideo: '動画を表示',
	altLine: (alt: string) => `画像の説明：${alt}`,
	// ログイン中に開く画面・紹介用のリンク
	copyLink: 'リンクをコピー',
	toastLinkCopied: 'リンクをコピーしました',
	openPeek: '開いてみる',
	// グローバルタブの切り替え
	globalViewLabel: 'グローバルで見るもの',
	globalAll: 'リレーTL',
	globalJapanese: '日本語TL',
	globalAbout: '日本語TLの説明'
};
