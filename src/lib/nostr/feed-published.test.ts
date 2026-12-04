// 自分が送ったものを、開いているタイムラインにすぐ出すときの条件の見方（2026-12-04 自分のプロフィールに投稿が出なかった件）
import { describe, expect, it } from 'vitest';
import { matchesFilter } from './feed.svelte';
import type { NostrEvent } from './types';

const ME = 'a'.repeat(64);
const ev = (over: Partial<NostrEvent> = {}): NostrEvent => ({
	id: 'e'.repeat(64), pubkey: ME, created_at: 1000, kind: 1, tags: [], content: 'x', sig: '', ...over
});

describe('matchesFilter', () => {
	it('種類・作者・時刻が合えば合う', () => {
		expect(matchesFilter(ev(), { kinds: [1, 6], authors: [ME], since: 900 })).toBe(true);
	});
	it('作者・種類・since が違えば合わない', () => {
		expect(matchesFilter(ev(), { authors: ['b'.repeat(64)] })).toBe(false);
		expect(matchesFilter(ev(), { kinds: [7] })).toBe(false);
		expect(matchesFilter(ev(), { since: 1001 })).toBe(false);
	});
	it('タグの条件も見る', () => {
		expect(matchesFilter(ev({ tags: [['t', 'okra']] }), { '#t': ['okra'] })).toBe(true);
		expect(matchesFilter(ev(), { '#t': ['okra'] })).toBe(false);
	});
	it('検索の条件は手元で分からないので合わないことにする', () => {
		expect(matchesFilter(ev(), { search: 'x' } as never)).toBe(false);
	});
});
