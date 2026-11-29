import { describe, expect, it } from 'vitest';
import { clampFontSize, fontCssUrl, renameToSample, sampleCssUrl, searchFonts, validWebFont } from './webFonts';

describe('文字の設定', () => {
	it('大きさは 12〜22px の整数にする', () => {
		expect(clampFontSize(15)).toBe(15);
		expect(clampFontSize(8)).toBe(12);
		expect(clampFontSize(30)).toBe(22);
		expect(clampFontSize(16.6)).toBe(17);
		expect(clampFontSize('x')).toBe(15);
	});

	it('書体の CSS は、その書体にある 400 と 700 だけ取得する', () => {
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

	it('見本は見本の文字の分だけ取得し、本当の書体名と重ならない名前で入れる', () => {
		expect(sampleCssUrl('Zen Maru Gothic')).toBe(
			'https://fonts.googleapis.com/css2?family=Zen+Maru+Gothic&text=%E3%81%82%E3%82%A2%E4%BA%9CAa'
		);
		const css = `@font-face {\n  font-family: 'Zen Maru Gothic';\n  font-style: normal;\n  src: url(https://fonts.gstatic.com/l/font?kit=x) format('woff2');\n}`;
		const out = renameToSample(css, 'Zen Maru Gothic');
		expect(out).toContain("font-family: 'okra-sample-Zen-Maru-Gothic';");
		expect(out).not.toContain("'Zen Maru Gothic'");
		expect(out).toContain('src: url(https://fonts.gstatic.com/l/font?kit=x)');
	});
});
