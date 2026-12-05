// 上のバー・横のメニュー・タブ・ログイン前の画面
import { k } from '../detail.svelte';
export const nav = {
	// タブの名前
	tabHome: 'ホーム',
	tabNotifications: '通知',
	tabChannelFallback: 'チャンネル', // ピン留めしたチャンネルの名前が分からないとき
	tabChannels: 'チャンネル',
	tabGlobal: 'グローバル',
	tabList: 'リスト',
	// ピン留めしたリストのタブ。頭にリストの印を出し、読み上げではこの言葉を名前の前に付ける
	tabListPrefix: 'リスト ',
	// 検索を保存したタブ。頭に虫めがねの印を出し、読み上げではこの言葉を名前の前に付ける
	tabSearchPrefix: '検索 ',

	// 上のバー・横のメニュー
	toHome: 'ホームへ',
	search: '検索',
	closeSearch: '検索を閉じる',
	settings: '設定',
	closeSettings: '設定を閉じる',
	myProfile: '自分のプロフィール',
	login: 'ログイン',
	post: '投稿',
	postTo: (name: string) => `${name} に投稿`, // チャンネルのタブを開いているとき
	sideTabs: 'タブ（ホイール・上下キーで切り替え）',
	moveMenuRight: 'メニューを右へ動かす',
	moveMenuLeft: 'メニューを左へ動かす',
	// 通信量を抑えるモードの切り替え
	saverOn: 'モバイル用',
	saverOff: 'FULL',
	saverOnTip: (emoji: boolean, status: boolean) =>
		`モバイル用：画像・動画・アイコン・リンクプレビュー${emoji ? '・カスタム絵文字' : ''}${status ? '・ステータス' : ''}を停止しています（クリックで FULL に切替）`,
	saverOffTip: 'FULL：すべて表示しています（クリックでモバイル用に切替）',

	// ログイン前の画面
	lead: '機能寄せあつめ系Nostrクライアント',
	warning: '管理者が時たま破壊的変更を加えます。覚悟してご利用ください。',

	// 共有（ほかのアプリから送られたファイル）
	toastShareLost: '共有されたファイルを受け取れません',
	toastShareNotFound: '共有されたファイルが見つかりません',
	toastShareFailed: '共有されたファイルを読み込めません',

	// ホーム・通知
	noFollowList: 'フォローリスト（kind:3）が見つかりませんでした',
	notificationFilters: '通知の種類',
	noNotifications: 'まだ通知がありません',
	// 通知の種類
	kindReaction: 'リアクション',
	kindReply: 'リプライ',
	kindMention: 'メンション',
	kindRepost: 'リポスト',
	kindQuote: '引用',
	kindBadge: 'バッジ',
	kindVote: '投票',
	filterAll: 'すべて',
	filterReply: 'リプライ・メンション',

	// グローバル
	globalRelays: 'グローバルで見るリレー',
	globalAll: 'すべてのリレー',
	globalLabel: (relays: string) => `リレー：${relays}`,
	globalRemove: (relay: string) => `${relay} を候補から除外`,
	globalRemoveTip: '候補から除外',
	globalOtherPlaceholder: 'ほかのリレー（例：wss://yabu.me）',
	globalOtherLabel: 'ほかのリレーの URL',
	globalAdd: '追加',
	toastRelayUrl: 'リレーの URL（wss://…）を入力してください',

	// チャンネル
	pinnedChannelHint: '設定またはチャンネル一覧タブから解除・削除できます',
	channelNotFound: (id: string) => `見つかりませんでした（${id}…）`,
	channelSearchPlaceholder: '名前・nevent・ID で検索',
	channelSearch: 'チャンネルを検索',
	searchResults: '検索結果',
	searchResultsCount: (n: number) => `検索結果（${n}件）`,
	closeSearchResults: '検索結果を閉じる',
	channelList: 'チャンネル一覧',
	channelListCount: (n: number) => `チャンネル一覧（${n}）`,
	get channelListEmpty() {
		return k('参加中のチャンネル（kind:10005）はありません。検索から追加できます。');
	},
	channelJoin: '一覧に追加',
	channelLeave: '一覧から削除',
	get channelJoinTip() {
		return k('公開チャットリスト（kind:10005）に追加');
	},
	get channelLeaveTip() {
		return k('公開チャットリスト（kind:10005）から削除');
	},
	channelPin: 'ピン留め',
	channelPinned: 'ピン留め中',
	channelPinTip: 'ピン留めしてタブに表示',
	channelUnpinTip: 'ピン留めを解除',
	channelEvent: 'チャンネル（kind:40）',
	confirmLeaveTitle: 'チャンネル一覧から削除しますか？',
	get confirmLeaveMessage() {
		return k('公開チャットリスト（kind:10005）から削除します。ピン留めはそのままです。');
	},
	confirmLeaveOk: '削除する',
	toastPinned: 'ピン留めしました',
	toastUnpinned: 'ピン留めを解除しました',
	toastJoined: '一覧に追加しました',
	toastLeft: '一覧から削除しました'
};
