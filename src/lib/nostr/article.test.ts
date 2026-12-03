import { describe, expect, it } from 'vitest';
import { articleContent, articleMeta, matometrEditUrl, matometrUrl } from './article';
import type { NostrEvent } from './types';

const article = (tags: string[][], kind = 30023): NostrEvent => ({
	id: 'a'.repeat(64),
	pubkey: 'b'.repeat(64),
	created_at: 1,
	kind,
	tags: [['d', 'matometr-01'], ...tags],
	content: '',
	sig: ''
});

describe('matometrUrl', () => {
	it('t タグが matometr か nosli の記事だけ、まとめたーの naddr の URL を返す', () => {
		expect(matometrUrl(article([['t', 'matometr']]))).toMatch(
			/^https:\/\/matometr\.naczuki\.workers\.dev\/naddr1/
		);
		expect(matometrUrl(article([['t', 'nosli']]))).toBeDefined();
		expect(matometrUrl(article([['t', 'Nosli']]))).toBeDefined();
	});
	it('ほかのタグ・タグなし・記事以外では返さない', () => {
		expect(matometrUrl(article([['t', 'motometr']]))).toBeUndefined();
		expect(matometrUrl(article([]))).toBeUndefined();
		expect(matometrUrl(article([['t', 'matometr']], 30063))).toBeUndefined();
	});
});

describe('articleContent（古い nosli の #[N] の本文）', () => {
	const E1 = 'c'.repeat(64);
	const E2 = 'd'.repeat(64);
	const nosli = (content: string, summary = ''): NostrEvent => ({
		id: 'a'.repeat(64),
		pubkey: 'b'.repeat(64),
		created_at: 1,
		kind: 30023,
		tags: [
			['d', 'nosli-1'],
			['title', 'まとめ'],
			['summary', summary],
			['e', E1, '', 'mention'],
			['e', E2, '', 'mention'],
			['t', 'nosli']
		],
		content,
		sig: ''
	});

	it('#[N] を tags[N] の e タグの nevent に直す', () => {
		const lines = articleContent(nosli('#[3]\n#[4]')).split('\n');
		expect(lines).toHaveLength(2);
		expect(lines[0]).toMatch(/^nostr:nevent1/);
		expect(lines[1]).toMatch(/^nostr:nevent1/);
	});
	it('e・p 以外を指す #[N] やコードの中の #[derive] はそのまま残す', () => {
		expect(articleContent(nosli('#[5] #[1] #[99] #[derive(Debug)]'))).toBe(
			'#[5] #[1] #[99] #[derive(Debug)]'
		);
	});
	it('要約が空なら、#[N] の番号ではなく空の要約にする', () => {
		expect(articleMeta(nosli('#[3]\n#[4]')).summary).toBe('');
		expect(articleMeta(nosli('#[3]\n#[4]', 'まとめです')).summary).toBe('まとめです');
	});
});

describe('matometrEditUrl', () => {
	it('まとめたー・nosli のまとめだけ、まとめたーの編集ページの URL を返す', () => {
		expect(matometrEditUrl(article([['t', 'nosli']]))).toMatch(
			/^https:\/\/matometr\.naczuki\.workers\.dev\/edit\/naddr1/
		);
		expect(matometrEditUrl(article([['t', 'matometr']]))).toBeDefined();
		expect(matometrEditUrl(article([['t', 'nostr']]))).toBeUndefined();
		expect(matometrEditUrl(article([['t', 'nosli']], 30063))).toBeUndefined();
	});
});
