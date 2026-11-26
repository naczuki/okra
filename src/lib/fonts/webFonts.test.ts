import { describe, expect, it } from 'vitest';
import { clampFontSize, fontCssUrl, searchFonts, validWebFont } from './webFonts';

describe('文字の設定', () => {
	it('大きさは 12〜22px の整数にする', () => {
		expect(clampFontSize(15)).toBe(15);
		expect(clampFontSize(8)).toBe(12);
		expect(clampFontSize(30)).toBe(22);
		expect(clampFontSize(16.6)).toBe(17);
		expect(clampFontSize('x')).toBe(15);
	});

	it('書体の CSS は、その書体にある 400 と 700 だけ頼む', () => {
		expect(fontCssUrl({ family: 'Zen Maru Gothic', weights: [300, 400, 700, 900] })).toBe(
			'https://fonts.googleapis.com/css2?family=Zen+Maru+Gothic:wght@400;700&display=swap'
		);
		expect(fontCssUrl({ family: 'Dela Gothic One', weights: [400] })).toBe(
			'https://fonts.googleapis.com/css2?family=Dela+Gothic+One:wght@400&display=swap'
		);
		expect(fontCssUrl({ family: 'Kosugi', weights: [] })).toBe(
			'https://fonts.googleapis.com/css2?family=Kosugi&display=swap'
		);
	});

	it('保存していた書体がおかしければ標準にする', () => {
		expect(validWebFont({ family: 'Kosugi', weights: [400, 'x'] })).toEqual({ family: 'Kosugi', weights: [400] });
		expect(validWebFont({ family: 'a";}body{', weights: [] })).toBeNull();
		expect(validWebFont(null)).toBeNull();
	});

	it('書体名で探す（大文字小文字・空白は区別しない）', () => {
		const list = [
			{ family: 'Zen Maru Gothic', weights: [] },
			{ family: 'M PLUS Rounded 1c', weights: [] }
		];
		expect(searchFonts(list, 'zenmaru').map((f) => f.family)).toEqual(['Zen Maru Gothic']);
		expect(searchFonts(list, 'rounded').map((f) => f.family)).toEqual(['M PLUS Rounded 1c']);
		expect(searchFonts(list, '')).toHaveLength(2);
	});
});
