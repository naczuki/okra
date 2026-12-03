import { describe, expect, it } from 'vitest';
import {
	expandMarks,
	insertAt,
	insertIntoRow,
	markKeys,
	mediaMark,
	moveRow,
	normalize,
	parseBlocks,
	quoteMark,
	rawMark,
	removeEmptyLine,
	removeMark,
	splitPasted,
	splitRow,
	stripMarks,
	unwrapRaw,
	type BlockUnit
} from './blocks';

const A = mediaMark(1);
const B = mediaMark(2);
const Q = quoteMark('ab');
const row = (units: BlockUnit[], i: number) => units[i] as BlockUnit & { type: 'row' };

describe('parseBlocks', () => {
	it('文と並びに分ける。並びの行は印だけの行', () => {
		const u = parseBlocks(`朝の川\n${A}${B}\n昼の山`);
		expect(u.map((x) => x.type)).toEqual(['text', 'row', 'text']);
		expect(u[0]).toMatchObject({ text: '朝の川', start: 0, end: 3 });
		expect(row(u, 1).items.map((x) => x.kind)).toEqual(['m', 'm']);
		expect(u[2]).toMatchObject({ text: '昼の山', key: `t:${B}` });
	});

	it('空の本文は空の文が1つ。画像から始まると先頭に文は無い', () => {
		expect(parseBlocks('')).toEqual([{ type: 'text', key: 't:top', start: 0, end: 0, text: '' }]);
		expect(parseBlocks(A).map((x) => x.type)).toEqual(['row']);
	});

	it('並びの間の空の行は、空の文の欄', () => {
		const u = parseBlocks(`${A}\n\n${B}`);
		expect(u.map((x) => (x.type === 'text' ? `t:${x.text}` : 'row'))).toEqual(['row', 't:', 'row']);
	});
});

describe('insertAt', () => {
	it('文の途中に入れると行が分かれ、カーソルは画像のすぐ下の文の先頭', () => {
		const r = insertAt('きょうは歩いた。そのあと山へ。', 8, A);
		expect(r.text).toBe(`きょうは歩いた。\n${A}\nそのあと山へ。`);
		expect(r.text.slice(r.caret)).toBe('そのあと山へ。');
	});

	it('文の最後に入れると、並びの下に空の行（カーソル）', () => {
		const r = insertAt('夕焼け', 3, A + B);
		expect(r.text).toBe(`夕焼け\n${A}${B}\n`);
		expect(r.caret).toBe(r.text.length);
	});

	it('並びのすぐ下（空の行）に入れると、同じ並びに足される', () => {
		const r = insertAt(`夕焼け\n${A}\n`, `夕焼け\n${A}\n`.length, B);
		expect(normalize(r.text).text.split('\n')[1]).toBe(A + B);
	});
});

describe('並びの操作', () => {
	it('splitRow：間で分けると空の行ができてカーソルがそこ', () => {
		const text = `朝\n${A}${B}\n夜`;
		const r = splitRow(text, row(parseBlocks(text), 1), 1);
		expect(r.text).toBe(`朝\n${A}\n\n${B}\n夜`);
		expect(r.caret).toBe(`朝\n${A}\n`.length);
	});

	it('splitRow：最後で分けると下に空の行', () => {
		const r = splitRow(A, row(parseBlocks(A), 0), 1);
		expect(r.text).toBe(`${A}\n`);
		expect(r.caret).toBe(r.text.length);
	});

	it('insertIntoRow：並びの間に入れる', () => {
		const text = `${A}${B}`;
		expect(insertIntoRow(text, row(parseBlocks(text), 0), 1, Q)).toBe(A + Q + B);
	});

	it('removeMark：並びに残りがあれば行はそのまま、空になれば行ごと消えて前後がつながる', () => {
		expect(removeMark(`朝\n${A}${B}\n夜`, A)).toBe(`朝\n${B}\n夜`);
		expect(removeMark(`朝\n${A}\n夜`, A)).toBe('朝\n夜');
		expect(removeMark(`${A}\n夜`, A)).toBe('夜');
	});

	it('removeEmptyLine：分けた空の行を消すと、並びがまたつながる', () => {
		expect(removeEmptyLine(`${A}\n\n${B}`, A.length + 1)).toBe(A + B);
	});

	it('moveRow：並びを上の文の向こうへ', () => {
		const text = `朝\n${A}\n夜`;
		expect(moveRow(text, parseBlocks(text), 1, -1)).toBe(`${A}\n朝\n夜`);
		expect(moveRow(text, parseBlocks(text), 1, 1)).toBe(`朝\n夜\n${A}`);
	});

	it('unwrapRaw：貼った URL を文字に戻すと、その場所の文になる', () => {
		const url = 'https://ex.com/a.jpg';
		const r = unwrapRaw(`見て\n${rawMark(url)}\nね`, rawMark(url), url);
		expect(r.text).toBe(`見て\n${url}\nね`);
	});
});

describe('送る本文・シンプルに戻す', () => {
	it('expandMarks：並びの印を順に置き換え、改行で区切る', () => {
		const text = `朝\n${A}${B}\n${Q}\n夜`;
		const out = expandMarks(text, (it) => (it.kind === 'm' ? `https://x/${it.id}.jpg` : it.kind === 'q' ? 'nostr:nevent1x' : it.text));
		expect(out).toBe('朝\nhttps://x/1.jpg\nhttps://x/2.jpg\nnostr:nevent1x\n夜');
	});

	it('stripMarks：添付・引用の印は消し、貼った文字は戻す', () => {
		expect(stripMarks(`朝\n${A}\n${rawMark('nostr:naddr1x')}\n\n\n夜`)).toBe('朝\nnostr:naddr1x\n\n夜');
		expect(stripMarks(`朝\n${A}\n橋\n${B}${Q}\n夜`)).toBe('朝\n橋\n夜');
	});

	it('markKeys：本文にある印', () => {
		expect(markKeys(`朝\n${A}\n${Q}`).map((x) => x.key)).toEqual([A, Q]);
	});
});

describe('splitPasted', () => {
	const isMedia = (u: string) => /\.(jpe?g|png|gif|mp4)$/i.test(u);
	it('投稿の ID は引用、naddr と画像の URL はそのまま挟む部品、ほかの URL は文', () => {
		const parts = splitPasted('見て nostr:note1qqq https://e.x/a.jpg と https://e.x/page naddr1qq', isMedia);
		expect(parts).toEqual([
			{ type: 'text', text: '見て ' },
			{ type: 'quote', bech: 'note1qqq' },
			{ type: 'text', text: ' ' },
			{ type: 'raw', text: 'https://e.x/a.jpg' },
			{ type: 'text', text: ' と https://e.x/page ' },
			{ type: 'raw', text: 'nostr:naddr1qq' }
		]);
	});

	it('JSON からコピーした \\n のあとの ID も拾う', () => {
		expect(splitPasted('あ\\nnostr:nevent1qq', isMedia).map((p) => p.type)).toEqual(['text', 'quote']);
	});
});
