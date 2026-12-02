// 通知の行
export const notification = {
	// 名前のあとに付く文。画面には出さず、読み上げで使う
	reactedRead: 'がリアクション',
	repostedRead: 'がリポスト',
	badgeRead: 'からバッジ',
	votedRead: 'が投票',
	zapRead: (sats?: string) => (sats ? `が ${sats} sats zap` : 'が zap'),
	votedFor: (option: string) => `${option}に投票`
};
