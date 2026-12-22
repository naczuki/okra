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
	headingQuoteReaction: (name: string) => `${name} のリアクションを引用`,
	headingQuoteRepost: (name: string) => `${name} のリポストを引用`,
	headingQuoteNoName: '投稿を引用',

	// 別ウィンドウ
	windowSettings: '投稿欄のポップアップの設定',
	alwaysOnTop: '常に手前',
	openOnStartup: '起動時に開く',
	dock: '画面内に戻す', // 窓を閉じて、書きかけのまま okra の画面の中の投稿欄に戻す
	pinPending: '「常に手前」は、okra の画面を一度クリックすると有効になります',
	toastWindowFailed: '窓を開けませんでした（ブラウザがポップアップを止めているかもしれません）',
	toastNormalWindowFailed: 'ふつうのポップアップを開けませんでした',
	toastPopupBlocked: '投稿欄のポップアップを開けませんでした。ブラウザで okra のポップアップを許可してください',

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
	emojiSuggest: '絵文字の候補',
	mentionSuggest: 'メンションの候補',
	hashtagSuggest: 'ハッシュタグの候補',
	hashtagCount: (n: number) => `${n}件`, // 候補の横：TL で直近1時間に見かけた投稿の数
	hashtagCountLong: (n: number) => `直近1時間に TL で${n}件`, // 候補のツールチップ

	// ハッシュタグの固定（テレビ実況用）。本文の下にタグを並べ、押すとピン（固定）。固定したタグは投稿のたびに本文の最後に付く（返信には付けない）
	pinRow: 'ハッシュタグの固定', // 本文の下のタグの並びの読み上げ名（各ボタンは押されている＝固定中）
	pinTip: '固定する（投稿するたびに付きます）',
	unpinTip: '固定を外す',
	toastPinned: (tag: string) => `#${tag} を固定しました`,
	toastUnpinned: (tag: string) => `#${tag} の固定を外しました`,
	toastPinAlready: 'もう固定しています',
	toastPinFull: (max: number) => `固定は${max}個までです`,

	// ボタン列
	attach: '画像・動画を添付',
	// 音声はたまにしか付けないので、ボタン列の ⋯（その他）の中から
	more: 'その他',
	attachAudio: '音声を添付',
	customEmoji: 'カスタム絵文字',
	poll: '投票',
	send: '投稿',
	// わかる人用モード：投稿ボタンの左の {…} で、送信するイベントを確認する
	eventPreview: '送信するイベントを確認', // ボタンの読み上げ名・ツールチップ
	eventPreviewTitle: (kind: number) => `送信するイベント（kind:${kind}）`,
	eventPreviewNote: 'この内容で送信されます。id・pubkey・sig は署名時に付きます。created_at は投稿時刻になります。画像はアップロード後の URL と imeta で入ります。',
	uploading: 'アップロード中…',
	removeFailed: '失敗したファイルを削除してください',

	// 投票
	pollOption: (n: number) => `選択肢 ${n}`,
	pollRemoveOption: '外す',
	// 「外す」が選択肢の数だけ並ぶので、読み上げではどれを外すかも言う
	pollRemoveOptionLabel: (n: number) => `選択肢 ${n} を外す`,
	pollAddOption: '＋ 選択肢を追加',
	pollMultiple: '複数選択できる',
	pollDuration: '期限',
	pollOff: '投票を外す',
	pollDuration1h: '1時間',
	pollDuration6h: '6時間',
	pollDuration12h: '12時間',
	pollDuration1d: '1日',
	pollDuration3d: '3日',
	pollDuration7d: '7日',
	pollDurationNone: 'なし',
	pollTooFew: (min: number) => `選択肢を ${min} つ以上入れてください`,
	pollTooMany: (max: number) => `選択肢は ${max} 個までです`,

	// 添付した画像・動画・音声
	media: '添付した画像・動画・音声',
	mediaShrinking: '縮小中', // サムネイルに出る短い言葉
	mediaConverting: 'mp3 に変換中', // 音声を mp3 に直しているとき
	mediaConvertProgress: (percent: number) => `mp3 ${percent}%`,
	// mp3 でない音声を添付する前の確認（どの端末でも再生でき、mp3 しか受け付けないアップロード先にも送れるように）
	convertMp3Title: 'mp3 に変換してアップロードします',
	convertMp3Message: (n: number) =>
		`${n > 1 ? `${n}件の音声` : 'この音声'}は、どの端末でも再生できるように mp3 に変換してからアップロードします。音質はほんの少し下がります。`,
	convertMp3Ok: '変換してアップロード',
	mediaPlay: (name: string) => `${name} を試し聞き`, // 添付した音声のサムネイルを押すと鳴らす
	mediaPause: (name: string) => `${name} の試し聞きを止める`,
	mediaUploading: 'アップロード中',
	mediaFailed: '失敗',
	mediaShrinkProgress: (percent: number) => `縮小 ${percent}%`,
	mediaTip: (name: string, size: string, uploading: boolean) => `${name}（${size}${uploading ? '・アップロード中' : ''}）`,
	mediaOpen: (name: string) => `${name} を大きく表示`,
	mediaRemove: (name: string) => `${name} を削除`,
	mediaReorderTip: 'ドラッグ（スマホは長押ししてから動かす）か Alt+←→ で並べ替え',
	mediaMoved: (n: number, total: number) => `${n}番目に移しました（全${total}件）`,
	sizeAsIs: (size: string) => `${size}（元のまま）`,
	sizeShrunk: (from: string, to: string, percent: number) => `${from} → ${to}（${percent}% 削減）`,

	// 画像・動画の説明（ALT）
	altWrite: (name: string) => `${name} の説明を書く`,
	altEdit: (name: string) => `${name} の説明を編集`,
	altWriteTip: '説明を書く',
	altTitleImage: '画像の説明',
	altTitleVideo: '動画の説明',
	altTitleAudio: '音声の説明',
	altOf: (name: string) => `${name} の説明`,
	altPlaceholderImage: '例：夕日で橙色に染まった川沿いの道',
	altPlaceholderVideo: '例：川沿いを走る電車を橋の下から撮った動画',
	altPlaceholderAudio: '例：朝の公園で録った鳥の声',
	altHint: '目が見えにくい人の読み上げで使われます。',
	altSave: '決定',

	// 並べ替え（画像・引用を本文の行のあいだに配置する）
	arrange: '並べ替え',
	arrangeTip: '画像・引用を本文のあいだに配置する',
	arrangeDone: '完了',
	arrangeHint: '画像・引用をドラッグして、好きな場所に配置できます。',
	arrangeList: '本文と画像・引用の並び順',
	arrangeReset: 'リセット',
	arrangeResetDone: '配置をリセットしました',
	arrangeGrip: (name: string) => `${name} をドラッグして移動（Alt+↑↓）`,
	arrangeUp: (name: string) => `${name} を1つ上へ移動`,
	arrangeDown: (name: string) => `${name} を1つ下へ移動`,
	arrangeRemove: (name: string) => `${name} の配置を解除`,
	arrangeMoved: (name: string, where: string) => `${name} を${where}に移動しました`,
	arrangeTop: '先頭',
	arrangeAfter: (line: string) => `「${line}」の次`,
	arrangeQuoteName: (name: string) => `${name} の引用`,
	arrangeQuoteNoName: '引用',
	arrangeMark: (names: string, where: string) => `${names}（${where}）`,
	arrangeMarkMenu: '本文のあいだに配置したもの',
	arrangeMove: '並べ替え画面で移動',
	arrangeRemoved: (name: string) => `${name} の配置を解除しました`,
	// 添付の呼び方（ファイル名はアップロード先のハッシュなどで長いので、番号で呼ぶ）
	mediaNumbered: (kind: 'image' | 'video' | 'audio', n: number) => `${{ image: '画像', video: '動画', audio: '音声' }[kind]}${n}`,

	// 送信の結果
	toastPosted: '投稿しました',
	toastPollCreated: '投票を作りました',
	toastPostFailed: (error: string) => `投稿に失敗しました：${error}`,
	toastPollFailed: (error: string) => `投票を作れませんでした：${error}`,
	toastUploadFailed: (error: string) => `アップロードに失敗しました：${error}`,
	toastNotMedia: (name: string) => `画像・動画・音声を選択してください（${name}）`,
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
