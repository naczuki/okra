// 投稿に貼られた（nostr: で引用された）イベントのカード：リスト・暗号化されたもの・プロフィールなど
export const embed = {
	// 種類の名前（カードの上の小さな印の字）
	kindFollows: 'フォローリスト',
	kindDm: 'ダイレクトメッセージ',
	kindGiftWrap: '非公開のメッセージ',
	kindMutes: 'ミュートリスト',
	kindPins: 'ピン留め',
	kindRelays: 'リレーリスト',
	kindBookmarks: 'ブックマーク',
	kindEmojiList: '絵文字リスト',
	kindFollowSet: 'リスト',
	kindBookmarkSet: 'ブックマークのリスト',
	kindProfile: 'プロフィール',
	kindOther: (kind: number) => `kind:${kind} のイベント`,

	// 件数
	follows: (n: number) => `${n} ユーザーをフォロー`,
	users: (n: number) => `ユーザー ${n} 人`,
	notes: (n: number) => `投稿 ${n} 件`,
	relays: (n: number) => `リレー ${n} 個`,
	emojis: (n: number) => `絵文字 ${n} 個`,
	emojiSets: (n: number) => `絵文字セット ${n} 個`,
	publicItems: (n: number) => `公開 ${n} 件`,
	noItems: '何も入っていません',
	privateMessage: '非公開のメッセージです（暗号化されています）',
	privatePart: '非公開の部分は暗号化されています',

	// 絵文字セット（kind:30030）
	kindEmojiSet: '絵文字セット',
	emojiSetBy: (n: number) => `が作成・${n} 個`,
	emojiSetMore: (n: number) => `ほか ${n} 個を見る`,
	emojiSetFold: 'たたむ',

	// ライブ配信（kind:30311）
	kindLive: 'ライブ配信',
	liveNow: '配信中',
	liveEnded: '終了',
	livePlanned: '予定',
	liveOpenNjump: 'njump で開く',
	liveOpenLabel: (title: string, status: string) => `ライブ配信「${title}」${status ? `（${status}）` : ''}。njump で開く`,

	profileOpenLabel: (name: string) => `${name} のプロフィールを開く`
};
