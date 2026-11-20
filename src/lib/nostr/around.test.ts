// 前後のタイムライン：リレーを差し替えて、新しい方・古い方とも途中が抜けずに読めるかを確かめる
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isFiltered, type LazyFilter } from 'rx-nostr';
import type { RelayQuery, RelayReply } from './client';
import type { NostrEvent } from './types';

// リレーの代わり：リレーごとに持っている投稿を決めておき、NIP-01 どおり「条件に合う新しい順に limit 件」を返す
const world = new Map<string, NostrEvent[]>();
const down = new Set<string>();
let queries = 0;

function answer(relay: string, filters: LazyFilter[]): NostrEvent[] {
	const events = world.get(relay) ?? [];
	const out = new Map<string, NostrEvent>();
	for (const f of filters) {
		const { limit, ...rest } = f;
		events
			.filter((e) => isFiltered(e, rest as never))
			.sort((a, b) => b.created_at - a.created_at)
			.slice(0, limit ?? Infinity)
			.forEach((e) => out.set(e.id, e));
	}
	return [...out.values()];
}

vi.mock('./client', () => ({
	readRelays: () => [...world.keys()],
	relayReachable: (url: string) => !down.has(url),
	subscribe: () => ({ update() {}, close() {} }),
	fetchByRelay: async (
		qs: RelayQuery[],
		opts: { onBatch?: (b: { relay: string; event: NostrEvent }[]) => void } = {}
	) => {
		const replies = new Map<string, RelayReply>();
		for (const q of qs) {
			if (down.has(q.relay)) continue;
			queries++;
			const events = answer(q.relay, q.filters);
			replies.set(q.relay, { finished: true, events });
			opts.onBatch?.(events.map((event) => ({ relay: q.relay, event })));
		}
		return replies;
	}
}));

// タイムラインの条件は、ここでは「kind:1 全部」で足りる
vi.mock('./feeds.svelte', () => ({
	homeFilters: () => [{ kinds: [1] }],
	globalFilters: () => [{ kinds: [1] }],
	listFilters: () => null,
	profileFilters: (pubkey: string) => [{ kinds: [1], authors: [pubkey] }],
	channelFilters: (id: string) => [{ kinds: [42], '#e': [id] }],
	isChannelPost: () => true
}));
vi.mock('./channels.svelte', () => ({ channels: new Map() }));

const { AroundTimeline, DEFAULT_SPAN, MIN_SPAN, estimateSpan, nextSpan, timelineSpec } = await import(
	'./around.svelte'
);

const NOW = 1_800_000_000;
let n = 0;
function note(created_at: number, pubkey = 'a'.repeat(64)): NostrEvent {
	n++;
	return { id: n.toString(16).padStart(64, '0'), pubkey, created_at, kind: 1, tags: [], content: '', sig: '' };
}

let seed = 1;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

function setup(relays: string[]) {
	world.clear();
	down.clear();
	queries = 0;
	seed = 1;
	for (const url of relays) world.set(url, []);
}

/** 投稿を作り、リレーごとに持っている割合で配る */
function spread(times: number[], shares: [string, number][]): NostrEvent[] {
	const all = times.map((t) => note(t));
	for (const e of all) {
		const on = shares.filter(([, share]) => rand() < share).map(([url]) => url);
		for (const url of on.length ? on : [shares[0][0]]) world.get(url)!.push(e);
	}
	return all;
}

beforeEach(() => {
	vi.spyOn(Date, 'now').mockReturnValue(NOW * 1000);
});
afterEach(() => {
	vi.restoreAllMocks();
});

describe('窓の幅', () => {
	it('古い方の新しい40件が何秒分だったかで決める', () => {
		const at = 10_000;
		const older = Array.from({ length: 50 }, (_, i) => note(at - i * 30));
		expect(estimateSpan(at, older)).toBe(39 * 30);
	});
	it('少なくて決められなければ既定の幅、短すぎれば下限', () => {
		expect(estimateSpan(10_000, [note(9_000)])).toBe(DEFAULT_SPAN);
		expect(estimateSpan(10_000, Array.from({ length: 40 }, () => note(10_000)))).toBe(MIN_SPAN);
	});
	it('少なければ広げ、多ければ狭める', () => {
		expect(nextSpan(600, 0)).toBe(1200);
		expect(nextSpan(600, 20)).toBe(600);
		expect(nextSpan(600, 100)).toBe(300);
	});
});

describe('前後のタイムライン', () => {
	const RELAYS: [string, number][] = [
		['wss://big', 0.95],
		['wss://mid', 0.5],
		['wss://small', 0.1]
	];

	async function readAll(tl: InstanceType<typeof AroundTimeline>) {
		await tl.start();
		for (let i = 0; i < 50 && !tl.newerDone && !tl.newerFailed; i++) await tl.loadNewer();
	}

	it('新しい方を、抜けなく今まで読める（古い方は until 以前だけ）', async () => {
		setup(RELAYS.map(([u]) => u));
		// 2日分。だいたい2分に1件
		const times = Array.from({ length: 1440 }, () => NOW - Math.floor(rand() * 2 * 86_400));
		const all = spread(times, RELAYS);
		const at = NOW - 86_400;
		const tl = new AroundTimeline(timelineSpec({ type: 'global', relays: [] })!, at);
		await tl.start();
		expect(tl.older.items.length).toBeGreaterThan(0);
		expect(tl.older.items.every((e) => e.created_at <= at)).toBe(true);
		expect(tl.newer.length).toBeGreaterThan(0);
		// 読めた新しい方の一番新しいところまで、抜けが無い
		const top = Math.max(...tl.newer.map((e) => e.created_at));
		const expected = all.filter((e) => e.created_at > at && e.created_at <= top);
		expect(new Set(tl.newer.map((e) => e.id))).toEqual(new Set(expected.map((e) => e.id)));

		for (let i = 0; i < 100 && !tl.newerDone; i++) await tl.loadNewer();
		expect(tl.newerDone).toBe(true);
		const after = all.filter((e) => e.created_at > at);
		expect(tl.newer.map((e) => e.id).sort()).toEqual(after.map((e) => e.id).sort());
		// 新しい順に並んでいる
		expect(tl.newer.map((e) => e.created_at)).toEqual([...tl.newer.map((e) => e.created_at)].sort((a, b) => b - a));
	});

	it('途中に投稿の多い時間があっても、窓を狭めて抜けなく読む', async () => {
		setup(RELAYS.map(([u]) => u));
		const at = NOW - 86_400;
		// まばらな投稿＋ at の30分後に1分間で600件
		const sparse = Array.from({ length: 200 }, () => NOW - Math.floor(rand() * 2 * 86_400));
		const burst = Array.from({ length: 600 }, (_, i) => at + 1800 + (i % 60));
		const all = spread([...sparse, ...burst], RELAYS);
		const tl = new AroundTimeline(timelineSpec({ type: 'home' })!, at);
		await readAll(tl);
		expect(tl.newerDone).toBe(true);
		const after = all.filter((e) => e.created_at > at);
		expect(tl.newer.map((e) => e.id).sort()).toEqual(after.map((e) => e.id).sort());
	});

	it('投稿が少なくても、窓を広げて今まで進む', async () => {
		setup(['wss://a']);
		const at = NOW - 20 * 86_400;
		const all = spread([at - 100, at, at + 5 * 86_400, NOW - 10], [['wss://a', 1]]);
		const tl = new AroundTimeline(timelineSpec({ type: 'home' })!, at);
		await readAll(tl);
		expect(tl.newerDone).toBe(true);
		expect(tl.newer.map((e) => e.id)).toEqual([all[3].id, all[2].id]);
		expect(tl.older.items.map((e) => e.id)).toEqual([all[1].id, all[0].id]);
		expect(queries).toBeLessThan(40);
	});

	it('どのリレーからも返事が無ければ、読めなかったことにする', async () => {
		setup(['wss://a']);
		spread([NOW - 100], [['wss://a', 1]]);
		down.add('wss://a');
		const tl = new AroundTimeline(timelineSpec({ type: 'home' })!, NOW - 1000);
		await tl.start();
		expect(tl.newerFailed).toBe(true);
		expect(tl.newer).toEqual([]);
	});
});
