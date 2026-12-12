import { describe, expect, it } from 'vitest';
import { quoteLine } from './quoteLine';
import type { NostrEvent } from './types';

const ev = (kind: number, content: string, tags: string[][] = []): NostrEvent => ({
	id: 'a'.repeat(64),
	pubkey: 'b'.repeat(64),
	created_at: 0,
	kind,
	tags,
	content,
	sig: ''
});

describe('quoteLine（投稿欄の引用の1行）', () => {
	it('チャンネルは JSON でなく名前と説明', () => {
		const line = quoteLine(ev(40, JSON.stringify({ name: 'テスト', about: '説明\nです', picture: 'https://x/y.png' })));
		expect(line).toBe('チャンネル「テスト」 説明 です');
		expect(line).not.toContain('{');
	});
	it('チャンネル情報の更新', () => {
		const line = quoteLine(ev(41, JSON.stringify({ name: '新しい名前' }), [['e', 'c'.repeat(64)]]));
		expect(line).toBe('チャンネル情報の更新「新しい名前」');
	});
	it('壊れた JSON でもそのまま出さない', () => {
		expect(quoteLine(ev(40, '{broken'))).toBe('チャンネル「(名前なしチャンネル)」');
	});
	it('プロフィールは名前', () => {
		expect(quoteLine(ev(0, JSON.stringify({ name: 'nat', display_name: 'なつき' })))).toBe('プロフィール「なつき」');
	});
	it('ふつうの投稿は本文', () => {
		expect(quoteLine(ev(1, 'こんにちは\n世界'))).toBe('こんにちは 世界');
	});

	it('記事・絵文字セット・知らない種類のアドレス指定のものは、種類と題名', () => {
		expect(quoteLine(ev(30023, '本文', [['d', 'x'], ['title', 'オクラの育て方']]))).toBe('記事「オクラの育て方」');
		expect(quoteLine(ev(30030, '', [['d', 'やさい']]))).toBe('絵文字セット「やさい」');
		expect(quoteLine(ev(30999, '{"a":1}', [['d', 'z'], ['title', 'なにか']]))).toBe('kind:30999 のイベント「なにか」');
	});
});
