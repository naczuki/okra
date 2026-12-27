// 検索の画面
export const search = {
	title: '検索',
	titleWithQuery: (query: string) => `検索：${query}`,
	placeholder: '検索ワード・@ユーザー・npub など',
	userSuggest: 'ユーザーの候補',
	orHint: 'OR検索は大文字のOR', // 2026-12-04 ユーザー指定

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
	summaryFrom: (name: string) => `from ${name}`,
	summaryTo: (name: string) => `to ${name}`,
	summaryList: (name: string) => `リスト ${name}／`,
	removeFrom: (name: string) => `${name} を外す`,
	remove: '外す',
	fromPlaceholder: '名前・npub で探す',
	fromLabel: 'from（名前・npub で探す）',
	toLabel: 'to（名前・npub で探す）',
	fromHint: 'このユーザーの投稿から検索します。検索ワードが空白の場合は、そのユーザーの投稿を新着順に表示します。', // 2026-12-09 ユーザー指定
	toHint: 'このユーザー宛ての投稿（返信・メンションなど）から検索します。検索ワードが空白の場合は、そのユーザー宛ての投稿を新着順に表示します。', // 2026-12-27 モックで決めた
	kinds: '種類（kind）',
	kindNote: '投稿',
	kindChannel: 'チャンネルの書き込み',
	kindComment: 'コメント',
	kindArticle: '長文記事',
	kindProfile: 'プロフィール',
	otherKinds: 'ほかの kind',
	otherKindsPlaceholder: '例：40 41',
	otherKindsHint: '空白かカンマで区切って複数入力できます。検索ワードが空白の場合は選択したイベントを新着順に取得します。', // 2026-12-09 ユーザー指定
	dates: '期間',
	since: 'この日から',
	until: 'この日まで',
	sinceTime: 'この時刻から',
	untilTime: 'この時刻まで',
	sinceAfter: 'から',
	untilAfter: 'まで',
	clearDates: '期間をクリア',
	datesHint: '端末の時刻です。時刻が空なら0:00〜23:59、時刻だけなら今日の日付になります。「から」か「まで」だけでもOKです。',
	restarting: '前の検索を中止して、検索し直しています',
	relays: (relays: string) => `検索リレー：${relays}`,
	showingUserPosts: (names: string) => `${names} の投稿を表示しています`,
	showingKinds: (kinds: string) => `${kinds} を新着順に表示しています`,

	showingTo: (to: string) => `${to} 宛ての投稿を表示しています`,
	showingFromTo: (from: string, to: string) => `${from} から ${to} 宛ての投稿を表示しています`,

	// 検索をタブとして保存（2026-12-04 文言はユーザー指定）
	saveTab: 'タブとして保存',
	saveTabName: 'タブの名前',
	toastUpdatedTab: 'タブを更新しました',
	toastTabGone: '元のタブが見つかりません',
	/** 検索ワードが無いときのタブの名前（to を選んでいるとき） */
	saveTabNameTo: (to: string) => `${to} 宛て`,
	saveTabNameFromTo: (from: string, to: string) => `${from} から ${to} 宛て`,
	saveTabConditions: (summary: string) => `条件：${summary}`,
	saveTabNoDate: '期間は保存されません',
	saveTabLocal: 'この端末だけに保存されます（署名方法が暗号化に対応していないため）',
	toastSavedTab: 'タブとして保存しました',
	toastSameTab: '既に同じ条件のタブがあります',
	// 保存した検索の条件の書き方
	scopeSummaryFrom: (names: string) => `from ${names}`,
	scopeSummaryList: (name: string) => `リスト ${name}`,
	scopeSummaryListMissing: 'リスト（見つかりません）',

	// 保存した検索のタブ
	/** 鉛筆：名前と条件を変える欄を開く（2026-12-04 ユーザーと決めた） */
	tabEdit: '編集',
	tabEditQuery: '検索ワード',
	tabEditInvalid: '種類を1つ以上選んでください',
	/** 編集の欄のボタン（文言はユーザー指定） */
	overwriteSave: '上書き保存',
	newSave: '新規保存',
	tabRenameLabel: 'タブの名前',
	tabRemove: 'タブから外す',
	toastTabRemoved: 'タブから外しました',
	toastTabRenamed: '名前を変えました',
	tabListLoading: 'リストを読み込んでいます…',
	tabListMissing: 'このリストが見つかりません（削除したかもしれません）',
	tabEmpty: '条件が読めないため、表示できません',

	// エラー
	errorNeedKind: '種類を1つ以上選択してください',
	errorListLoading: 'リストを読み込んでいます。少し待ってからもう一度検索してください',
	errorListEmpty: 'このリストにはユーザーがいません',
	errorTooManyOr: (max: number) => `OR の組み合わせが多すぎます（${max}通りまで）`,
	tabTooManyOr: (max: number) => `OR の組み合わせが多すぎるため表示できません（${max}通りまで）`,
	errorDateOrder: '期間の始まりが終わりより後になっています'
};
