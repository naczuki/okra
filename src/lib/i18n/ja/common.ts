// いろいろな画面で使う言葉
import { k } from '../detail.svelte';
export const common = {
	close: '閉じる',
	retry: '再試行',
	loading: '読み込み中…',
	cancel: 'キャンセル',
	save: '保存',
	saving: '保存中…',
	search: '検索',
	searching: '検索中…',
	clear: 'クリア',
	reload: '再読み込み',
	uploading: 'アップロード中…',
	send: '送信',
	sending: '送信中…',
	copy: 'コピー',
	notFound: '見つかりませんでした',
	loadMore: 'もっと読み込む',
	showMore: 'もっと見る',
	noMore: 'これ以上はありません',
	toTop: '一番上に戻る',
	tabs: 'タブ', // 下のタブの並びの読み上げ名
	toastCopyFailed: 'コピーできませんでした',
	noText: '（本文なし）',
	untitled: '(無題)', // 名前の無い記事など
	untitledRelease: '(無題のリリース)',
	unnamed: '(名前なし)', // 名前の無いリスト
	unnamedChannel: '(名前なしチャンネル)', // 本文の無い投稿の代わりに出す

	// 投稿・記事などの「その他」（点3つのアイコン）
	more: 'その他',
	copyId: 'ID をコピー', // nevent・naddr・npub など形を問わず「ID」と呼ぶ（2026-12-05 ユーザー指示）
	toastIdCopied: 'ID をコピーしました',
	// わかる人用モードでは形（nevent・naddr・npub）まで書く
	copyIdAs: (type: string) => `ID（${type}）をコピー`,
	toastIdCopiedAs: (type: string) => `ID（${type}）をコピーしました`,
	copyHexId: 'ID（Hex）をコピー', // わかる人用モードだけ。イベント ID・公開鍵の16進数64桁
	toastHexIdCopied: 'ID（Hex）をコピーしました',
	broadcast: 'ブロードキャスト', // わかる人用モードだけ。⋯ から直接送り直す（JSON のシートが開いて結果が出る）
	copyOkraLink: 'okra のリンクをコピー', // okra でそのまま開ける URL（njump などと区別できるように「okra の」を付ける）
	toastOkraLinkCopied: 'okra のリンクをコピーしました',
	copyThing: (what: string) => `${what}をコピー`, // 「Lightning アドレスをコピー」など
	toastThingCopied: (what: string) => `${what}をコピーしました`,
	eventInfo: 'JSON', // 投稿などの「その他」。JSON と受け取ったリレーの画面を開く（12-05 に「JSON・リレー」から改名）
	openNjump: 'njump で開く',

	// 取り消し・削除の確認（NIP-09）
	undo: '取り消す',
	get deleteRequestMessage() {
		return k('削除要求（NIP-09）を送信します。リレーやほかのクライアントによっては残ることがあります。');
	},

	// ミュートのメニュー
	muteSection: 'ミュート',
	muteUser: 'ユーザーをミュート',
	unmuteUser: 'ユーザーのミュートを解除',
	muteThread: 'スレッドをミュート',
	unmuteThread: 'スレッドのミュートを解除',
	/** 投稿の「⋯」のミュートの区画。タグが4個以上ならまとめて1項目にして、押すと一覧 */
	muteHashtag: (tag: string) => `#${tag} をミュート`,
	muteHashtagPick: 'ハッシュタグをミュート…',
	muteHashtagPickTitle: 'ミュートするハッシュタグ'
};
