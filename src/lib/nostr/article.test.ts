import { describe, expect, it } from 'vitest';
import { matometrUrl } from './article';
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
