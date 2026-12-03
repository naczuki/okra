// 検索の画面
export const search = {
	title: '検索',
	titleWithQuery: (query: string) => `検索：${query}`,
	placeholder: 'キーワード・@ユーザー・npub など',
	userSuggest: 'ユーザーの候補',

	// 範囲
	scope: '検索する範囲',
	scopeFollows: 'フォロー内',
	scopeList: 'リスト',
	scopeAll: '全体',
	listLabel: '検索するリスト',

	// 絞り込み
	filters: '絞り込み',
	summaryNoKind: '種類なし',
	summaryRange: (from: string, to: string) => `${from}〜${to}`,
	summarySince: (date: string) => `${date}から`,
	summaryUntil: (date: string) => `${date}まで`,
	summaryNoDate: '期間指定なし',
	summaryList: (name: string) => `リスト ${name}／`,
	removeFrom: (name: string) => `${name} を外す`,
	remove: '外す',
	fromPlaceholder: '名前・npub で探す',
	fromLabel: 'from（名前・npub で探す）',
	fromHint: '選ぶと、そのユーザーの投稿だけを探します（プロフィール画面の検索と同じ）。キーワードが無ければ、そのユーザーの投稿を新しい順に出します。',
	kinds: '種類（kind）',
	kindNote: '投稿',
	kindChannel: 'チャンネルの書き込み',
	kindComment: 'コメント',
	kindArticle: '長文記事',
	kindProfile: 'プロフィール',
	otherKinds: 'ほかの kind',
	otherKindsPlaceholder: '例：40 41',
	otherKindsHint: '空白かカンマで区切って複数入力できます。',
	dates: '期間',
	since: 'この日から',
	until: 'この日まで',
	sinceAfter: 'から',
	untilAfter: 'まで',
	clearDates: '期間をクリア',
	datesHint: '期間は、この端末の時刻で開始日の0時から終了日の23時59分までです。片方のみの指定も可能です。',
	restarting: '前の検索を中止して、検索し直しています',
	relays: (relays: string) => `検索リレー：${relays}`,
	userRelays: 'キーワードが無いので、ユーザーのリレーから新しい順に読み込みます',
	showingUserPosts: (names: string) => `${names} の投稿を表示しています`,

	// エラー
	errorNeedKind: '種類を1つ以上選択してください',
	errorListLoading: 'リストを読み込んでいます。少し待ってからもう一度検索してください',
	errorListEmpty: 'このリストにはユーザーがいません',
	errorDateOrder: '期間の始まりが終わりより後になっています'
};
