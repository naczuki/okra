// チャンネル（NIP-28 公開チャット）
export const channel = {
	// 投稿に貼られたチャンネルの引用カード
	embedKind: 'チャンネル', // 作成（kind:40）を貼ったとき。名前の上に出る印
	embedKindCreate: 'チャンネルを作成', // 作成（kind:40）がタイムラインに流れてきたとき
	embedKindUpdate: 'チャンネル情報の更新', // 情報の更新（kind:41）を貼ったとき
	embedOpenLabel: (name: string) => `チャンネル「${name}」を開く`,
	embedLoading: 'チャンネルを読み込み中…',
	embedMissing: 'チャンネルが見つかりませんでした',
	embedLoadingLabel: 'チャンネルを読み込み中。開く',
	embedMissingLabel: 'チャンネルが見つかりませんでした。開く',

	// チャンネルの編集。入口はチャンネルの画面の「その他」（点3つ）。チャンネルを作ったユーザーにだけ出る
	edit: 'チャンネルを編集', // 「その他」の項目と、編集の画面のタイトル
	save: '保存',
	saving: '保存中…',
	picture: '画像',
	pictureUrlLabel: '画像の URL', // 画像の URL の入力欄の読み上げ名
	pickImage: '画像を選ぶ',
	uploading: 'アップロード中…',
	name: 'チャンネル名（必須）',
	about: '説明',
	nameRequired: 'チャンネル名を入れてください',
	note: '名前や説明を変えても、これまでの書き込みや、ほかのユーザーの一覧・ピン留めはそのままです。',
	notCreator: 'チャンネルを作ったユーザーだけが編集できます。',
	loginToEdit: 'ログインすると編集できます。',
	notFound: 'チャンネルが見つかりませんでした',
	toastSaved: '変更を保存しました',
	discardTitle: '変更を破棄しますか？',
	discard: '破棄する'
};
