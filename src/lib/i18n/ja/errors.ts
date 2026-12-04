// 保存・送信・通信で起きたエラー（多くはトーストで出る）
export const errors = {
	notLoggedIn: 'ログインしていません',
	busy: 'ほかの変更を保存中です',
	accountChanged: 'ログイン中のアカウントが変わりました',
	signerMismatch:
		'署名した鍵が、okra でログイン中のアカウントと違うため送りませんでした。いったんログアウトして、ログインし直してください',

	// 保存する前に最新版を取り直せなかったとき
	savedPinsFailed: '保存済みのピン留め（kind:10001）を取得できませんでした。しばらくしてから再度お試しください',
	savedListPinsFailed: '保存済みのリストのピン留め（アプリ専用データ（kind:30078））を取得できませんでした。しばらくしてから再度お試しください',
	savedSearchesFailed: '保存済みの検索のタブ（アプリ専用データ（kind:30078））を取得できませんでした。しばらくしてから再度お試しください',
	savedSearchesUnreadable: '保存済みの検索のタブを復号できませんでした。上書きしないよう、保存を止めました',
	savedChannelsFailed: '保存済みのチャンネル一覧（kind:10005）を取得できませんでした。しばらくしてから再度お試しください',
	savedRelaysFailed: '保存済みのリレーリスト（kind:10002）を取得できませんでした。しばらくしてから再度お試しください',
	savedBadgesFailed: '保存済みのプロフィールバッジ（kind:10008）を取得できませんでした。しばらくしてから再度お試しください',
	savedBookmarksFailed: '保存済みのブックマーク（kind:10003）を取得できませんでした。しばらくしてから再度お試しください',
	savedListFailed: '保存済みのリスト（kind:30000）を取得できませんでした。しばらくしてから再度お試しください',
	savedFollowsFailed: '保存済みのフォロー一覧（kind:3）を取得できませんでした。しばらくしてから再度お試しください',
	latestFollowsFailed: '最新のフォロー一覧（kind:3）を取得できませんでした。しばらくしてから再度お試しください',
	savedKindMutesFailed: '保存済みの種類ごとのミュート（kind:30007）を取得できませんでした。しばらくしてから再度お試しください',
	savedMutesFailed: '保存済みのミュートリスト（kind:10000）を取得できませんでした。しばらくしてから再度お試しください',
	latestEmojiListFailed: '絵文字リストの最新版を取得できませんでした。しばらくしてから再度お試しください',
	latestEmojiTargetFailed: '追加先の最新版を取得できませんでした。しばらくしてから再度お試しください',
	relaysUpdatedElsewhere: 'ほかの端末でリレーリストが更新されていたので、読み込み直しました。確認してから再度保存してください',

	// 送信
	noRelaysToSend: '送り先のリレーがありません',
	sendTimeout: '送信がタイムアウトしました',
	sendRejected: 'どのリレーも送信を受け付けませんでした',
	nothingToDelete: '削除するものがありません',
	needReadWriteRelays: '読み込み用と書き込み用のリレーを、それぞれ1つ以上設定してください',
	noExpiryRelays: '書き込みリレーに、期限（NIP-40）に対応しているリレーがないため送信できません。期限を「なし」にしてください',

	// チャンネル
	channelNotFound: 'チャンネルが見つかりませんでした',

	// フォロー・リスト
	cannotFollowSelf: '自分はフォローできません',
	badPubkey: '公開鍵の形式が正しくありません',
	needListName: 'リストの名前を入れてください',

	// 絵文字
	notEmojiSet: '指定されたものは絵文字セット（kind:30030）ではありません',
	emojiSetAlreadyAdded: 'この絵文字セットはすでに追加されています',
	emojiAlreadyRegistered: (shortcode: string) => `:${shortcode}: はすでに登録されています`,

	// 非公開の項目（暗号化・復号）
	privateUnreadable: '非公開の項目を読み取れませんでした',
	decryptTimeout: '非公開の項目の復号がタイムアウトしました',
	noNip04Decrypt: 'この署名方法は NIP-04 の復号に対応していません',
	notCiphertext: '非公開の項目が暗号文の形になっていません',
	noNip44Decrypt: 'この署名方法は NIP-44 の復号に対応していません',
	noNip44Encrypt: (what: string) => `この署名方法は NIP-44 の暗号化に対応していないため、${what}できません`,
	encryptTimeout: '暗号化がタイムアウトしました',
	// 上の「〜できません」に入る言葉
	whatBookmarkPrivate: '非公開でブックマーク',
	whatMutePrivate: '非公開でミュート',
	whatSaveList: '非公開のリストに保存',
	whatSaveSearch: '検索をタブとして保存',
	whatCreateList: '非公開のリストを作成',

	// プロフィールの編集（誕生日）
	badYear: '年は 1〜9999 の数字で入力してください',
	badMonth: '月は 1〜12 の数字で入力してください',
	badDay: '日は 1〜31 の数字で入力してください',

	// zap（ウォレットサーバー）
	walletNoAnswer: 'ウォレットサーバーから応答がありませんでした',
	walletUnreachable: 'ウォレットサーバーに接続できませんでした（通信エラーか、ブラウザからのアクセスが拒否されている可能性があります）',
	walletBadResponse: (status: number) => `ウォレットサーバーの応答を読み取れませんでした（HTTP ${status}）`,
	walletError: (reason?: string) => `ウォレットサーバーがエラーを返しました：${reason ?? '理由不明'}`,
	walletNotLnurlPay: 'ウォレットサーバーの応答が LNURL-pay の形式ではありません',
	walletNoCallback: 'ウォレットサーバーの応答に callback の URL が含まれていません',
	walletNoRange: 'ウォレットサーバーが受け付ける金額の範囲を取得できませんでした',
	noLightningAddress: '送信先が Lightning アドレス（lud16・lud06）を設定していないため、zap を送れません',
	amountOutOfRange: '指定した金額が、送信先のウォレットが受け付ける範囲を超えています',
	noLnCode: 'ウォレットサーバーから LNコードが返ってきませんでした',
	lnCodeAmountMismatch: 'LNコードの金額が指定した額と違うため、送金を止めました',
	noWebLN: 'WebLN（Alby などの拡張機能）が見つかりませんでした',

	// ログイン（nostr-login のエラーを日本語にしたもの）
	keystoreTimeout: 'キーストアから応答がありませんでした',
	keystoreNoPermission: 'キーストアにこの接続の許可がありません。ログアウトして、ログインし直してください',
	cancelled: 'キャンセルしました'
};
