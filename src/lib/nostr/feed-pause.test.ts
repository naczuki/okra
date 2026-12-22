// ほかの画面の下に隠れている間の休止（Feed.pause）：新着の購読だけをやめ、出しているものは残す。
// 戻ったら、休み始めた少し前から聞き直して、あいだの投稿も入れる
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LazyFilter, RelayQuery, RelayReply } from './client';
import type { NostrEvent } from './types';

const MARGIN = 300;
const state = vi.hoisted(() => ({
	asked: 0,
	events: [] as unknown[],
	live: [] as { filters: { since?: unknown }[]; on: (e: unknown) => void }[]
}));

vi.mock('./client', () => ({
	RESUME_MARGIN_SEC: 300,
	readRelays: () => ['wss://r1'],
	relayReachable: () => true,
	subscribe: (filters: LazyFilter[], on: (e: unknown) => void) => {
		const sub = { filters, on };
		state.live.push(sub);
		return { update() {}, close: () => state.live.splice(state.live.indexOf(sub), 1) };
	},
	fetchByRelay: async (queries: RelayQuery[]) => {
		state.asked++;
		const replies = new Map<string, RelayReply>();
		for (const q of queries) replies.set(q.relay, { finished: true, events: [...state.events] as NostrEvent[] });
		return replies;
	}
}));

const { Feed } = await import('./feed.svelte');

const NOW = 1_800_000_000;
const note = (created_at: number): NostrEvent => ({
	id: `${created_at}`.padStart(64, '0'), pubkey: 'a'.repeat(64), created_at, kind: 1, tags: [], content: '', sig: ''
});
const times = (feed: InstanceType<typeof Feed>) => feed.items.map((e) => e.created_at - NOW);

beforeEach(() => {
	vi.useFakeTimers({ now: NOW * 1000 });
	state.asked = 0;
	state.live.length = 0;
	state.events = [note(NOW - 10)];
});
afterEach(() => {
	vi.useRealTimers();
});

describe('Feed.pause', () => {
	it('休んでいる間は購読せず、出しているものは残す。戻ったら休み始めた少し前から聞く', async () => {
		const feed = new Feed(() => [{ kinds: [1] }]);
		await feed.start();
		expect(state.live.length).toBe(1);
		vi.setSystemTime((NOW + 100) * 1000);
		feed.pause(true);
		expect(state.live.length).toBe(0);
		expect(times(feed)).toEqual([-10]);
		vi.setSystemTime((NOW + 5000) * 1000);
		feed.pause(false);
		expect(state.live.map((s) => s.filters)).toEqual([[{ kinds: [1], since: NOW + 100 - MARGIN }]]);
		// 重なって届いたもの（もう出しているもの）は増えない
		state.live[0].on(note(NOW - 10));
		state.live[0].on(note(NOW + 2000));
		expect(times(feed)).toEqual([2000, -10]);
		// 過去分は読み直さない（見ていた場所が動かないように）
		expect(state.asked).toBe(1);
	});

	it('同じことを続けて言われても、購読は1つのまま', async () => {
		const feed = new Feed(() => [{ kinds: [1] }]);
		feed.pause(false);
		await feed.start();
		feed.pause(false);
		expect(state.live.length).toBe(1);
		feed.pause(true);
		feed.pause(true);
		feed.pause(false);
		feed.pause(false);
		expect(state.live.length).toBe(1);
	});

	it('休んでいる間に読み込み始めても購読せず、戻ったときにその時点から聞く', async () => {
		const feed = new Feed(() => [{ kinds: [1] }]);
		feed.pause(true);
		await feed.start();
		expect(times(feed)).toEqual([-10]);
		expect(state.live.length).toBe(0);
		vi.setSystemTime((NOW + 60) * 1000);
		feed.pause(false);
		expect(state.live.map((s) => s.filters[0].since)).toEqual([NOW - MARGIN]);
	});

	it('止めたあと・読み込む前・新着を購読しない画面では、戻っても購読を始めない', async () => {
		const stopped = new Feed(() => [{ kinds: [1] }]);
		await stopped.start();
		stopped.pause(true);
		stopped.stop();
		stopped.pause(false);
		const idle = new Feed(() => [{ kinds: [1] }]);
		idle.pause(true);
		idle.pause(false);
		const search = new Feed(() => [{ kinds: [1] }], { noLive: true });
		await search.start();
		search.pause(true);
		search.pause(false);
		expect(state.live.length).toBe(0);
	});
});
