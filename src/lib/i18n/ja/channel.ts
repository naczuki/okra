// チャンネル（NIP-28 公開チャット）
export const channel = {
	// 投稿に貼られたチャンネルの引用カード
	embedKind: 'チャンネル', // 作成（kind:40）を貼ったとき。名前の上に出る印
	embedKindUpdate: 'チャンネル情報の更新', // 情報の更新（kind:41）を貼ったとき
	embedOpenLabel: (name: string) => `チャンネル「${name}」を開く`,
	embedLoading: 'チャンネルを読み込み中…',
	embedMissing: 'チャンネルが見つかりませんでした',
	embedLoadingLabel: 'チャンネルを読み込み中。開く',
	embedMissingLabel: 'チャンネルが見つかりませんでした。開く'
};
