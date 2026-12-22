// プロフィール画面とプロフィールの編集
import { k } from '../detail.svelte';
export const profile = {
	// 上の段
	follow: 'フォロー',
	following: 'フォロー中',
	followsYou: 'フォローされています',
	// 名前の段の「248 フォロー」（押すとフォロー一覧。数は太字で、そのあとに followCountLabel）
	followCountLabel: 'フォロー',
	// 読み上げ名は、見えている「248 フォロー」をそのまま含める（音声で「248 フォローを押す」と言って押せるように。WCAG 2.5.3）
	followCountAria: (n: number) => `${n} フォロー。フォロー一覧を開く`,

	// フォロー一覧（kind:3）の画面
	followsTitle: (name: string) => `${name} のフォロー`,
	followsCount: (n: number) => `${n}人`,
	followsCountChange: (from: number, to: number) => `${from}人 → ${to}人`,
	followsFilterPlaceholder: '名前・npub・呼び名で絞る',
	followsOrder: '並び',
	followsNewest: '新しくフォローした順',
	followsOldest: '古い順',
	followsLoading: 'フォロー一覧を読み込み中…',
	followsNotFound: 'フォロー一覧（kind:3）が見つかりませんでした',
	followsEmpty: 'フォローしているユーザーはいません',
	followsNoMatch: '当てはまるユーザーはいません',
	followsFilterNote: '名前で絞れるのは、プロフィールを読み込めたユーザーだけです',
	followsMore: (n: number) => `もっと見る（あと${n}人）`,
	followsEdit: '編集',
	followsRemove: '外す',
	followsRestore: '戻す',
	followsRemoveLabel: (name: string) => `${name} のフォローを外す`,
	followsRestoreLabel: (name: string) => `${name} を戻す`,
	followsCancel: 'やめる',
	followsFollowLabel: (name: string) => `${name} をフォロー`,
	followsUnfollowLabel: (name: string) => `${name} のフォローを外す`,
	followsPetname: (name: string) => `呼び名：${name}`,
	toastFollowsRemoved: (n: number) => `${n}人のフォローを外しました`,
	followsDiscardTitle: '外す予定のユーザーを保存せずに戻りますか？',
	followsDiscard: '保存せずに戻る',
	edit: 'プロフィールを編集',
	/** プロフィール画面のアイコン・バナーを押したとき（投稿の画像と同じく大きく出す。長押しでブラウザのメニュー） */
	viewPicture: 'アイコンを大きく表示',
	viewBanner: 'バナーを大きく表示',
	muted: 'ミュート中',
	unmute: 'ミュート解除',
	setStatus: 'ステータスを設定',
	editStatus: 'ステータスを編集',
	detailsOpen: 'もっと見る',
	detailsClose: '閉じる',
	nip05Pending: 'NIP-05：確認中',
	nip05Ok: 'NIP-05：このドメインの登録と公開鍵が一致しました',
	nip05Ng: 'NIP-05：このドメインの登録と公開鍵が一致しません',
	nip05Unknown: 'NIP-05：確認できませんでした（サーバーに接続できない、CORS で読めないなど）',

	// 「その他」のメニュー
	relays: 'リレーリスト',
	profileJson: 'イベントの JSON',
	profileJsonTitle: 'プロフィール（kind:0）',
	npubCopied: 'コピーしました', // 自分のプロフィールの見出しのコピーボタンを押したあとの読み上げ名
	addToList: 'リストに追加',
	mute: 'ミュート',
	muteReposts: 'リポストをミュート',
	unmuteReposts: 'リポストのミュートを解除',
	muteReactions: 'リアクションをミュート',
	unmuteReactions: 'リアクションのミュートを解除',
	whatReposts: 'リポスト',
	whatReactions: 'リアクション',
	toastGroupMuted: (what: string) => `このアカウントの${what}をミュートしました`,
	toastGroupUnmuted: (what: string) => `このアカウントの${what}のミュートを解除しました`,

	// このアカウントから検索
	searchPlaceholder: 'このアカウントから検索',
	searchFromLists: (relays: string) => `このアカウントの書き込みリレー（${relays}）と自分の読み込みリレーから取得しました`,
	searchFromOwn: '自分の書き込みリレーと読み込みリレーから取得しました',
	searchFromMine: 'このアカウントの書き込みリレーは自分の読み込みリレーと同じだったため、自分の読み込みリレーから取得しました',
	/** 何も出なかったときの説明を開くボタン（右下の ⓘ）の読み上げ名・ツールチップ */
	searchedToggle: 'どこから取得したか',
	searchFromHints: (relays?: string) => k(`このアカウントのリレーリスト（kind:10002）に書き込みリレーがないため、自分の読み込みリレー${relays ? `と、イベントを受け取ったリレーヒント（${relays}）` : 'だけ'}から取得しました`),

	// タブ
	tabs: '表示するもの',
	tabNotes: '投稿',
	tabMedia: 'メディア',
	tabArticles: '記事',
	tabReactions: 'リアクション',
	tabTl: 'TL',
	tabBookmarks: 'ブックマーク',
	emptyNotes: '投稿がありません',
	emptyMedia: 'メディアがありません',
	emptyArticles: '記事がありません',
	emptyReactions: 'リアクションがありません',
	pinned: 'ピン留め',
	pinnedLoading: 'ピン留めした投稿を読み込み中…',
	// TL タブの説明：「（だれの投稿）を、（どこ）から読んでいます」
	tlFollows: (n: number) => `フォローしている${n}人と本人の投稿`,
	get tlNoFollows() {
		return k('フォロー一覧（kind:3）を取得できないため、本人の投稿のみ');
	},
	tlTheirRelays: 'このアカウントの読み込みリレー',
	tlMyRelays: 'このアカウントのリレーリストが見つからないため、自分の読み込みリレー',
	tlNote: (who: string, where: string) => `${who}を、${where}から読んでいます`,
	post: '投稿', // 右下の投稿ボタン

	// リレーの一覧
	relaysOf: (name: string) => `${name} のリレーリスト`,
	get relayListNotFound() {
		return k('リレーリスト（NIP-65 kind:10002）は公開されていないか、見つかりませんでした。');
	},
	// kind:10002 が無い人の、フォロー一覧（kind:3）の content に書かれた古い形式のリレー（見せるだけ。2026-12-06 B案）
	get relayLegacyHeading() {
		return k('古い形式のリレーリスト（kind:3）');
	},
	relayLegacyNote: '選択すると、該当リレーのタイムラインを表示します。',
	followListJson: 'フォロー一覧の JSON',
	followListJsonTitle: 'フォロー一覧（kind:3）',
	get relayListEmpty() {
		return k('リレーリスト（kind:10002）が空です。');
	},
	relayReadWrite: '読み込み・書き込み',
	relayRead: '読み込みのみ',
	relayWrite: '書き込みのみ',
	get relayListNote() {
		return k('リレーリスト（NIP-65 kind:10002）の一覧です。選択すると、該当リレーのタイムラインを表示します。');
	},
	relayListJson: 'リレーリストの JSON',
	relayListJsonTitle: 'リレーリスト（kind:10002）',
	relaySettings: 'リレーを設定',

	// 「イベントの JSON」のシート（UserEventsSheet.svelte）。最初に並べるのはプロフィール・フォロー・リレーリストだけ。
	// ほかの kind は番号を入れて探す（いろいろ並べると、その人の様子を詮索しているようになるので。2026-12-05）
	eventsTitle: (name: string) => `${name} のイベント`,
	eventsProfile: 'プロフィール',
	eventsFollows: 'フォローリスト',
	eventsFollowsTitle: 'フォローリスト（kind:3）',
	eventsRelayList: 'リレーリスト',
	eventsLoading: '探しています…',
	eventsNotFound: '見つかりません',
	eventsUpdated: (time: string) => `更新 ${time}`,
	eventsRowAria: (name: string, kind: number, state: string) => `${name}（kind:${kind}）、${state}。JSON を表示`,
	eventsFindHeading: 'kind を指定して探す',
	eventsFindLabel: 'kind の番号',
	eventsFindButton: '探す',
	eventsFindInvalid: '0〜65535 の数字を入れてください。',
	eventsFindEphemeral: 'kind:20000〜29999 はその場限りのイベントで、リレーに残りません。',
	eventsFindNone: (kind: number) => `kind:${kind} のイベントは見つかりませんでした。`,
	eventsFindCount: (kind: number, n: number, max: number) =>
		n >= max ? `kind:${kind} を新しい順に ${n} 件表示しています。` : `kind:${kind} が ${n} 件見つかりました。`,
	eventsFindNote: 'このユーザーの書き込みリレーと、自分の読み込みリレーから探します。',

	// 詳しい情報（もっと見る）
	petname: '呼び名（petname）',
	birthday: '誕生日',
	birthdayText: (year?: number, month?: number, day?: number) =>
		`${year !== undefined ? `${year}年` : ''}${month !== undefined ? `${month}月` : ''}${day !== undefined ? `${day}日` : ''}`,
	pubkey: '公開鍵',
	lightning: 'Lightning アドレス',
	get identities() {
		return k('ほかのサービスのアカウント（NIP-39）');
	},
	badges: 'バッジ',
	manageBadges: 'バッジを管理',
	badgesShown: 'プロフィールに表示中',
	badgesShownNone: '表示しているバッジはありません',
	badgesHidden: '非表示',
	badgesHiddenNone: '非表示のバッジはありません',
	badgeUp: '前へ',
	badgeDown: '後ろへ',
	badgeHide: '外す',
	badgeShow: '表示',

	// プロフィールの編集
	editTitle: 'プロフィールを編集',
	editLoginRequired: 'ログインすると編集できます。',
	confirmDiscardTitle: '変更を破棄しますか？',
	confirmDiscardOk: '破棄する',
	toastSaved: 'プロフィールを保存しました',
	banner: 'バナー',
	picture: 'アイコン',
	urlOf: (label: string) => `${label}の URL`,
	pickImage: '画像を選ぶ',
	displayName: '表示名',
	name: 'ユーザー名（@ の後ろ）',
	about: '自己紹介',
	website: 'ウェブサイト',
	lud16: 'Lightning アドレス（zap の受け取り先）',
	birthdayField: '誕生日（年は任意です）',
	year: '年',
	month: '月',
	day: '日',
	keepOthers: 'ここに無い項目（ほかのクライアントで入れたもの）は、そのまま保存します。'
};
