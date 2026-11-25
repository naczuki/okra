// 共有で受け取った title・text・url から投稿の本文を作る
import { describe, expect, it } from 'vitest';
import { newShareId, parseSharedFileKey, sharedFileKey, sharedFiles, sharedParams, sharedText } from './share';

const q = (s: string) => new URLSearchParams(s);

describe('sharedText', () => {
	it('title・text・url を改行でつなぐ', () => {
		expect(sharedText(q('title=T&text=hello&url=https://a.example/'))).toBe('T\nhello\nhttps://a.example/');
	});
	it('text に url が入っていれば url は足さない（Android の Chrome など）', () => {
		expect(sharedText(q('text=見て https://a.example/x&url=https://a.example/x'))).toBe('見て https://a.example/x');
	});
	it('text や url に title が入っていれば title は足さない', () => {
		expect(sharedText(q('title=記事&text=記事の紹介'))).toBe('記事の紹介');
	});
	it('空のものは無視する', () => {
		expect(sharedText(q('title=&text=&url=https://a.example/'))).toBe('https://a.example/');
		expect(sharedText(q(''))).toBe('');
	});
});

describe('sharedParams・sharedFiles', () => {
	const form = (entries: [string, string | File][]) => {
		const f = new FormData();
		for (const [k, v] of entries) f.append(k, v);
		return f;
	};
	it('空でない title・text・url だけをクエリにする', () => {
		const p = sharedParams(form([['title', ''], ['text', '見て'], ['url', 'https://a.example/'], ['other', 'x']]));
		expect(p.toString()).toBe('text=%E8%A6%8B%E3%81%A6&url=https%3A%2F%2Fa.example%2F');
	});
	it('media の空でないファイルを取り出す', () => {
		const png = new File([new Uint8Array([1])], 'a.png', { type: 'image/png' });
		const empty = new File([], 'b.png', { type: 'image/png' });
		expect(sharedFiles(form([['media', png], ['media', empty], ['text', 't']]))).toEqual([png]);
	});
});

describe('sharedFileKey・parseSharedFileKey', () => {
	it('キーから ID と何番目かを読み戻す', () => {
		const id = newShareId(1_700_000_000_000);
		expect(parseSharedFileKey(`https://okra.example${sharedFileKey(id, 2)}`)).toEqual({ id, index: 2 });
	});
	it('ほかの URL は読まない', () => {
		expect(parseSharedFileKey('https://okra.example/')).toBeNull();
		expect(parseSharedFileKey('https://okra.example/__shared/x/1')).toBeNull();
	});
});
