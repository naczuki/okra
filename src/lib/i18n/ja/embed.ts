// 投稿に貼られた（nostr: で引用された）イベントのカード：リスト・暗号化されたもの・プロフィールなど
export const embed = {
	// 引用カードの名前の行のボタン（引用先の投稿に直接リアクション・リポストする）。
	// 外側の投稿のボタンと聞き分けられるよう、読み上げ名は「引用先」で始める
	quotedRepostQuote: '引用先をリポスト・引用',
	quotedRepostQuoteDone: '引用先をリポスト・引用（リポスト済み）',
	quotedMenuHead: '引用先の投稿', // リポスト・引用のメニューの見出し
	quotedSendDefault: '引用先にデフォルトのリアクションを送信',
	quotedUndo: '引用先に付けたリアクションを取り消す',
	quotedPickOther: '引用先にほかのリアクションを選択',
	toastQuotedReposted: '引用先をリポストしました',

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

	// nokakoi の曲・効果音パック（kind:30078 の sfx-song／sfx-pack）
	kindSfxSong: '曲',
	kindSfxPack: '効果音パック',
	/** わかる人用モードで種類の名前に添える補足 */
	sfxExpert: (slug: string) => `（${slug}・kind:30078）`,
	sfxSongMeta: (bpm: number, duration: string, tracks: number, loop: boolean) =>
		`BPM ${bpm} · ${duration} · ${tracks}トラック${loop ? ' · ループ' : ''}`,
	sfxPackMeta: (n: number) => `${n}音`,
	sfxPlay: '再生',
	sfxStop: '停止',
	sfxPlayLabel: (title: string) => `${title}を再生`,
	sfxStopLabel: (title: string) => `${title}を停止`,
	sfxAuditionGroup: (title: string) => `${title}の試聴`,
	sfxAuditionLabel: (name: string) => `${name}を試聴`,
	sfxUnplayableLabel: (title: string) => `${title}は再生できません`,
	sfxWithdrawn: '取り下げられています',
	// フォーク（JP-04：ほかの人の曲にトラックを重ねた曲）
	sfxForkMeta: ' · フォーク',
	/** 原曲の行：「〈原曲を作った人〉『原曲の題』から」（12-18 ユーザー決定） */
	sfxForkFrom: (title: string) => `『${title}』から`,
	sfxForkLoadingLabel: (title: string) => `${title}は原曲を読み込み中`,
	sfxForkBroken: '原曲を読み込めないため、追加トラックだけを鳴らしています',
	sfxForkBrokenSilent: '原曲を読み込めないため、再生できません',
	sfxRangeLegend: '鳴らす範囲',
	sfxRangeAll: 'セッション',
	sfxRangeRoot: '原曲',
	sfxRangeAdded: '追加トラック',
	// 歌詞（JP-08）
	sfxLyricsMeta: ' · 歌詞つき',
	sfxLyricsBy: '歌詞',
	sfxInvalid: '読み込めません',
	/** パックの標準の音の名前（仕様の「標準の音名」）。これ以外の名前はそのまま出す */
	sfxSoundNames: {
		tab: 'タブ切替',
		select: '選択',
		press: '押す',
		publish: '投稿',
		react: 'リアクション',
		zap: 'Zap',
		notify: '通知',
		error: 'エラー'
	} as Record<string, string>,

	// カレンダーの予定（NIP-52 kind:31922・31923）。日めくりの札のカード
	kindCalendar: '予定',
	kindCalendarAllDay: '予定（終日）',
	/** わかる人用モードで種類の名前に添える補足 */
	calExpert: (kind: number) => `（kind:${kind}）`,
	calWeekdays: ['日', '月', '火', '水', '木', '金', '土'],
	calDay: (year: number | undefined, month: number, day: number, weekday: string) =>
		`${year ? `${year}年` : ''}${month}月${day}日（${weekday}）`,
	calRange: (from: string, to: string) => `${from}〜${to}`,
	calAllDay: '終日',
	calTileMonth: (month: number) => `${month}月`,
	calTileTo: (month: number, day: number) => `〜${month}/${day}`,
	calLocal: (zone: string, text: string) => `現地（${zone}）${text}`,
	calPast: '終了',
	calOngoing: '開催中',
	calOpenLabel: (title: string, status: string, when: string, location: string, by: string) =>
		`予定「${title}」${status ? `（${status}）` : ''}、${when}${location ? `、場所 ${location}` : ''}、${by}。njump で開く`,

	profileOpenLabel: (name: string) => `${name} のプロフィールを開く`
};
