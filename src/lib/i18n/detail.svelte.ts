// 「わかる人用モード」（設定 › 表示）のときだけ出す、文言の中の補足。
// 説明・確認の文の「（NIP-02 kind:3）」「（kind:10030）」「（NIP-44）」のようなカッコを、オフのときは外す。
// エラーの文には使わない（問い合わせのときに番号が役に立つので、いつも出す）。
// on は settings.svelte.ts が設定に合わせて書き換える（i18n から設定を読みに行くと循環するため）
export const detail = $state({ on: false });

const SPEC_NOTE = /（[^（）]*(?:NIP-\d+|kind:\d+)[^（）]*）/g;

/** わかる人用モードでないとき、NIP・kind の補足のカッコを外す */
export function k(text: string): string {
	return detail.on ? text : text.replace(SPEC_NOTE, '');
}
