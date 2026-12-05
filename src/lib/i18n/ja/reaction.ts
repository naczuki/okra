// リアクションのボタンと、一覧（▽）：リアクション・リポスト・引用・zap
import { k } from '../detail.svelte';
export const reaction = {
	// ボタン
	sendDefault: 'デフォルトのリアクションを送信',
	undo: 'リアクションを取り消す',
	pickOther: 'ほかのリアクションを選択',
	summary: 'リアクション・リポスト・引用・zap の一覧',

	// リアクションの中身（+ と -）
	like: 'いいね',
	likeTip: 'いいね（+）',
	dislike: 'よくない',
	dislikeTip: 'よくない（-）',

	// 絵文字を選ぶ画面
	picker: 'リアクション', // 画面の読み上げ名
	pickerTitle: 'リアクション',
	pickerTitleToReaction: 'リアクション（リアクションへ）', // リアクションにリアクションするとき
	pickerTitleToRepost: 'リアクション（リポストへ）', // リポストにリアクションするとき
	pickerTitleDefault: 'デフォルトのリアクションを選択',
	pickerTitleInsert: '本文にカスタム絵文字を挿入',
	pickerCurrentDefault: '今のデフォルト：',
	toastDefaultChanged: 'デフォルトのリアクションを変更しました',
	recent: '最近使った絵文字',
	textPlaceholder: '絵文字や文字を入力',
	textLabel: 'リアクションの内容',
	search: 'カスタム絵文字を検索',
	create: '作成',
	createFromText: 'この文字で作成',
	createTip: 'カスタム絵文字を作成',
	createFromTextTip: (text: string) => `「${text}」から絵文字を作成`,
	get noCustomEmoji() {
		return k('カスタム絵文字（kind:10030）が登録されていません');
	},

	// 取り消し
	confirmUndoTitle: 'リアクションを取り消しますか？',
	toastUndone: 'リアクションを取り消しました',

	// 一覧の見出し（アイコンの横。読み上げ用）
	headReaction: 'リアクション',
	headRepost: 'リポスト',
	headQuote: '引用',
	zapTotal: (sats: string) => `（合計 ${sats} sats）`,

	// 一覧の行のボタン
	repostThis: 'このリアクションをリポスト',
	reactToThis: 'このリアクションにリアクション',
	openQuote: 'この引用を開く',

	// リポストの直後の投稿
	afterFetch: '直後の投稿を取得',
	afterRefetch: '直後の投稿を取得し直す',
	afterFetching: '取得中…',
	afterFetchTip: 'リポストしたアカウントが、リポスト後に最初に投稿した内容を取得します',
	afterOpenTip: (time: string) => `リポストの直後の投稿を開く（${time}）`,
	// 「3分後」など。リポストから直後の投稿までの間
	afterSeconds: (n: number) => `${n}秒後`,
	afterMinutes: (n: number) => `${n}分後`,
	afterHours: (n: number) => `${n}時間後`,
	afterDays: (n: number) => `${n}日後`,
	afterSearching: '直後の投稿を取得しています…',
	afterNotFound: 'リポスト後の投稿は見つかりませんでした',
	afterNoAnswer: 'リレーから応答がありませんでした'
};
