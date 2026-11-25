// 共有で受け取った title・text・url から投稿の本文を作る
import { describe, expect, it } from 'vitest';
import { sharedText } from './share';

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
