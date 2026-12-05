// zap（Lightning で sats を送る）の画面・ボタン・引用カード
import { k } from '../detail.svelte';
export const zap = {
	// ⚡ ボタン（アイコンだけなので、読み上げ名とツールチップ）
	buttonNoteLabel: 'この投稿に zap',
	buttonAccountLabel: 'このアカウントに zap',

	// 送る画面：何に送るか（「… へ」）
	targetArticle: (title: string) => `記事「${title}」`,
	targetNote: (excerpt: string) => `「${excerpt}」`,
	targetNoteEmpty: 'この投稿',
	targetTo: (target: string) => `${target} へ`,

	// 送る画面：準備
	asking: '送信先のウォレットに問い合わせています…',
	get splitUnsupported() {
		return k('この投稿は、zap の受け取り手が複数指定されています（分割 zap、NIP-57）。分割 zap には対応していません。');
	},
	get notZapWallet() {
		return k('送信先のウォレットは zap（NIP-57）に対応していないため、通常の送金になります。Nostr 上には記録が残りません。');
	},

	// 送る画面：金額とコメント
	amountLabel: '金額',
	customAmount: 'ほかの金額（sats）',
	customAmountPlaceholder: '例：210',
	comment: 'コメント（任意）',
	commentPlaceholder: 'ひとこと',
	errorAmountInteger: '金額（sats）を整数で入力してください',
	errorAmountRange: (min: string, max: string) => `送信先のウォレットが受け付けるのは ${min}〜${max} sats です`,
	send: 'zap',
	creatingCode: 'LNコード作成中…',

	// 送る画面：LNコード
	codeTitle: (sats: string) => `LNコード（${sats} sats）`,
	codeQrLabel: (sats: string) => `LNコード（${sats} sats）の QR コード`,
	openWallet: 'ウォレットアプリで開く',
	copyCode: 'LNコードをコピー',
	toastCodeCopied: 'LNコードをコピーしました',
	payWebLN: 'WebLN（拡張機能）で送金',
	paying: '送金中…',
	paid: '送金しました',
	get waitingReceipt() {
		return k('送金しました。zap の受取確認（kind:9735）を待っています…');
	},
	get autoClose() {
		return k('受取確認（kind:9735）後、自動で閉じられます。');
	},
	get noReceipt() {
		return k('この送信先からは受取確認（kind:9735）が届かないため、送金後ポップアップを閉じてください。');
	},

	// 送り終わり
	sent: (sats: string) => `${sats} sats の zap を送りました`,
	toastPaid: '送金しました',

	// 引用カード（受取確認・zap リクエスト）
	cardMuted: 'ミュートしているユーザーの zap です',
	cardRequestRead: 'が zap リクエスト', // 読み上げ用。「（送った人）が zap リクエスト」
	cardZapRead: (sats?: string) => (sats ? `が ${sats} sats zap` : 'が zap'), // 読み上げ用。「（送った人）が 210 sats zap」
	cardRequest: 'リクエスト',
	cardMismatch: '不一致',
	cardMismatchTip: '署名か金額が一致しません',
	cardUnknown: '照会不能', // ▽一覧で、問い合わせできなかった zap の印
	cardUnknownTip: '受け取り手のウォレットサーバーに問い合わせできませんでした'
};
