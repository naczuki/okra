// 投稿（ノート）のカード：ボタン列・「その他」のメニュー・リポストやリアクションの行・引用
export const note = {
	// ボタン列
	reply: 'リプライ',
	repostQuote: 'リポスト・引用', // リポストのボタン（読み上げ名とメニューの名前）
	repostQuoteDone: 'リポスト済み・引用',
	repost: 'リポスト',
	undoRepost: 'リポストを取り消す', // リポスト済みのとき、リポストのメニューの区切った下に出す（赤字。リアクションの「リアクションを取り消す」とそろえる）
	confirmUndoRepostTitle: 'リポストを取り消しますか？',
	toastRepostUndone: 'リポストを取り消しました',
	quote: '引用',
	toastReposted: 'リポストしました',
	toastReactionReposted: 'リアクションをリポストしました',
	toastRepostReposted: 'リポストをリポストしました',

	// 削除・取り消し。what は「投稿」「リポスト」「リアクション」
	whatNote: '投稿',
	whatRepost: 'リポスト',
	whatReaction: 'リアクション',
	confirmUndoTitle: (what: string) => `この${what}を取り消しますか？`,
	confirmDeleteTitle: (what: string) => `この${what}を削除しますか？`,
	confirmDeleteOk: '削除する',
	toastUndone: (what: string) => `${what}を取り消しました`,
	toastDeleted: (what: string) => `${what}を削除しました`,
	delete: '削除',

	// 「その他」のメニュー
	around: '前後のタイムラインを表示',
	pin: 'プロフィールにピン留め',
	unpin: 'プロフィールのピン留めを解除',
	toastPinned: 'プロフィールにピン留めしました',
	toastUnpinned: 'ピン留めを解除しました',

	// リポスト・リアクションの行（「がリポスト」などは読み上げ用。画面には出ない）
	repostedRead: 'がリポスト',
	reactedRead: 'がリアクション',
	// リアクション・リポストそのものの 🔁（読み上げ名とメニューの名前）と、メニューの見出し
	repostQuoteThisReaction: 'このリアクションをリポスト・引用',
	repostQuoteThisRepost: 'このリポストをリポスト・引用',
	repostedLabel: (label: string) => `${label}（リポスト済み）`,
	thisReactionHead: 'このリアクション',
	thisRepostHead: 'このリポスト',
	// リアクション・リポストの行の「その他」：そのリアクション・リポストへのリアクション・リポスト・引用・zap の一覧を開く
	activityList: 'リアクション・リポスト一覧',
	activityListClose: 'リアクション・リポスト一覧を閉じる',

	// 引用の中のリアクション：「（名前）が 🎉 でリアクション」

	// チャンネル・返信先
	channelFallback: 'チャンネル', // チャンネル名が分からないとき
	replyTo: 'へのリプライ', // 「@名前 へのリプライ」
	replyToNote: '投稿へのリプライ',

	// 時刻のボタンの読み上げ名（画面の時刻のあとに、押すと何が開くかを足す）
	timeOpenThreadLabel: (time: string) => `${time}、スレッドを開く`,
	timeOpenArticleLabel: (time: string) => `${time}、記事を開く`,

	// 引用カードの代わりに出す文
	pollHint: (n: number) => `投票（選択肢 ${n} 個）`,
	deleted: '削除された投稿です',
	muted: 'ミュートしているユーザーの投稿です',
	notFound: '投稿が見つかりませんでした',
	loading: '投稿を読み込み中…',

	// 記事・リリース
	whatArticle: '記事',
	whatRelease: 'リリース',
	article: '記事', // 記事のカードの札
	// 記事のカード（TL・引用・リポスト）の時刻。書き直した記事は書き直した時刻に「更新」を添える
	articleUpdatedTime: (time: string) => `更新 ${time}`,
	// 書き直した記事の時刻にマウスを置くと出る詳しい日時
	articleTimeTitle: (published: string, updated: string) => `公開 ${published}、更新 ${updated}`,
	release: 'アプリのリリース',
	toastArticleCopied: 'ID をコピーしました',

	// コメント（NIP-22）の宛先
	commentToArticle: (title?: string) => `記事${title ? `「${title}」` : ''}へのコメント`,
	commentToNoteFallback: '投稿', // 「（名前） へのコメント」の名前が無いとき
	commentTo: 'へのコメント',
	commentToExternal: (target: string) => `${target} へのコメント`,
	commentArticleSection: (title?: string) => `記事${title ? `「${title}」` : ''}のコメント欄`,
	comment: 'コメント',

	// 本文の中
	cwShow: '表示する',
	cwHide: '隠す',
	readMore: '続きを見る',
	readLess: '閉じる', // 「続きを見る」で開いた本文を畳む
	loadImage: '画像を読み込む',
	loadVideo: '動画を読み込む',
	// 音声（mp3・m4a など）の再生欄の読み上げ名。説明（imeta の alt）が無いときはこれ
	mediaAudio: (host: string) => (host ? `音声（${host}）` : '音声'),
	mediaAudioAlt: (alt: string) => `音声：${alt}`,
	// 投稿の画像を読み込めなかった（止まったまま終わらなかった）とき。押すとその場で読み直す
	imageFailed: '画像を読み込めませんでした',
	imageRetryLabel: (host: string) => `画像を読み込めませんでした。押すと読み込み直します（${host}）`,
	imageOpen: '新しいタブで開く', // 読み込めなかった画像を新しいタブで開く（札の右下に小さく）
	imageOpenLabel: '画像を新しいタブで開く',
	// 動く画像（GIF など）の右下の札。▶・⏸ のアイコンのあとに出す文字と、押したときの読み上げ名
	animationBadge: 'GIF',
	animationPlay: 'アニメーションを再生',
	animationStop: 'アニメーションを停止',
	// 説明（imeta の alt）が付いた画像の左下の印。押せない飾りで読み上げない（説明は画像の読み上げ名で読まれる）
	altBadge: 'ALT',
	loadPost: 'ポストを読み込む', // X のポスト
	tweetTip: 'X のポスト',
	youtubeTip: 'YouTube の動画',
	youtubePlay: 'YouTube の動画を再生',
	youtubePlayTitled: (title: string) => `YouTube の動画を再生：${title}`,
	youtubeSite: 'YouTube', // カード下の帯の「YouTube · チャンネル名」
	// Spotify・SoundCloud・Apple Music のリンク。ジャケットの ▶ を押すと公式プレーヤーに切り替わる
	musicService: { spotify: 'Spotify', soundcloud: 'SoundCloud', apple: 'Apple Music' },
	musicPlay: (service: string, title?: string) => (title ? `${service} で再生：${title}` : `${service} で再生`),
	musicPlayerTip: (service: string) => `${service} のプレーヤー`, // iframe の title
	loadPlayer: 'プレーヤーを読み込む', // 通信量を抑えるモード
	hiddenShow: 'セクシー餃子の中身を表示',
	hiddenClose: 'セクシー餃子を閉じる',
	naddrFallback: (kind: number) => `kind:${kind} のイベント`,
	naddrOpen: '（njump で開く）',
	emojiName: (words: string) => `絵文字 ${words}`, // カスタム絵文字の読み上げ名（「絵文字 kusa wa」）
	mediaImage: '画像', // 画像・動画の読み上げ名
	mediaVideo: '動画',
	mediaPos: (word: string, n: number, total: number, video: boolean) => `${word} ${n}${video ? '本' : '枚'}目（全${total}${video ? '本' : '枚'}）`,
	mediaAltPos: (alt: string, word: string, n: number, total: number, video: boolean) =>
		`${alt}（${word} ${n}${video ? '本' : '枚'}目、全${total}${video ? '本' : '枚'}）`,
	mdNote: '投稿', // 記事の中の nostr: リンクの名前
	mdArticle: '記事',
	mdLink: 'リンク',

	// 本文の「NIP-01」「kind:1」を GitHub の仕様書へのリンクにしたもの（読み上げ名・ツールチップ）
	specNip: (nip: string) => `NIP-${nip} を GitHub で開く`,
	/** nips の本体にまだ無い番号（提案中など）。行き先は PR の一覧 */
	specNipDraft: (nip: string) => `NIP-${nip} の提案（PR）を GitHub で探す`,
	specKind: (nip: string, kind: number) => `kind:${kind} の NIP-${nip} を GitHub で開く`,
	/** NIP の無い kind。name は kind の一覧の名前（英語のまま） */
	specKindList: (kind: number, name: string) => `kind:${kind}（${name}）を kind の一覧で開く`,
	/** NIP にも kind の一覧にも無い kind。行き先は一覧の先頭 */
	specKindUnlisted: (kind: number) => `kind:${kind}、一覧に無い番号。kind の一覧を開く`,
	emojiOpen: (name: string) => `${name} を見る`, // カスタム絵文字の読み上げ名

	// ブリッジ（ほかの SNS から届いた投稿）
	bridgeFrom: (name: string) => `${name}から届いた投稿`,
	bridgeOpen: (name: string) => `${name}の元の投稿を開く`,
	bridgeOpenLabel: (name: string) => `${name}から届いた投稿。元の投稿を開く`,

	// アイコン・ステータス
	profileOf: (name: string) => `${name} のプロフィール`,
	birthday: '今日が誕生日',
	statusMusic: '聴いている曲',
	status: 'ステータス',
	statusUntil: (time: string) => `${time} まで`,

	// バッジの授与
	badgeReceived: '受取り済み',
	badgeReceive: '受け取る',
	toastBadgeShown: 'プロフィールにバッジを表示しました',

	// タイムライン
	feedEmpty: '投稿がありません',
	feedRangeEmpty: 'この範囲には投稿がありません',
	// 描画で例外が起きた1件の代わりに出す（ItemBoundary.svelte）
	renderFailed: 'この投稿は表示できませんでした',
	channelNotFound: 'チャンネル（kind:40）が見つかりませんでした。',
	channelEmpty: 'まだ書き込みがありません',

	// 画像を大きく見る画面
	viewerImage: '画像',
	viewerMedia: '画像・動画',
	viewerPrevImage: '前の画像',
	viewerNextImage: '次の画像',
	viewerPrev: '前へ',
	viewerNext: '次へ',
	viewerOpenImage: '元の画像を新しいタブで開く',
	viewerOpenVideo: '元の動画を新しいタブで開く',
	viewerMoveBack: '前へ移す',
	viewerMoveForward: '後ろへ移す',
	viewerMoved: (n: number, total: number) => `${n}番目に移しました（全${total}件）`,

	// JSON（と受け取ったリレー）の画面
	eventInfoTitle: (kind?: number) => (kind === undefined ? 'イベント' : `イベント（kind:${kind}）`),
	eventInfoRelays: (n: number) => `受け取ったリレー（${n}）`,
	eventInfoNoRecord: '記録がありません。',
	eventInfoOpenRelay: 'このリレーのタイムラインを表示',
	// ブロードキャスト（署名はそのままで、自分の書き込みリレーへ送り直す）
	broadcast: 'ブロードキャスト',
	broadcastProtected: '保護されたイベントです',
	broadcastNoRelays: '送り先の書き込みリレーがありません',
	broadcastSending: '送っています',
	broadcastOk: '成功',
	broadcastFailed: '失敗',
	broadcastNoReply: '返事なし',
	broadcastSummary: (total: number, ok: number) => `${total}個のうち${ok}個のリレーで成功しました`,
	broadcastResultsLabel: 'ブロードキャストの結果',
	broadcastJustSent: 'いま送った',
	// JSON のシートの下：このイベントが引用しているもの（q タグ・本文の nostr:）を1つずつブロードキャストする
	quotedEventsHead: (n: number) => `引用しているイベント（${n}）`,
	quotedOpenJson: 'この引用先の JSON を開く',
	quotedBroadcastLabel: (label: string) => `「${label}」をブロードキャスト`,
	quotedBroadcastDone: (total: number, ok: number) => `${total}個のうち${ok}個で成功`,
	quotedEventUnknown: 'イベント', // まだ読み込めていない nevent・note の引用先（種類が分からない）
	quotedArticle: '記事',
	quotedNamed: (kind: string, title: string) => `${kind}「${title}」`,
	toastJsonCopied: 'JSON をコピーしました'
};
