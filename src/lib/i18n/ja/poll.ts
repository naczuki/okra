// 投票（NIP-88）のカード
export const poll = {
	label: '投票', // カード全体の読み上げ名
	multiple: '複数選択',
	single: 'ひとつ選ぶ',
	noOptions: '選択肢がありません',
	seeVoters: '投票したユーザーを見る',
	mine: '（自分の投票）', // ✓ の読み上げ名
	votersOf: (option: string) => `「${option}」に投票したユーザー`,
	vote: '投票する',
	backToVote: '投票に戻る',
	cancelRevote: 'やめる',
	revote: '投票し直す',
	total: (n: number) => `${n} ユーザーが投票`,
	closingSoon: 'まもなく締め切り',
	leftMinutes: (n: number) => `あと ${n} 分`,
	leftHours: (n: number) => `あと ${n} 時間`,
	leftDays: (n: number) => `あと ${n} 日`,
	closed: (time: string) => `締め切りました（${time}）`,
	toastVoted: '投票しました',
	toastVoteFailed: (error: string) => `投票できませんでした：${error}`
};
