// 記事（長文記事 NIP-23 kind:30023）を書く画面と、プロフィールの記事タブの「記事を書く」・下書き
export const articleEdit = {
	titleNew: '記事を書く',
	titleEdit: '記事を書き直す',
	write: '記事を書く', // 自分の記事タブの一番上のボタン
	matome: 'まとめを作る', // まとめたーの「まとめを作る」へのリンク
	matomeTip: 'まとめたーで開きます（新しいタブ）',
	rewrite: '書き直す', // 自分の記事の「その他」
	loginToWrite: '記事を書くにはログインしてください',

	// 入力欄
	title: 'タイトル',
	body: '本文',
	bodyPlaceholder: 'Markdown で書けます（## 見出し、**太字** など）',
	modeTabs: '書く画面の表示', // 読み上げ用
	modeWrite: '書く',
	modeView: 'プレビュー',
	previewHeading: 'プレビュー', // 左右に並べたときのプレビューの欄（読み上げ用）
	previewEmpty: 'まだ何も書いていません',
	format: '書式', // 道具の行（読み上げ用）
	fmtHeading: '見出し',
	fmtHeadingTip: '押すたびに 大見出し（##）→ 小見出し（###）→ 見出しなし',
	fmtBold: '太字',
	fmtQuote: '引用',
	fmtLink: 'リンク',
	fmtImage: '画像',
	fmtImageTip: '画像を選んで本文に貼る',
	uploading: 'アップロード中…',
	details: '詳細（任意）',
	summary: '要約（一覧のカードに出ます）',
	summaryPlaceholder: '空欄なら本文の冒頭',
	image: '見出し画像',
	imageUrlLabel: '見出し画像の URL',
	pickImage: '画像を選ぶ',
	topics: 'タグ（スペースで区切る）',
	topicsPlaceholder: '例：nostr 日記',
	d: '記事の名前（URL に使います。最初に公開したあとは変えられません）',
	dInvalid: '記事の名前を入れてください（前後の空白・改行は使えません）',
	dTaken: 'この名前の記事がもうあります。別の名前にしてください',
	chars: (n: number) => `${n.toLocaleString()} 文字`,

	// 下書き
	saveDraft: '下書きに保存',
	savedAt: (time: string) => `下書き保存 ${time}`,
	toastDraftSaved: '下書きを残しました（この端末だけ）',
	drafts: '下書き',
	draftsNote: '下書きはこの端末にだけ残ります',
	draftRewriting: '書き直し中',
	draftOpen: (title: string) => `下書き「${title}」を開く`,
	draftRemove: '外す',
	draftRemoveLabel: (title: string) => `下書き「${title}」を外す`,
	confirmRemoveDraftTitle: 'この下書きを外しますか？',
	confirmRemoveDraftMessage: 'この端末から消えます。元に戻せません',

	// 公開
	publish: '公開する…',
	publishing: '公開中…',
	confirmPublishTitle: '記事を公開しますか？',
	confirmRepublishTitle: '書き直した記事を公開しますか？',
	confirmPublishMessage: 'リレーに送ると、誰でも読めるようになります。あとから書き直したり削除したりはできます',
	confirmPublishOk: '公開する',
	toastPublished: '記事を公開しました',
	titleRequired: 'タイトルを入れてください',
	bodyRequired: '本文を書いてください',
	notFound: '書き直す記事が見つかりませんでした',
	loading: '記事を読み込み中…'
};
