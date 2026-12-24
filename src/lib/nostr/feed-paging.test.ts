import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isFiltered, type LazyFilter } from 'rx-nostr';
import type { RelayQuery, RelayReply } from './client';
import type { NostrEvent } from './types';

// リレーの代わり：リレーごとに持っている投稿を決めておき、NIP-01 どおり「条件に合う新しい順に limit 件」を返す
const world = new Map<string, NostrEvent[]>();
const down = new Set<string>();
/** 遅いリレー：until つきの問い合わせには、この件数だけ返して返事を終えない（時間切れ） */
const slow = new Map<string, number>();
/** リレーごとに、同じ投稿を何回返したか（読んである分を取り直していないかを見る） */
const served = new Map<string, Map<string, number>>();

function answer(relay: string, filters: LazyFilter[]): NostrEvent[] {
	const events = world.get(relay) ?? [];
	const out = new Map<string, NostrEvent>();
	for (const f of filters) {
		// authors は NIP-01 のとおり完全一致で、先に Set で絞る。rx-nostr の isFiltered は authors を前方一致で
		// 1人ずつ調べるので、先頭に 0 が長く続くテスト用の公開鍵（pk()）だと1件ごとに長い比較を数百回することになり、
		// 「フォローが多くて…」のテストが 5 秒を超えて CI で落ちていた（時間の 98% がここだった）
		const { limit, authors, ...rest } = f;
		const authorSet = authors ? new Set(authors) : undefined;
		events
			.filter((e) => (!authorSet || authorSet.has(e.pubkey)) && isFiltered(e, rest as never))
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
		queries: RelayQuery[],
		opts: { onBatch?: (b: { relay: string; event: NostrEvent }[]) => void } = {}
	) => {
		const replies = new Map<string, RelayReply>();
		for (const q of queries) {
			if (down.has(q.relay)) continue;
			const cut = q.filters.some((f) => f.until !== undefined) ? slow.get(q.relay) : undefined;
			const events = answer(q.relay, q.filters).slice(0, cut ?? Infinity);
			const count = served.get(q.relay) ?? new Map<string, number>();
			for (const e of events) count.set(e.id, (count.get(e.id) ?? 0) + 1);
			served.set(q.relay, count);
			if (cut !== undefined && events.length === 0) continue;
			replies.set(q.relay, { finished: cut === undefined, events });
			opts.onBatch?.(events.map((event) => ({ relay: q.relay, event })));
		}
		return replies;
	}
}));

const { Feed, chunkAuthors } = await import('./feed.svelte');

let seed = 1;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
let n = 0;
function note(created_at: number, pubkey: string): NostrEvent {
	n++;
	return { id: n.toString(16).padStart(64, '0'), pubkey, created_at, kind: 1, tags: [], content: '', sig: '' };
}
const pk = (i: number) => i.toString(16).padStart(64, '0');

/** 24時間分の投稿を作り、リレーごとに持っている割合で配る */
function makeWorld(relays: [string, number][], authors: { pubkey: string; perHour: number }[]) {
	const all: NostrEvent[] = [];
	const NOW = 1_800_000_000;
	for (const a of authors) {
		for (let i = 0; i < Math.round(a.perHour * 24); i++) {
			const e = note(NOW - Math.floor(rand() * 24 * 3600), a.pubkey);
			all.push(e);
			const on = relays.filter(([, share]) => rand() < share).map(([url]) => url);
			for (const url of on.length ? on : [relays[0][0]]) world.get(url)!.push(e);
		}
	}
	return all;
}

function setup(relays: [string, number][]) {
	world.clear();
	down.clear();
	slow.clear();
	served.clear();
	seed = 1;
	for (const [url] of relays) world.set(url, []);
}

/** 表示している一番古い時刻より新しい投稿が、全部表示されているか */
function missing(all: NostrEvent[], items: NostrEvent[]) {
	const oldest = Math.min(...items.map((e) => e.created_at));
	const shown = new Set(items.map((e) => e.id));
	return all.filter((e) => e.created_at >= oldest && !shown.has(e.id));
}

describe('Feed：古い方へ読み進めても途中が抜けない', () => {
	const RELAYS: [string, number][] = [
		['wss://r1', 0.9],
		['wss://r2', 0.6],
		['wss://r3', 0.3],
		['wss://r4', 0.05]
	];

	beforeEach(() => setup(RELAYS));

	it('持っている量がリレーごとに違っても、表示している範囲に抜けが無い', async () => {
		const authors = Array.from({ length: 200 }, (_, i) => ({ pubkey: pk(i + 1), perHour: 0.5 }));
		const all = makeWorld(RELAYS, authors);
		const feed = new Feed(() => chunkAuthors(authors.map((a) => a.pubkey), { kinds: [1] }), { maxItems: 10_000 });
		await feed.start();
		expect(feed.items.length).toBeGreaterThan(0);
		expect(missing(all, feed.items)).toEqual([]);
		for (let i = 0; i < 5; i++) {
			const before = feed.items.length;
			await feed.loadMore();
			expect(feed.items.length).toBeGreaterThan(before);
			expect(missing(all, feed.items)).toEqual([]);
		}
	});

	it('フォローが多くて authors を分けても、抜けが無い（よく書く人とたまに書く人）', async () => {
		const busy = Array.from({ length: 300 }, (_, i) => ({ pubkey: pk(i + 1), perHour: 1 }));
		const quiet = Array.from({ length: 200 }, (_, i) => ({ pubkey: pk(i + 1001), perHour: 0.1 }));
		setup([
			['wss://r1', 1],
			['wss://r2', 1]
		]);
		const all = makeWorld(
			[
				['wss://r1', 1],
				['wss://r2', 1]
			],
			[...busy, ...quiet]
		);
		const pubkeys = [...busy, ...quiet].map((a) => a.pubkey);
		const feed = new Feed(() => chunkAuthors(pubkeys, { kinds: [1] }), { maxItems: 10_000 });
		await feed.start();
		expect(missing(all, feed.items)).toEqual([]);
		for (let i = 0; i < 5; i++) await feed.loadMore();
		expect(missing(all, feed.items)).toEqual([]);
	});

	it('読んである分は同じリレーから取り直さない（境目の秒を除く）', async () => {
		const authors = Array.from({ length: 200 }, (_, i) => ({ pubkey: pk(i + 1), perHour: 0.5 }));
		makeWorld(RELAYS, authors);
		const feed = new Feed(() => [{ kinds: [1], authors: authors.map((a) => a.pubkey) }], { maxItems: 10_000 });
		await feed.start();
		for (let i = 0; i < 5; i++) await feed.loadMore();
		for (const counts of served.values()) {
			const twice = [...counts.values()].filter((c) => c > 1).length;
			expect(twice).toBeLessThanOrEqual(10);
		}
	});

	it('全部読み切ったら「ここまで」', async () => {
		setup([['wss://r1', 1]]);
		world.get('wss://r1')!.push(note(100, pk(1)), note(90, pk(1)));
		const feed = new Feed(() => [{ kinds: [1] }]);
		await feed.start();
		expect(feed.items.map((e) => e.created_at)).toEqual([100, 90]);
		expect(feed.exhausted).toBe(true);
	});

	it('どのリレーからも返事が無くても「ここまで」にしない。つながったら続きを読める', async () => {
		setup([['wss://r1', 1]]);
		world.get('wss://r1')!.push(note(100, pk(1)));
		down.add('wss://r1');
		const feed = new Feed(() => [{ kinds: [1] }]);
		await feed.start();
		expect(feed.items).toEqual([]);
		expect(feed.exhausted).toBe(false);
		down.clear();
		await feed.loadMore();
		expect(feed.items.map((e) => e.created_at)).toEqual([100]);
		expect(feed.exhausted).toBe(true);
	});

	it('つながらないリレーがあっても、ほかのリレーで読み進める', async () => {
		const authors = Array.from({ length: 100 }, (_, i) => ({ pubkey: pk(i + 1), perHour: 0.5 }));
		makeWorld(RELAYS, authors);
		down.add('wss://r2');
		const feed = new Feed(() => [{ kinds: [1], authors: authors.map((a) => a.pubkey) }], { maxItems: 10_000 });
		await feed.start();
		const before = feed.items.length;
		await feed.loadMore();
		expect(feed.items.length).toBeGreaterThan(before);
	});

	it('続きの返事が途中で切れるリレーがあっても、「もっと見る」1回で1件ずつにならない', async () => {
		setup([
			['wss://r1', 1],
			['wss://r2', 1],
			['wss://slow', 1]
		]);
		const all: NostrEvent[] = [];
		for (let t = 1; t <= 200; t++) all.push(note(t, pk(1)));
		for (const r of world.values()) r.push(...all);
		// 最初は全部返すが、続きは前の境目の1件と次の1件だけ届いて時間切れになる
		slow.set('wss://slow', 2);
		const feed = new Feed(() => [{ kinds: [1] }], { maxItems: 10_000 });
		await feed.start();
		expect(feed.items).toHaveLength(40);
		await feed.loadMore();
		// 目安（20件）以上進む（前は 41 件で止まった）
		expect(feed.items.length).toBeGreaterThanOrEqual(60);
		expect(missing(all, feed.items)).toEqual([]);
		// 何度押しても進み、最後まで読める
		for (let i = 0; i < 10 && !feed.exhausted; i++) await feed.loadMore();
		expect(feed.items).toHaveLength(200);
		expect(feed.exhausted).toBe(true);
	});

	it('新着で上限を超えて古い方を外したら、外したところから読み直す', async () => {
		setup([['wss://r1', 1]]);
		const r1 = world.get('wss://r1')!;
		for (let t = 1; t <= 50; t++) r1.push(note(t, pk(1)));
		const feed = new Feed(() => [{ kinds: [1] }], { pageSize: 5, maxItems: 5 });
		await feed.start();
		expect(feed.items.map((e) => e.created_at)).toEqual([50, 49, 48, 47, 46]);
		feed.add(note(51, pk(1)));
		feed.add(note(52, pk(1)));
		expect(feed.items.map((e) => e.created_at)).toEqual([52, 51, 50, 49, 48]);
		await feed.loadMore();
		// 外した 47・46 も抜けずに読み直す（上限を超えた新しい方は外れる）
		expect(feed.items.map((e) => e.created_at)).toEqual([48, 47, 46, 45, 44]);
		expect(feed.trimmedNewer).toBe(true);
	});

	it('一度に上限より多く読んでも、読んでいたあたりの投稿は外さない', async () => {
		setup([['wss://r1', 1]]);
		const r1 = world.get('wss://r1')!;
		for (let t = 1; t <= 1000; t++) r1.push(note(t, pk(1)));
		const feed = new Feed(() => [{ kinds: [1] }], { pageSize: 150, maxItems: 100 });
		await feed.start();
		const reading = feed.items.at(-1)!;
		await feed.loadMore();
		// 上限は超えるが、読んでいた投稿とその手前は残る
		expect(feed.trimmedNewer).toBe(true);
		expect(feed.items.indexOf(reading)).toBe(19);
		// 次に読んだときに、その分も外す（増え続けない）
		const count = feed.items.length;
		await feed.loadMore();
		expect(feed.items.length).toBeLessThanOrEqual(count);
	});

	it('新しい方を外している間は新着を差し込まず、読み直すと最新から出す', async () => {
		setup([['wss://r1', 1]]);
		const r1 = world.get('wss://r1')!;
		for (let t = 1; t <= 50; t++) r1.push(note(t, pk(1)));
		const feed = new Feed(() => [{ kinds: [1] }], { pageSize: 5, maxItems: 5 });
		await feed.start();
		await feed.loadMore();
		expect(feed.trimmedNewer).toBe(true);
		const before = feed.items.map((e) => e.created_at);
		// つなぎ直しで送り直された前のもの（50）も、新着（60）も差し込まない
		feed.add(r1.find((e) => e.created_at === 50)!);
		const fresh = note(60, pk(1));
		r1.push(fresh);
		feed.add(fresh);
		expect(feed.items.map((e) => e.created_at)).toEqual(before);
		// ↑ で一番上に戻ると読み直す
		await feed.restart();
		expect(feed.trimmedNewer).toBe(false);
		expect(feed.items.map((e) => e.created_at)).toEqual([60, 50, 49, 48, 47]);
	});

	it('まばらなタイムライン（sparse）は、最初から目安の件数まで続けて遡る', async () => {
		setup([['wss://r1', 1]]);
		const r1 = world.get('wss://r1')!;
		// 10件に1件だけ取り込む（メディアのある投稿のような、手元で絞るもの）
		const all: NostrEvent[] = [];
		for (let t = 1; t <= 1000; t++) all.push(note(t, pk(1)));
		r1.push(...all);
		const picked = new Set(all.filter((e) => e.created_at % 10 === 0).map((e) => e.id));
		const accept = (e: NostrEvent) => picked.has(e.id);

		const plain = new Feed(() => [{ kinds: [1] }], { accept, pageSize: 50 });
		await plain.start();
		expect(plain.items.length).toBe(5);

		const sparse = new Feed(() => [{ kinds: [1] }], { accept, pageSize: 50, sparse: true });
		await sparse.start();
		// 目安（20件）に届くまで、4回まで続けて問い合わせる
		expect(sparse.items.length).toBe(20);
		expect(sparse.loading).toBe(false);
		expect(missing(all.filter(accept), sparse.items)).toEqual([]);
		await sparse.loadMore();
		expect(sparse.items.length).toBe(40);
		expect(missing(all.filter(accept), sparse.items)).toEqual([]);
	});

	it('まばらなタイムラインでも、取り切ったら止まる', async () => {
		setup([['wss://r1', 1]]);
		for (let t = 1; t <= 30; t++) world.get('wss://r1')!.push(note(t, pk(1)));
		const feed = new Feed(() => [{ kinds: [1] }], {
			accept: (e) => e.created_at === 3,
			pageSize: 10,
			sparse: true
		});
		await feed.start();
		expect(feed.items.map((e) => e.created_at)).toEqual([3]);
		expect(feed.exhausted).toBe(true);
	});

	it('返信・コメント（noPaging）は届いたものを全部出す', async () => {
		setup([
			['wss://r1', 1],
			['wss://r2', 1]
		]);
		for (let t = 91; t <= 100; t++) world.get('wss://r1')!.push(note(t, pk(1)));
		world.get('wss://r2')!.push(note(10, pk(2)));
		const feed = new Feed(() => [{ kinds: [1] }], { pageSize: 5, noPaging: true });
		await feed.start();
		expect(feed.items.map((e) => e.created_at)).toEqual([100, 99, 98, 97, 96, 10]);
	});
});
