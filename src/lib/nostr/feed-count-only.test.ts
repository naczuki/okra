// 絞り込んで一部だけ出している画面（通知タブの「リプライ」など）は、上限を出している件数で数える（Feed.countOnly）
import { describe, expect, it, vi } from 'vitest';
import type { NostrEvent } from './types';

vi.mock('./client', () => ({
	readRelays: () => ['wss://r1'],
	relayReachable: () => true,
	subscribe: () => ({ update() {}, close() {} }),
	fetchByRelay: async () => new Map()
}));

const { Feed } = await import('./feed.svelte');

function note(created_at: number): NostrEvent {
	return { id: `${created_at}`.padStart(64, '0'), pubkey: 'a'.repeat(64), created_at, kind: 1, tags: [], content: '', sig: '' };
}
const times = (f: InstanceType<typeof Feed>) => f.items.map((e) => e.created_at);
/** 10, 9, …, 1（新しい順） */
const ten = () => Array.from({ length: 10 }, (_, i) => note(10 - i));
const even = (e: NostrEvent) => e.created_at % 2 === 0;

describe('Feed.countOnly', () => {
	it('無ければ、全部を数えて上限に収める', () => {
		const feed = new Feed(() => [{ kinds: [1] }], { maxItems: 3 });
		feed.addMany(ten(), 'older');
		expect(times(feed)).toEqual([3, 2, 1]);
		expect(feed.trimmedNewer).toBe(true);
	});

	it('古い方を読んだときは、数えるものが上限に収まるだけ新しい方を外す', () => {
		const feed = new Feed(() => [{ kinds: [1] }], { maxItems: 3 });
		feed.countOnly = even;
		feed.addMany(ten(), 'older');
		// 偶数が 6, 4, 2 の3件残る
		expect(times(feed)).toEqual([7, 6, 5, 4, 3, 2, 1]);
	});

	it('数えるものが上限以内なら外さない', () => {
		const feed = new Feed(() => [{ kinds: [1] }], { maxItems: 5 });
		feed.countOnly = even;
		feed.addMany(ten(), 'older');
		expect(times(feed)).toHaveLength(10);
		expect(feed.trimmedNewer).toBe(false);
	});

	it('新しい方を読んだときは、古い方を外す', () => {
		const feed = new Feed(() => [{ kinds: [1] }], { maxItems: 3 });
		feed.countOnly = even;
		feed.addMany(ten(), 'newer');
		expect(times(feed)).toEqual([10, 9, 8, 7, 6, 5]);
	});

	it('全体にも上限の10倍の上限がある', () => {
		const feed = new Feed(() => [{ kinds: [1] }], { maxItems: 1 });
		feed.countOnly = () => false;
		feed.addMany(Array.from({ length: 15 }, (_, i) => note(15 - i)), 'older');
		expect(feed.items).toHaveLength(10);
	});
});
