// ID 指定の取得（引用・通知の対象など）を速くする工夫を確かめる：
// タイムラインが持っているものを使う・自分の投稿は自分の書き込みリレーにも最初から聞く・
// 届いた分から入れる・2回目はもう聞いたリレーに聞き直さない・リレーリストを覚えておく
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NostrEvent } from './types';

interface Call {
	filter: { ids?: string[]; kinds?: number[]; authors?: string[] };
	relays?: string[];
	withDefault?: boolean;
	done?: (received: ReadonlyMap<string, NostrEvent>) => boolean;
}

const ME = 'a'.repeat(64);
const YOU = 'b'.repeat(64);

const fake = vi.hoisted(() => ({
	streams: [] as Call[],
	fetches: [] as Call[],
	/** リレーごとに持っているイベント（streamEvents の返事） */
	held: new Map<string, NostrEvent[]>(),
	/** kind:10002 の問い合わせの返事 */
	relayLists: [] as NostrEvent[],
	read: ['wss://read.example'],
	write: ['wss://mywrite.example'],
	pubkey: null as string | null
}));

vi.mock('./client', () => ({
	fetchEvents: async (filter: Call['filter'], opts: Omit<Call, 'filter'> = {}) => {
		fake.fetches.push({ filter, ...opts });
		return filter.kinds?.includes(10002) ? fake.relayLists : [];
	},
	streamEvents: async (
		filter: Call['filter'],
		onBatch: (events: NostrEvent[]) => void,
		opts: Omit<Call, 'filter'> = {}
	) => {
		fake.streams.push({ filter, ...opts });
		const relays = [...(opts.relays ?? []), ...(opts.withDefault || !opts.relays?.length ? fake.read : [])];
		const found = relays
			.flatMap((r) => fake.held.get(r) ?? [])
			.filter((e) => filter.ids?.includes(e.id));
		const unique = [...new Map(found.map((e) => [e.id, e])).values()];
		if (unique.length) onBatch(unique);
		return unique;
	},
	// プロフィールの取得（ここでは確かめない）
	streamEventsWithStats: async () => ({ events: [], stats: new Map(), timedOut: false, unanswered: [] }),
	readRelays: () => fake.read,
	writeRelays: () => fake.write,
	subscribe: () => ({ update() {}, close() {} })
}));
vi.mock('../stores/settings.svelte', () => ({ settings: { indexRelays: ['wss://index.example'], searchRelays: [], fallbackRelays: [] } }));
vi.mock('../stores/auth.svelte', () => ({
	auth: {
		get pubkey() {
			return fake.pubkey;
		}
	}
}));

const id = (i: number) => i.toString(16).padStart(64, '0');
const note = (i: number, pubkey = ME): NostrEvent => ({
	id: id(i),
	pubkey,
	created_at: i,
	kind: 1,
	tags: [],
	content: `${i}`,
	sig: ''
});
const relayList = (pubkey: string, relays: [string, string?][]): NostrEvent => ({
	id: `${pubkey.slice(0, 60)}1000`,
	pubkey,
	created_at: 1000,
	kind: 10002,
	tags: relays.map(([url, mode]) => (mode ? ['r', url, mode] : ['r', url])),
	content: '',
	sig: ''
});

let cache: typeof import('./cache.svelte');

beforeEach(async () => {
	vi.useFakeTimers();
	vi.resetModules();
	fake.streams = [];
	fake.fetches = [];
	fake.held = new Map();
	fake.relayLists = [];
	fake.pubkey = ME;
	cache = await import('./cache.svelte');
});

describe('ID 指定の取得', () => {
	it('タイムラインなどが持っているものは、リレーに聞かずにそれを使う', async () => {
		const held = note(1);
		const remove = cache.addEventSource((i) => (i === held.id ? held : undefined));
		cache.requestEvent(held.id);
		expect(cache.eventCache.get(held.id)).toBe(held);
		await vi.runAllTimersAsync();
		expect(fake.streams).toHaveLength(0);

		// 外したあとは持っていないので、リレーに聞く
		remove();
		cache.requestEvent(id(2));
		await vi.runAllTimersAsync();
		expect(fake.streams).toHaveLength(1);
	});

	it('自分の投稿は、自分の書き込みリレーにも最初から一緒に聞く', async () => {
		cache.requestEvent(id(1), [], ME);
		await vi.runAllTimersAsync();
		expect(fake.streams[0].relays).toEqual(['wss://mywrite.example']);
		expect(fake.streams[0].withDefault).toBe(true);
		// 見つからなくても、自分のリレーリストを引き直したり、同じリレーに聞き直したりしない
		expect(fake.fetches).toHaveLength(0);
		expect(fake.streams).toHaveLength(1);
		expect(cache.missingEvents.has(id(1))).toBe(true);
	});

	it('ほかの人の投稿には、自分の書き込みリレーを足さない', async () => {
		cache.requestEvent(id(1), ['wss://hint.example'], YOU);
		await vi.runAllTimersAsync();
		expect(fake.streams[0].relays).toEqual(['wss://hint.example']);
	});

	it('探していた ID が全部届いたら終えてよい（done）', async () => {
		fake.held.set('wss://read.example', [note(1, YOU)]);
		cache.requestEvent(id(1), [], YOU);
		cache.requestEvent(id(2), [], YOU);
		await vi.runAllTimersAsync();
		const done = fake.streams[0].done!;
		expect(done(new Map([[id(1), note(1, YOU)]]))).toBe(false);
		expect(done(new Map([[id(1), note(1, YOU)], [id(2), note(2, YOU)]]))).toBe(true);
		expect(cache.eventCache.has(id(1))).toBe(true);
	});

	it('見つからなければ作者の書き込みリレーのうち、まだ聞いていないところに聞く', async () => {
		fake.relayLists = [
			relayList(YOU, [
				['wss://read.example'],
				['wss://hint.example', 'write'],
				['wss://yours.example', 'write'],
				['wss://inbox.example', 'read']
			])
		];
		fake.held.set('wss://yours.example', [note(1, YOU)]);
		cache.requestEvent(id(1), ['wss://hint.example'], YOU);
		await vi.runAllTimersAsync();
		expect(fake.streams).toHaveLength(2);
		expect(fake.streams[1].relays).toEqual(['wss://yours.example']);
		expect(cache.eventCache.has(id(1))).toBe(true);
		expect(cache.missingEvents.has(id(1))).toBe(false);
	});

	it('人ごとのリレーリストは一度調べたら覚えておく（宛先の読み込みリレーでも使い回す）', async () => {
		fake.relayLists = [relayList(YOU, [['wss://yours.example', 'write'], ['wss://inbox.example', 'read']])];
		cache.requestEvent(id(1), [], YOU);
		await vi.runAllTimersAsync();
		expect(fake.fetches.filter((c) => c.filter.kinds?.includes(10002))).toHaveLength(1);

		cache.requestEvent(id(2), [], YOU);
		await vi.runAllTimersAsync();
		expect(await cache.inboxRelays([YOU])).toEqual(['wss://inbox.example']);
		expect(fake.fetches.filter((c) => c.filter.kinds?.includes(10002))).toHaveLength(1);
	});
});
