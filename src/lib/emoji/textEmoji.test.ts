import { describe, expect, it } from 'vitest';
import {
	EXTRA_FONTS,
	FONTS,
	fontCssUrl,
	sampleCssUrl,
	autoLayout,
	autoOutline,
	defaultShortcode,
	EMOJI_HEIGHT,
	graphemes,
	layoutOf,
	fontString,
	placeRows,
	PRESETS,
	renameFontFamilies,
	specKey,
	styleOfPreset,
	textProblem,
	validStyle,
	widthOf,
	withShape,
	type EmojiSpec
} from './textEmoji';
import { SHORTCODE_RE } from '../nostr/tags';

describe('graphemes', () => {
	it('絵文字の組み合わせを途中で割らない', () => {
		expect(graphemes('👍🏽あ👨‍👩‍👧')).toEqual(['👍🏽', 'あ', '👨‍👩‍👧']);
	});
});

describe('autoLayout', () => {
	it('1〜2字は正方形で伸ばす', () => {
		expect(autoLayout('草')).toEqual({ lines: ['草'], shape: 'square', fit: 'stretch', align: 'center' });
		expect(autoLayout('おk')).toMatchObject({ lines: ['おk'], shape: 'square' });
	});
	it('3字は2行・字の形を保って左寄せ', () => {
		expect(autoLayout('えらい')).toEqual({ lines: ['えら', 'い'], shape: 'square', fit: 'keep', align: 'left' });
	});
	it('4字は2行の正方形、5〜6字は横長1行、7字以上は横長2行', () => {
		expect(autoLayout('わかる？')).toMatchObject({ lines: ['わか', 'る？'], shape: 'square', fit: 'stretch' });
		expect(autoLayout('ありがとう')).toMatchObject({ lines: ['ありがとう'], shape: 'wide' });
		expect(autoLayout('おつかれさまです')).toMatchObject({ lines: ['おつかれ', 'さまです'], shape: 'wide' });
	});
	it('空白と改行は無視する', () => {
		expect(autoLayout(' え ら\nい ')).toMatchObject({ lines: ['えら', 'い'] });
	});
	it('12字までは今までの並べ方、13字以上は切らずに1行の横長', () => {
		expect(autoLayout('あいうえおかきくけこさし')).toMatchObject({ shape: 'wide' });
		expect(autoLayout('あいうえおかきくけこさしすせそ')).toEqual({
			lines: ['あいうえおかきくけこさしすせそ'],
			shape: 'line',
			fit: 'stretch',
			align: 'center'
		});
	});
});

describe('layoutOf（自動で改行しない）', () => {
	it('打った行のとおりに並べ、行の字数で形を決める', () => {
		expect(layoutOf('な\nるほど', false)).toEqual({
			lines: ['な', 'るほど'],
			shape: 'square',
			fit: 'stretch',
			align: 'center'
		});
		expect(layoutOf('なるほどね', false)).toMatchObject({ lines: ['なるほどね'], shape: 'wide' });
	});
	it('空の行（空白だけの行も）は捨て、3行までにする', () => {
		expect(layoutOf('あ\n\nい\n　\nう\nえ', false).lines).toEqual(['あ', 'い', 'う']);
	});
	it('行の中の空白は1字として残し、形の字数にも数える', () => {
		expect(layoutOf('え　\nらい', false)).toEqual({
			lines: ['え　', 'らい'],
			shape: 'square',
			fit: 'stretch',
			align: 'center'
		});
		expect(layoutOf('な　る　ほ\nど', false)).toMatchObject({ shape: 'wide' });
	});
});

describe('withShape', () => {
	it('1行の横長にするときは行をつなげる', () => {
		const l = autoLayout('おつかれさまです');
		expect(withShape(l, 'line')).toMatchObject({ lines: ['おつかれさまです'], shape: 'line' });
		expect(withShape(l, 'square')).toMatchObject({ lines: ['おつかれ', 'さまです'], shape: 'square' });
	});
});

describe('textProblem', () => {
	it('空・字数（30字まで）・行数を確かめる', () => {
		expect(textProblem('  ', true)).toBeDefined();
		expect(textProblem('あ'.repeat(30), true)).toBeUndefined();
		expect(textProblem('あ'.repeat(31), true)).toContain('30字');
		expect(textProblem('あ '.repeat(30), true)).toBeUndefined();
		expect(textProblem('あ\nい\nう\nえ', true)).toBeUndefined();
		expect(textProblem('あ\nい\nう\nえ', false)).toContain('3行');
	});
});

describe('widthOf', () => {
	it('正方形は高さと同じ、横長は高さの2〜3倍', () => {
		expect(widthOf(['草'], 'square')).toBe(EMOJI_HEIGHT);
		expect(widthOf(['ありがとう'], 'wide')).toBe(EMOJI_HEIGHT * 3);
		expect(widthOf(['おつかれ', 'さまです'], 'wide')).toBe(EMOJI_HEIGHT * 2);
		expect(widthOf(['あいうえおかきくけこ'], 'wide')).toBe(EMOJI_HEIGHT * 3);
		expect(widthOf(['あいうえ', 'おかき'], 'wide')).toBe(EMOJI_HEIGHT * 2);
		expect(widthOf(['あいうえおか', 'きくけこさし'], 'wide')).toBe(6 * 64);
		expect(widthOf(['あいうえ', 'おかき', 'くけこ'], 'wide')).toBe(EMOJI_HEIGHT * 2);
	});
	it('1行の横長は、縦横の比を保って高さいっぱいにした幅（上限なし、正方形より狭くしない）', () => {
		const spec = { outline: '#000000', outlineWidth: 6 } as const; // 余白 8
		expect(widthOf(['x'], 'line', [{ w: 1000, h: 100 }], spec)).toBe(Math.round(1000 * 1.12 + 16));
		expect(widthOf(['x'], 'line', [{ w: 50, h: 100 }], spec)).toBe(EMOJI_HEIGHT);
		expect(widthOf(['x'], 'line', [{ w: 0, h: 0 }], spec)).toBe(EMOJI_HEIGHT);
	});
});

describe('autoOutline', () => {
	it('明るい文字には暗い縁、暗い文字には白い縁', () => {
		expect(autoOutline('#ffffff')).toBe('#1b1b1f');
		expect(autoOutline('#3ee0f0')).toBe('#1b1b1f');
		expect(autoOutline('#ff8fb8')).toBe('#1b1b1f');
		expect(autoOutline('#222226')).toBe('#ffffff');
		expect(autoOutline('#e5383b')).toBe('#ffffff');
	});
});

describe('validStyle', () => {
	it('保存してあった見た目のうち、壊れたものは捨てる', () => {
		const s = styleOfPreset(PRESETS[0]);
		expect(validStyle(s)).toEqual(s);
		expect(validStyle({ ...s, outline: null })).toEqual({ ...s, outline: null });
		expect(validStyle({ ...s, color: 'red' })).toBeUndefined();
		expect(validStyle({ ...s, font: 'comic' })).toBeUndefined();
		expect(validStyle({ ...s, font: 'toString' })).toBeUndefined();
		expect(validStyle({ ...s, font: 'dela-gothic-one' })).toEqual({ ...s, font: 'dela-gothic-one' });
		expect(validStyle({ ...s, outlineWidth: 100 })).toBeUndefined();
		expect(validStyle(null)).toBeUndefined();
	});
});

describe('placeRows', () => {
	const base = { outline: '#000000', outlineWidth: 6 } as const;
	const pad = 8;

	it('伸ばすときは行ごとに枠いっぱい（縦横別々）', () => {
		const [r] = placeRows([{ w: 50, h: 100 }], { ...base, fit: 'stretch', align: 'center' }, 128);
		expect(r!.x).toBeCloseTo(pad);
		expect(r!.y).toBeCloseTo(pad);
		expect(r!.sx).toBeCloseTo((128 - pad * 2) / 50);
		expect(r!.sy).toBeCloseTo((128 - pad * 2) / 100);
	});

	it('伸ばすときの2行は、上下に半分ずつ', () => {
		const rows = placeRows(
			[
				{ w: 200, h: 100 },
				{ w: 100, h: 90 }
			],
			{ ...base, fit: 'stretch', align: 'center' },
			128
		);
		const cellH = (128 - pad * 2) / 2;
		expect(rows[0]!.x).toBeCloseTo(pad);
		expect(rows[0]!.y).toBeCloseTo(pad);
		expect(rows[0]!.sy).toBeCloseTo(cellH / 100);
		expect(rows[1]!.x).toBeCloseTo(pad);
		expect(rows[1]!.y).toBeCloseTo(pad + cellH);
		expect(rows[1]!.sy).toBeCloseTo(cellH / 90);
	});

	it('保つときは同じ倍率で、左寄せ・縦の真ん中', () => {
		const rows = placeRows(
			[
				{ w: 200, h: 100 },
				{ w: 100, h: 100 }
			],
			{ ...base, fit: 'keep', align: 'left' },
			128
		);
		const cellW = 128 - pad * 2;
		const cellH = cellW / 2;
		const k = Math.min(cellW / 200, cellH / 100);
		expect(rows[0]).toMatchObject({ x: pad, sx: k, sy: k });
		expect(rows[1]).toMatchObject({ x: pad, sx: k, sy: k });
		const blockH = 100 * k * 2;
		expect(rows[0]!.y).toBeCloseTo(pad + (cellW - blockH) / 2);
		expect(rows[1]!.y).toBeCloseTo(rows[0]!.y + 100 * k);
	});

	it('右寄せ', () => {
		const [r] = placeRows([{ w: 100, h: 200 }], { ...base, fit: 'keep', align: 'right' }, 128);
		expect(r!.x + 100 * r!.sx).toBeCloseTo(128 - pad);
	});

	it('縁なしなら余白は2px、インクの無い行は飛ばす', () => {
		const rows = placeRows(
			[
				{ w: 0, h: 0 },
				{ w: 100, h: 100 }
			],
			{ outline: null, outlineWidth: 6, fit: 'stretch', align: 'center' },
			128
		);
		expect(rows[0]).toBeNull();
		expect(rows[1]).toEqual({ x: 2, y: 2, sx: 124 / 100, sy: 124 / 100 });
	});
});

describe('ショートコード', () => {
	const spec: EmojiSpec = { ...styleOfPreset(PRESETS[0]), ...autoLayout('えらい') };

	it('かなだけの文字はローマ字にする（見た目は関係ない）', async () => {
		const a = await defaultShortcode(spec);
		expect(a).toBe('erai');
		expect(SHORTCODE_RE.test(a)).toBe(true);
		expect(await defaultShortcode({ ...spec, font: 'serif' })).toBe('erai');
		expect(await defaultShortcode({ ...spec, lines: ['えら', 'い'] })).toBe('erai');
	});

	it('漢字が入っていたら見た目のハッシュ6桁（色の大小文字・伸ばすときの揃え・縁なしの太さは無視）', async () => {
		const kanji: EmojiSpec = { ...styleOfPreset(PRESETS[0]), ...autoLayout('最高') };
		const a = await defaultShortcode(kanji);
		expect(a).toMatch(/^[0-9a-f]{6}$/);
		expect(SHORTCODE_RE.test(a)).toBe(true);
		expect(await defaultShortcode({ ...kanji, color: kanji.color.toUpperCase() })).toBe(a);
		expect(await defaultShortcode({ ...kanji, font: 'serif' })).not.toBe(a);
		expect(await defaultShortcode({ ...kanji, fit: kanji.fit === 'stretch' ? 'keep' : 'stretch' })).not.toBe(a);
		const stretch: EmojiSpec = { ...kanji, fit: 'stretch', align: 'left' };
		expect(specKey(stretch)).toBe(specKey({ ...stretch, align: 'right' }));
		const none: EmojiSpec = { ...kanji, outline: null };
		expect(specKey(none)).toBe(specKey({ ...none, outlineWidth: 3 }));
	});
});

describe('renameFontFamilies', () => {
	it('Google Fonts の書体名を絵文字用の名前に変え、アプリ本体の書体名と重ならないようにする', () => {
		const css = `/* japanese */
@font-face {
  font-family: 'Noto Sans JP';
  font-weight: 900;
  src: url(https://fonts.gstatic.com/a.woff2) format('woff2');
}
@font-face {
  font-family: 'M PLUS Rounded 1c';
  font-weight: 800;
}
@font-face {
  font-family: "Noto Serif JP";
}
@font-face {
  font-family: 'Other Font';
}`;
		const out = renameFontFamilies(css);
		expect(out).not.toContain('Noto Sans JP');
		expect(out).not.toContain('M PLUS Rounded 1c');
		expect(out).not.toContain('Noto Serif JP');
		expect(out).toContain("font-family: 'okra-emoji-gothic';");
		expect(out).toContain("font-family: 'okra-emoji-rounded';");
		expect(out).toContain("font-family: 'okra-emoji-serif';");
		expect(out).toContain("font-family: 'Other Font';");
		expect(out).toContain('src: url(https://fonts.gstatic.com/a.woff2)');
	});

	it('canvas に渡す書体名も絵文字用の名前になる', () => {
		expect(fontString('gothic', 100)).toBe('900 100px "okra-emoji-gothic", sans-serif');
		expect(fontString('rounded', 50)).toBe('800 50px "okra-emoji-rounded", "okra-emoji-gothic", sans-serif');
	});
});

describe('他の書体', () => {
	it('id は重ならず、CSS の URL は書体名と太さから作る', () => {
		expect(new Set(EXTRA_FONTS).size).toBe(EXTRA_FONTS.length);
		expect(EXTRA_FONTS.every((f) => FONTS[f].group)).toBe(true);
		expect(fontCssUrl('dela-gothic-one')).toBe('https://fonts.googleapis.com/css2?family=Dela+Gothic+One&display=swap');
		expect(fontCssUrl('zen-maru-gothic')).toBe(
			'https://fonts.googleapis.com/css2?family=Zen+Maru+Gothic:wght@900&display=swap'
		);
		expect(fontCssUrl('gothic')).toBe('https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@900&display=swap');
	});
	it('見本は使う字の分だけ取る', () => {
		expect(sampleCssUrl('dela-gothic-one', 'えらい')).toBe(
			'https://fonts.googleapis.com/css2?family=Dela+Gothic+One&display=swap&text=%E3%81%88%E3%82%89%E3%81%84'
		);
	});
	it('書体名を絵文字用の名前に書き換える', () => {
		expect(renameFontFamilies("  font-family: 'Dela Gothic One';")).toContain("font-family: 'okra-emoji-dela-gothic-one';");
	});
});
