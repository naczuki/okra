import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LazyFilter } from 'rx-nostr';
import type { NostrEvent } from './types';

// リレーの代わり：取得は何も返さず、購読は条件と届け先を覚えておく
interface FakeSub {
	filters: LazyFilter[];
	relays?: string[];
	onEvent: (e: NostrEvent) => void;
	closed: boolean;
	updates: number;
}
const subs: FakeSub[] = [];
const fake = vi.hoisted(() => ({ indexRelays: ['wss://index.example'] }));

vi.mock('./client', () => ({
	fetchEvents: async () => [],
	streamEvents: async () => [],
	readRelays: () => [],
	writeRelays: () => [],
	subscribe: (filters: LazyFilter[], onEvent: (e: NostrEvent) => void, opts: { relays?: string[] } = {}) => {
		const sub: FakeSub = { filters, relays: opts.relays, onEvent, closed: false, updates: 0 };
		subs.push(sub);
		return {
			update: (f: LazyFilter[]) => {
				sub.filters = f;
				sub.updates++;
			},
			close: () => {
				sub.closed = true;
			}
		};
	}
}));
vi.mock('../stores/settings.svelte', () => ({ settings: fake }));

const pk = (i: number) => i.toString(16).padStart(64, '0');
const profileEvent = (pubkey: string, created_at: number, name: string): NostrEvent => ({
	id: `${pubkey.slice(0, 32)}${created_at.toString(16).padStart(32, '0')}`,
	pubkey,
	created_at,
	kind: 0,
	tags: [],
	content: JSON.stringify({ display_name: name }),
	sig: ''
});

let cache: typeof import('./cache.svelte');

beforeEach(async () => {
	vi.useFakeTimers();
	// 偽の時計は本物の「今」から始まるので、秒の境目をまたぐと since と期待値が1秒ずれて落ちる。
	// 秒の頭に固定する（購読は150ms後・確かめるのは200ms後で、1秒に届かない）
	vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
	vi.resetModules();
	subs.length = 0;
	fake.indexRelays = ['wss://index.example'];
	cache = await import('./cache.svelte');
});
afterEach(() => {
	vi.useRealTimers();
});

const live = () => subs.filter((s) => !s.closed);
const defaultSub = () => live().find((s) => !s.relays);
const indexSub = () => live().find((s) => s.relays);
const authorsOf = (s: FakeSub | undefined) => (s?.filters ?? []).flatMap((f) => f.authors ?? []);

describe('プロフィールの新着の購読', () => {
	it('問い合わせた人の kind:0 を、既定の読み込みリレーとインデックスリレーで今から先だけ購読する', async () => {
		cache.requestProfile(pk(1));
		cache.requestProfile(pk(2));
		await vi.advanceTimersByTimeAsync(200);
		expect(authorsOf(defaultSub())).toEqual([pk(1), pk(2)]);
		expect(indexSub()?.relays).toEqual(['wss://index.example']);
		expect(authorsOf(indexSub())).toEqual([pk(1), pk(2)]);
		for (const f of defaultSub()!.filters) {
			expect(f.kinds).toEqual([0]);
			expect(f.since).toBe(Math.floor(Date.now() / 1000));
		}
	});

	it('届いた更新は、手元より新しいときだけ反映する', async () => {
		cache.requestProfile(pk(1));
		await vi.advanceTimersByTimeAsync(200);
		cache.putProfileEvent(profileEvent(pk(1), 100, '前の名前'));
		defaultSub()!.onEvent(profileEvent(pk(1), 200, '新しい名前'));
		expect(cache.displayName(pk(1))).toBe('新しい名前');
		indexSub()!.onEvent(profileEvent(pk(1), 150, '古い名前'));
		expect(cache.displayName(pk(1))).toBe('新しい名前');
	});

	it('新しく出てきた人は購読を作り直さずに条件だけ足し、500人を超えたら古い人から外す（1つのフィルタは250人まで）', async () => {
		for (let i = 1; i <= 300; i++) cache.requestProfile(pk(i));
		await vi.advanceTimersByTimeAsync(200);
		for (let i = 301; i <= 600; i++) cache.requestProfile(pk(i));
		await vi.advanceTimersByTimeAsync(200);
		expect(subs.length).toBe(2);
		expect(defaultSub()!.updates).toBe(1);
		const authors = authorsOf(defaultSub());
		expect(authors.length).toBe(500);
		expect(authors[0]).toBe(pk(101));
		expect(authors.at(-1)).toBe(pk(600));
		expect(defaultSub()!.filters.map((f) => f.authors?.length)).toEqual([250, 250]);
	});

	it('再読み込みで取り直した人は、直近の人として購読に残す', async () => {
		for (let i = 1; i <= 500; i++) cache.requestProfile(pk(i));
		await vi.advanceTimersByTimeAsync(200);
		await cache.refreshProfile(pk(1));
		cache.requestProfile(pk(501));
		await vi.advanceTimersByTimeAsync(200);
		const authors = authorsOf(defaultSub());
		expect(authors).toContain(pk(1));
		expect(authors).not.toContain(pk(2));
		expect(authors).toContain(pk(501));
	});

	it('インデックスリレーを設定で変えたら、その購読だけ作り直す。空にしたらやめる', async () => {
		cache.requestProfile(pk(1));
		await vi.advanceTimersByTimeAsync(200);
		const first = indexSub();
		fake.indexRelays = ['wss://other.example'];
		cache.requestProfile(pk(2));
		await vi.advanceTimersByTimeAsync(200);
		expect(first!.closed).toBe(true);
		expect(indexSub()?.relays).toEqual(['wss://other.example']);
		expect(authorsOf(indexSub())).toEqual([pk(1), pk(2)]);
		expect(defaultSub()!.updates).toBe(1);

		fake.indexRelays = [];
		cache.requestProfile(pk(3));
		await vi.advanceTimersByTimeAsync(200);
		expect(indexSub()).toBeUndefined();
		expect(authorsOf(defaultSub())).toEqual([pk(1), pk(2), pk(3)]);
	});
});
