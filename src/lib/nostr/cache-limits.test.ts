// 手元のキャッシュ（cache.svelte.ts）に件数の上限があり、上限で消えたものはもう一度取りに行けるかを確かめる
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NostrEvent } from './types';

const fetched = vi.hoisted(() => ({ filters: [] as unknown[] }));

vi.mock('./client', () => ({
	fetchEvents: async (filter: unknown) => {
		fetched.filters.push(filter);
		return [];
	},
	streamEvents: async (filter: unknown) => {
		fetched.filters.push(filter);
		return [];
	},
	streamEventsWithStats: async (filter: unknown) => {
		fetched.filters.push(filter);
		return { events: [], stats: new Map(), timedOut: false, unanswered: [] };
	},
	onRelayConnected: () => {},
	readRelays: () => [],
	writeRelays: () => [],
	subscribe: () => ({ update() {}, close() {} })
}));
vi.mock('../stores/settings.svelte', () => ({ settings: { indexRelays: [], searchRelays: [], fallbackRelays: [] } }));

const id = (i: number) => i.toString(16).padStart(64, '0');
const note = (i: number): NostrEvent => ({
	id: id(i),
	pubkey: 'a'.repeat(64),
	created_at: i,
	kind: 1,
	tags: [],
	content: `${i}`,
	sig: ''
});
const profile = (i: number): NostrEvent => ({ ...note(i), pubkey: id(i), kind: 0, content: '{"name":"x"}' });

let cache: typeof import('./cache.svelte');

beforeEach(async () => {
	vi.useFakeTimers();
	vi.resetModules();
	fetched.filters = [];
	cache = await import('./cache.svelte');
});

describe('キャッシュの上限', () => {
	it('イベントは 5000 件までで、古く入れたものから消える', () => {
		for (let i = 1; i <= 5003; i++) cache.putEvent(note(i));
		expect(cache.eventCache.size).toBe(5000);
		expect(cache.eventCache.has(id(1))).toBe(false);
		expect(cache.eventCache.has(id(3))).toBe(false);
		expect(cache.eventCache.has(id(4))).toBe(true);
		expect(cache.eventCache.has(id(5003))).toBe(true);
	});

	it('上限で消えたイベントは、もう一度問い合わせる', async () => {
		cache.requestEvent(id(1));
		await vi.advanceTimersByTimeAsync(1000);
		expect(fetched.filters).toHaveLength(1);
		cache.putEvent(note(1));
		for (let i = 2; i <= 5001; i++) cache.putEvent(note(i));
		expect(cache.eventCache.has(id(1))).toBe(false);
		cache.requestEvent(id(1));
		await vi.advanceTimersByTimeAsync(1000);
		expect(fetched.filters).toHaveLength(2);
	});

	it('プロフィールも 5000 人までで、消えた人はもう一度問い合わせる', async () => {
		cache.requestProfile(id(1));
		await vi.runAllTimersAsync();
		const before = fetched.filters.length;
		for (let i = 1; i <= 5001; i++) cache.putProfileEvent(profile(i));
		expect(cache.profiles.size).toBe(5000);
		expect(cache.profiles.has(id(1))).toBe(false);
		expect(cache.profileEvent(id(1))).toBeUndefined();
		cache.requestProfile(id(1));
		await vi.runAllTimersAsync();
		expect(fetched.filters.length).toBeGreaterThan(before);
	});
});
