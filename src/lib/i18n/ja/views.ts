// 重ねて開く画面（スレッド・前後のタイムライン・記事・チャンネル・リレー・リリース）と、その枠
export const views = {
	// 枠
	back: '戻る',
	refreshing: '再読み込みしています', // 読み上げ用

	// スレッド
	thread: 'スレッド',
	threadMuted: 'このスレッドはミュート中です',
	threadParentsLoading: 'リプライ元を読み込み中…',
	replies: 'リプライ', // リプライの見出し（読み上げ用）

	// 前後のタイムライン
	around: '前後のタイムライン',
	aroundOf: (source: string, time: string) => `${source}・${time} の前後`,
	sourceHome: 'ホーム',
	sourceGlobal: (relays?: string) => `グローバル（${relays ?? '読み込みリレー全部'}）`,
	sourceList: (name: string) => `リスト：${name}`,
	sourceProfile: (name: string) => `${name} の投稿`,
	sourceUserHome: (name: string) => `${name} のTL`,
	sourceChannelFallback: 'チャンネル',
	aroundUnavailable: 'このタイムラインは読み込めません（リストが見つからないなど）',
	loadFailed: '読み込めませんでした',
	upToDate: '最新の投稿まで表示しています',
	checkNewer: '新しい投稿を確認',
	loadNewer: '新しい投稿を読み込む',
	loadOlder: '古い投稿を読み込む',
	aroundTargetLoading: 'この投稿を取得しています…',

	// 記事
	article: '記事',
	articleDeleted: 'この記事は削除されました',
	articleUpdated: (time: string) => `（更新 ${time}）`,
	openInMatometr: 'まとめたーで開く',
	articleImage: '見出しの画像',
	comments: 'コメント',
	noComments: 'まだコメントがありません',
	articleNotFound: '記事が見つかりませんでした',
	articleLoading: '記事を読み込み中…',

	// チャンネル
	channel: 'チャンネル',
	postToChannel: (name: string) => `#${name} に投稿`,

	// リレー
	relayOnly: 'このリレーだけに問い合わせています（投稿・リポスト・コメント・長文記事）。',
	relayBlocked: 'このリレーにはつなぎません。ほかの人が書いたリレーのうち、ws:// のものや、手元・内部のネットワークのアドレスにはつながないようにしています（自分のリレーの設定に入れたものにはつなぎます）。',
	// わかる人用モード：リレーの画面の「リレーの情報（NIP-11）」（最初は閉じている）
	relayInfo: 'リレーの情報（NIP-11）',
	relayInfoState: '状態',
	relayInfoSoftware: 'ソフトウェア',
	relayInfoNips: '対応 NIP',
	relayInfoLimits: '制限',
	relayInfoAuth: (on: boolean) => `認証が必要：${on ? 'あり' : 'なし'}`,
	relayInfoPayment: (on: boolean) => `利用料：${on ? 'あり' : 'なし'}`,
	relayInfoMaxMessage: (size: string) => `メッセージの最大サイズ：${size}`,
	relayInfoMaxContent: (n: number) => `本文の最大文字数：${n}`,
	relayInfoMaxFilters: (n: number) => `フィルタ数の上限：${n}`,
	relayInfoMaxSubs: (n: number) => `購読数の上限：${n}`,
	relayInfoAdmin: '管理者',
	relayInfoContact: '連絡先',
	relayInfoNone: 'リレーの情報（NIP-11）を取得できませんでした。',
	relayInfoCopy: 'JSON をコピー',

	// リリース
	release: 'リリース',
	releaseDeleted: 'このリリースは削除されました',
	releaseLabel: 'アプリのリリース',
	noReleaseNotes: 'リリースノートはありません',
	releaseNotFound: 'リリースが見つかりませんでした',
	releaseLoading: 'リリースを読み込み中…'
};
