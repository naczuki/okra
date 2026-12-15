// 条件が変わったときの読み直し（Feed.restartAtTop）：一番上を見ているときだけ読み直し、
// 見ていなければ一番上に戻ったときに読み直す
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RelayQuery, RelayReply } from './client';
import type { NostrEvent } from './types';

const state = vi.hoisted(() => ({ asked: 0, events: [] as NostrEvent[] }));

vi.mock('./client', () => ({
	readRelays: () => ['wss://r1'],
	relayReachable: () => true,
	subscribe: () => ({ update() {}, close() {} }),
	fetchByRelay: async (queries: RelayQuery[]) => {
		state.asked++;
		const replies = new Map<string, RelayReply>();
		for (const q of queries) replies.set(q.relay, { finished: true, events: [...state.events] });
		return replies;
	}
}));

const { Feed } = await import('./feed.svelte');

function note(created_at: number): NostrEvent {
	return { id: `${created_at}`.padStart(64, '0'), pubkey: 'a'.repeat(64), created_at, kind: 1, tags: [], content: '', sig: '' };
}

/** 読み込みを待つ（restart は待たずに呼ばれるので、マイクロタスクを回す） */
const settle = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
	state.asked = 0;
	state.events = [note(100)];
});

describe('Feed.restartAtTop', () => {
	it('一番上を見ていれば、すぐ読み直す', async () => {
		const feed = new Feed(() => [{ kinds: [1] }]);
		await feed.start();
		expect(state.asked).toBe(1);
		state.events = [note(200)];
		feed.restartAtTop();
		await settle();
		expect(state.asked).toBe(2);
		expect(feed.items.map((e) => e.created_at)).toEqual([200]);
	});

	it('一番上を見ていなければ、戻るまで読み直さない', async () => {
		const feed = new Feed(() => [{ kinds: [1] }]);
		await feed.start();
		const holder = {};
		feed.hold(holder, true);
		state.events = [note(200)];
		feed.restartAtTop();
		await settle();
		expect(state.asked).toBe(1);
		expect(feed.items.map((e) => e.created_at)).toEqual([100]);
		feed.hold(holder, false);
		await settle();
		expect(state.asked).toBe(2);
		expect(feed.items.map((e) => e.created_at)).toEqual([200]);
	});

	it('読み込んでいなければ何もしない', async () => {
		const feed = new Feed(() => [{ kinds: [1] }]);
		feed.restartAtTop();
		await settle();
		expect(state.asked).toBe(0);
		expect(feed.started).toBe(false);
	});

	it('止めたら、戻ったときの読み直しも取り消す', async () => {
		const feed = new Feed(() => [{ kinds: [1] }]);
		await feed.start();
		const holder = {};
		feed.hold(holder, true);
		feed.restartAtTop();
		feed.stop();
		feed.hold(holder, false);
		await settle();
		expect(state.asked).toBe(1);
		expect(feed.started).toBe(false);
	});
});

describe('一番上を見ていない間の新着', () => {
	it('表示の上限までは取っておき、戻ったら入れる', async () => {
		const feed = new Feed(() => [{ kinds: [1] }], { maxItems: 5 });
		await feed.start();
		const holder = {};
		feed.hold(holder, true);
		for (let t = 101; t <= 105; t++) feed.add(note(t));
		expect(feed.items.map((e) => e.created_at)).toEqual([100]);
		feed.hold(holder, false);
		await settle();
		expect(state.asked).toBe(1);
		expect(feed.items.map((e) => e.created_at)).toEqual([105, 104, 103, 102, 101]);
	});

	it('上限を超えたら捨てて、戻ったときに読み直す', async () => {
		const feed = new Feed(() => [{ kinds: [1] }], { maxItems: 5 });
		await feed.start();
		const holder = {};
		feed.hold(holder, true);
		for (let t = 101; t <= 120; t++) feed.add(note(t));
		expect(feed.items.map((e) => e.created_at)).toEqual([100]);
		state.events = [note(120), note(119)];
		feed.hold(holder, false);
		await settle();
		expect(state.asked).toBe(2);
		expect(feed.items.map((e) => e.created_at)).toEqual([120, 119]);
	});
});
