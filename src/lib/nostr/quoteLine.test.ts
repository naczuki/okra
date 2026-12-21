import { describe, expect, it } from 'vitest';
import { quoteLine, quoteParts } from './quoteLine';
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

describe('quoteParts（投稿欄の引用の1行：種類の札と説明）', () => {
	it('チャンネルは JSON でなく名前と説明', () => {
		expect(quoteParts(ev(40, JSON.stringify({ name: 'テスト', about: '説明\nです', picture: 'https://x/y.png' })))).toEqual({
			kind: 'チャンネル',
			text: 'テスト',
			detail: '説明 です'
		});
	});
	it('チャンネル情報の更新', () => {
		expect(quoteParts(ev(41, JSON.stringify({ name: '新しい名前' }), [['e', 'c'.repeat(64)]]))).toEqual({
			kind: 'チャンネル情報の更新',
			text: '新しい名前'
		});
	});
	it('リアクション・リポストそのものには札を付ける（リポストの中身の JSON は出さない）', () => {
		expect(quoteParts(ev(7, '🌱'))).toEqual({ kind: 'リアクション', text: '🌱' });
		expect(quoteParts(ev(6, JSON.stringify({ kind: 1, content: 'x' })))).toEqual({ kind: 'リポスト', text: '' });
		expect(quoteParts(ev(16, ''))).toEqual({ kind: 'リポスト', text: '' });
	});
	it('壊れた JSON でもそのまま出さない', () => {
		expect(quoteParts(ev(40, '{broken'))).toEqual({ kind: 'チャンネル', text: '(名前なしチャンネル)' });
	});
	it('プロフィールは名前', () => {
		expect(quoteParts(ev(0, JSON.stringify({ name: 'nat', display_name: 'なつき' })))).toEqual({ kind: 'プロフィール', text: 'なつき' });
	});
	it('ふつうの投稿は札なしで本文', () => {
		expect(quoteParts(ev(1, 'こんにちは\n世界'))).toEqual({ text: 'こんにちは 世界' });
	});
	it('記事・絵文字セット・リスト・知らない種類のアドレス指定のものは、札と題名', () => {
		expect(quoteParts(ev(30023, '本文', [['d', 'x'], ['title', 'オクラの育て方']]))).toEqual({ kind: '記事', text: 'オクラの育て方' });
		expect(quoteParts(ev(30030, '', [['d', 'やさい']]))).toEqual({ kind: '絵文字セット', text: 'やさい' });
		expect(quoteParts(ev(30000, '', [['d', 'x'], ['title', '日本語'], ['p', 'c'.repeat(64)]])).kind).toBe('リスト');
		expect(quoteParts(ev(30999, '{"a":1}', [['d', 'z'], ['title', 'なにか']]))).toEqual({ kind: 'kind:30999', text: 'なにか' });
	});
	it('quoteLine は1行の文字（種類「題名」 補足）', () => {
		expect(quoteLine(ev(40, JSON.stringify({ name: 'テスト', about: '説明' })))).toBe('チャンネル「テスト」 説明');
		expect(quoteLine(ev(0, '{}'))).toBe('プロフィール');
		expect(quoteLine(ev(1, 'こんにちは'))).toBe('こんにちは');
	});
});
