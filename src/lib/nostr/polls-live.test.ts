// 投票の新しい回答を待つのは、画面に出ている間だけ（投票に書かれたリレーにつないだままにしない）
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NostrEvent } from './types';

const relay = vi.hoisted(() => ({ open: [] as { ids: string[]; relays: string[] }[], asked: [] as string[] }));

vi.mock('./client', async (original) => ({
	...(await original<typeof import('./client')>()),
	streamEvents: vi.fn(async (f: { '#e': string[] }) => {
		relay.asked.push(f['#e'][0][0]);
		return [];
	}),
	subscribe: vi.fn((f: { '#e': string[] }, _on: unknown, o: { relays: string[] }) => {
		const sub = { ids: f['#e'], relays: o.relays };
		relay.open.push(sub);
		return {
			update: (next: { '#e': string[] }) => (sub.ids = next['#e']),
			close: () => relay.open.splice(relay.open.indexOf(sub), 1)
		};
	})
}));

const { POLL_LINGER_MS, showPoll } = await import('./polls.svelte');

const poll = (c: string, url: string): NostrEvent => ({
	id: c.repeat(64),
	pubkey: 'f'.repeat(64),
	created_at: 1,
	kind: 1068,
	content: 'どれ？',
	tags: [['option', 'a', 'A'], ['option', 'b', 'B'], ['relay', url]],
	sig: ''
});
const watchedIds = () => relay.open.flatMap((s) => s.ids.map((id) => id[0])).sort();
const watchedRelays = () => relay.open.flatMap((s) => s.relays);

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
	await vi.advanceTimersByTimeAsync(POLL_LINGER_MS * 2);
	vi.useRealTimers();
	relay.asked.length = 0;
});

describe('showPoll', () => {
	it('画面から外れて少したったら、待つのをやめて、そのリレーも使わなくなる', async () => {
		const leaveA = showPoll(poll('a', 'wss://a.example'));
		const leaveB = showPoll(poll('b', 'wss://b.example'));
		expect(watchedIds()).toEqual(['a', 'b']);
		leaveA();
		await vi.advanceTimersByTimeAsync(POLL_LINGER_MS - 1000);
		expect(watchedIds()).toEqual(['a', 'b']);
		await vi.advanceTimersByTimeAsync(1000);
		expect(watchedIds()).toEqual(['b']);
		expect(watchedRelays()).toEqual(['wss://b.example']);
		leaveB();
		await vi.advanceTimersByTimeAsync(POLL_LINGER_MS);
		expect(relay.open).toEqual([]);
	});

	it('すぐ戻れば聞き直さず、外れたあとに戻れば、あいだの分を聞き直す', async () => {
		const event = poll('c', 'wss://c.example');
		let leave = showPoll(event);
		await vi.advanceTimersByTimeAsync(10);
		leave();
		await vi.advanceTimersByTimeAsync(5000);
		leave = showPoll(event);
		await vi.advanceTimersByTimeAsync(POLL_LINGER_MS * 2);
		expect(watchedIds()).toEqual(['c']);
		expect(relay.asked).toEqual(['c']);
		leave();
		await vi.advanceTimersByTimeAsync(POLL_LINGER_MS);
		showPoll(event)();
		expect(relay.asked).toEqual(['c', 'c']);
	});

	it('同じ投票が2か所に出ているときは、両方外れるまで待つ（外す関数を2回呼んでも1回と数える）', async () => {
		const event = poll('d', 'wss://d.example');
		const first = showPoll(event);
		const second = showPoll(event);
		first();
		first();
		await vi.advanceTimersByTimeAsync(POLL_LINGER_MS);
		expect(watchedIds()).toEqual(['d']);
		second();
	});
});
