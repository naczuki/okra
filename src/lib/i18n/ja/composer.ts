// 投稿画面（下から出るシート・別ウィンドウ）とステータスの編集
export const composer = {
	// 枠
	label: '投稿', // 画面の読み上げ名・見出し（リプライ中などは下の見出しに替わる）
	popOut: '別ウィンドウで開く',
	windowTitle: (label?: string) => (label ? `okra - ${label}` : 'okra - 投稿'), // 別ウィンドウの名前（タスクバーに出る）
	headingChannel: (name: string) => `#${name} に投稿`,
	headingReply: (name: string) => `${name} へのリプライ`,
	headingQuotes: (n: number) => `${n}件の投稿を引用`,
	headingQuote: (name: string) => `${name} の投稿を引用`,
	headingQuoteNoName: '投稿を引用',

	// 別ウィンドウ
	windowSettings: '投稿欄の窓の設定',
	alwaysOnTop: '常に手前',
	openOnStartup: '起動時に開く',
	dock: '画面内に戻す', // 窓を閉じて、書きかけのまま okra の画面の中の投稿欄に戻す
	pinPending: '「常に手前」は、okra の画面を一度クリックすると有効になります',
	toastWindowFailed: '窓を開けませんでした（ブラウザがポップアップを止めているかもしれません）',
	toastNormalWindowFailed: 'ふつうの窓を開けませんでした',
	toastPopupBlocked: '投稿欄の窓を開けませんでした。ブラウザで okra のポップアップを許可してください',

	// 本文・CW・引用
	text: '本文',
	textPlaceholder: 'いまどうしてる？',
	preview: 'プレビュー',
	cw: 'CW（閲覧注意）',
	cwReason: 'CWの理由',
	cwReasonPlaceholder: '理由（任意）',
	quoteReorder: '引用の並べ替え（↑↓で動かす）',
	quoteReorderTip: 'ドラッグで並べ替え',
	quoteRemove: '引用を外す',
	linkPreviews: 'URL のプレビュー',

	// ブロックの書き方（画像・引用などを文の間に挟む。2026-12-03 試作）
	blockMode: 'ブロック', // 投稿欄の隅の切り替え。押してあるときは「ブロック✓」
	blockModeTip: '画像・引用などを文の間に挟める書き方（試作）。外すと今までどおり最後にまとめて付きます',
	textMore: (n: number) => `本文（続き ${n}）`,
	row: (n: number) => `画像・引用など ${n} 件の並び`,
	rowCaret: '画像・引用の並び。← → で間を動く、Enter で分けて文を書く、Backspace で前のものを外す',
	caretAt: (i: number, n: number) => (i === 0 ? '並びの先頭' : i === n ? '並びの最後' : `${i} つ目と ${i + 1} つ目の間`),
	rowUp: '並びを上へ',
	rowDown: '並びを下へ',
	rawImage: '貼った画像の URL',
	rawVideo: '貼った動画の URL',
	rawLabel: 'URL', // 貼った URL の画像の札
	rawUnwrap: '文字に戻す',
	rawUnwrapTip: '貼った URL・ID を文字に戻して編集する',
	rawRemove: '外す',
	emojiSuggest: '絵文字の候補',
	mentionSuggest: 'メンションの候補',

	// ボタン列
	attach: '画像・動画を添付',
	customEmoji: 'カスタム絵文字',
	poll: '投票',
	send: '投稿',
	uploading: 'アップロード中…',
	removeFailed: '失敗したファイルを削除してください',

	// 投票
	pollOption: (n: number) => `選択肢 ${n}`,
	pollRemoveOption: '外す',
	pollAddOption: '＋ 選択肢を追加',
	pollMultiple: '複数選択できる',
	pollDuration: '期限',
	pollOff: '投票を外す',
	pollDuration1h: '1時間',
	pollDuration6h: '6時間',
	pollDuration1d: '1日',
	pollDuration3d: '3日',
	pollDuration7d: '7日',
	pollDurationNone: 'なし',
	pollTooFew: (min: number) => `選択肢を ${min} つ以上入れてください`,
	pollTooMany: (max: number) => `選択肢は ${max} 個までです`,

	// 添付した画像・動画
	media: '添付した画像・動画',
	mediaShrinking: '縮小中', // サムネイルに出る短い言葉
	mediaUploading: 'アップロード中',
	mediaFailed: '失敗',
	mediaShrinkProgress: (percent: number) => `縮小 ${percent}%`,
	mediaTip: (name: string, size: string, uploading: boolean) => `${name}（${size}${uploading ? '・アップロード中' : ''}）`,
	mediaOpen: (name: string) => `${name} を大きく表示`,
	mediaRemove: (name: string) => `${name} を削除`,
	sizeAsIs: (size: string) => `${size}（元のまま）`,
	sizeShrunk: (from: string, to: string, percent: number) => `${from} → ${to}（${percent}% 削減）`,

	// 画像・動画の説明（ALT）
	altWrite: (name: string) => `${name} の説明を書く`,
	altEdit: (name: string) => `${name} の説明を直す（書いてあります）`,
	altWriteTip: '説明を書く',
	altTitleImage: '画像の説明',
	altTitleVideo: '動画の説明',
	altOf: (name: string) => `${name} の説明`,
	altPlaceholderImage: '例：夕日で橙色に染まった川沿いの道',
	altPlaceholderVideo: '例：川沿いを走る電車を橋の下から撮った動画',
	altHint: '目が見えにくい人の読み上げで使われます。',
	altSave: '決定',

	// 送信の結果
	toastPosted: '投稿しました',
	toastPollCreated: '投票を作りました',
	toastPostFailed: (error: string) => `投稿に失敗しました：${error}`,
	toastPollFailed: (error: string) => `投票を作れませんでした：${error}`,
	toastUploadFailed: (error: string) => `アップロードに失敗しました：${error}`,
	toastNotMedia: (name: string) => `画像か動画を選択してください（${name}）`,
	toastUploadPending: 'アップロードが終わっていないファイルがあります',

	// 投稿を組み立てるときのエラー
	errorEmpty: '本文が空です',
	errorReplyNotFound: 'リプライ先の投稿が見つかりませんでした',
	errorReplyKind: (kind: number) => `この種類（kind:${kind}）の投稿にはリプライできません`,
	errorReplyComment: 'リプライ先のコメントの形式が正しくないため、リプライできません',

	// アップロードのエラー
	errorUploadRejected: (status: number, reason?: string) => `アップロード先が受け付けられませんでした（${status}${reason ? `：${reason}` : ''}）`,
	errorUploadFailed: (message?: string) => `アップロードに失敗しました${message ? `：${message}` : ''}`,
	errorUploadProcessing: (message?: string) => `アップロードしたファイルの処理に失敗しました${message ? `：${message}` : ''}`,
	errorUploadProcessingTimeout: 'アップロードしたファイルの処理が終わりませんでした',
	errorUploadNoUrl: 'アップロード先の応答に URL がありませんでした',
	errorUploadMismatch: 'アップロードしたファイルとサーバーのファイルが一致しませんでした',
	errorUploadBadServer: 'アップロード先 URL が不正です（設定の「投稿」から変更できます）'
};
