// ▽ の一覧（リアクション・リポスト・引用・zap）を、届いた分から出すか、
// 打ち切った（返事の無いリレーがあった）ときに次に開いたら取り直すか、を確かめる
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NostrEvent } from './types';

/** 問い合わせ1回分：届いたことにする（push）と、終わらせる（finish）を外から操作する */
interface Pending {
	filters: unknown;
	timeout?: number;
	push(events: NostrEvent[]): void;
	finish(opts?: {
		timedOut?: boolean;
		stats?: Map<string, { count: number; oldest: number }>;
		/** 返事（EOSE）の無かったリレー */
		unanswered?: string[];
	}): void;
}
const relay = vi.hoisted(() => ({ calls: [] as Pending[], byRelay: [] as ByRelayCall[] }));

/** リレーごとの問い合わせ1回分（リアクション）。リレーごとに届けて、返事を終えたかを決めて終わらせる */
interface ByRelayCall {
	queries: { relay: string; filters: Record<string, unknown>[] }[];
	timeout?: number;
	push(relay: string, events: NostrEvent[]): void;
	finish(finishedRelays: string[]): void;
}

vi.mock('./client', () => ({
	fetchEvents: vi.fn(async () => []),
	fetchLatest: vi.fn(async () => undefined),
	signEvent: vi.fn(),
	publish: vi.fn(),
	relayHint: () => '',
	seenRelays: () => [],
	subscribe: () => ({ update() {}, close() {} }),
	readRelays: () => ['wss://a.test', 'wss://b.test'],
	relayReachable: () => true,
	fetchByRelay: (
		queries: ByRelayCall['queries'],
		opts: { timeout?: number; onBatch?: (batch: { relay: string; event: NostrEvent }[]) => void }
	) =>
		new Promise((resolve) => {
			const got = new Map<string, NostrEvent[]>();
			relay.byRelay.push({
				queries,
				timeout: opts.timeout,
				push(r, events) {
					got.set(r, [...(got.get(r) ?? []), ...events]);
					opts.onBatch?.(events.map((event) => ({ relay: r, event })));
				},
				finish(finishedRelays) {
					const replies = new Map();
					for (const q of queries) {
						replies.set(q.relay, { finished: finishedRelays.includes(q.relay), events: got.get(q.relay) ?? [] });
					}
					resolve(replies);
				}
			});
		}),
	streamEventsWithStats: (filters: unknown, onBatch: (events: NostrEvent[]) => void, opts: { timeout?: number }) =>
		new Promise((resolve) => {
			const all: NostrEvent[] = [];
			relay.calls.push({
				filters,
				timeout: opts?.timeout,
				push(events) {
					all.push(...events);
					onBatch(events);
				},
				finish({ timedOut = false, stats = new Map(), unanswered = [] } = {}) {
					resolve({ events: all, stats, timedOut, unanswered });
				}
			});
		})
}));
vi.mock('../stores/settings.svelte', () => ({ settings: { indexRelays: [], searchRelays: [] } }));

const r = await import('./reactions.svelte');
const z = await import('./zaps.svelte');

let n = 0;
function ev(partial: Partial<NostrEvent>): NostrEvent {
	n++;
	return {
		id: n.toString(16).padStart(64, '0'),
		pubkey: 'b'.repeat(64),
		created_at: 100 + n,
		kind: 1,
		tags: [],
		content: '',
		sig: '',
		...partial
	};
}
const last = () => relay.calls.at(-1)!;

beforeEach(() => {
	relay.calls = [];
	relay.byRelay = [];
});

describe('リポスト', () => {
	it('届いた分から一覧に出し、取り終えたら「取り終えた」にする', async () => {
		const target = ev({});
		const p = r.loadReposts(target);
		expect(last().timeout).toBe(r.SUMMARY_TIMEOUT);
		const a = ev({ kind: 6, created_at: 10, tags: [['e', target.id]] });
		last().push([a]);
		expect(r.reposts.get(target.id)?.map((e) => e.id)).toEqual([a.id]);
		expect(r.repostsLoaded.has(target.id)).toBe(false);
		const b = ev({ kind: 6, created_at: 20, tags: [['e', target.id]] });
		last().push([b]);
		expect(r.reposts.get(target.id)?.map((e) => e.id)).toEqual([b.id, a.id]);
		last().finish();
		await p;
		expect(r.repostsLoaded.has(target.id)).toBe(true);
	});

	it('0件でも取り終えたら空の一覧を置く', async () => {
		const target = ev({});
		const p = r.loadReposts(target);
		last().finish();
		await p;
		expect(r.reposts.get(target.id)).toEqual([]);
		expect(r.repostsLoaded.has(target.id)).toBe(true);
	});

	it('取り終えたものはもう一度開いても取りに行かない', async () => {
		const target = ev({});
		const p = r.loadReposts(target);
		last().finish();
		await p;
		await r.loadReposts(target);
		expect(relay.calls).toHaveLength(1);
	});

	it('打ち切ったものは、次に開いたときに取り直して足す', async () => {
		const target = ev({});
		const a = ev({ kind: 6, created_at: 10, tags: [['e', target.id]] });
		const p = r.loadReposts(target);
		last().push([a]);
		last().finish({ timedOut: true });
		await p;
		const b = ev({ kind: 6, created_at: 20, tags: [['e', target.id]] });
		const p2 = r.loadReposts(target);
		expect(relay.calls).toHaveLength(2);
		// 取り直している間は「読み込み中…」に戻すが、前に取れた分は出したまま
		expect(r.repostsLoaded.has(target.id)).toBe(false);
		expect(r.reposts.get(target.id)?.map((e) => e.id)).toEqual([a.id]);
		last().push([b, a]);
		last().finish();
		await p2;
		expect(r.reposts.get(target.id)?.map((e) => e.id)).toEqual([b.id, a.id]);
	});
});

describe('返事の無いリレーがあって、時間切れの前に終わったもの（rx-nostr の eoseTimeout）', () => {
	it('リポストは、次に開いたときに取り直す', async () => {
		const target = ev({});
		const p = r.loadReposts(target);
		last().finish({ unanswered: ['wss://b.test'] });
		await p;
		expect(r.repostsLoaded.has(target.id)).toBe(true);
		void r.loadReposts(target);
		expect(relay.calls).toHaveLength(2);
	});

	it('引用も、次に開いたときに取り直す', async () => {
		const target = ev({});
		const p = r.loadQuotes(target);
		last().finish({ unanswered: ['wss://b.test'] });
		await p;
		void r.loadQuotes(target);
		expect(relay.calls).toHaveLength(2);
	});

	it('zap の受領書も、次に開いたときに取り直す', async () => {
		const target = ev({});
		const p = z.loadZaps(target);
		last().finish({ unanswered: ['wss://b.test'] });
		await p;
		void z.loadZaps(target);
		expect(relay.calls).toHaveLength(2);
	});

	it('全部のリレーが答えたものは、もう取りに行かない', async () => {
		const target = ev({});
		const p = r.loadQuotes(target);
		last().finish();
		await p;
		await r.loadQuotes(target);
		expect(relay.calls).toHaveLength(1);
	});
});

describe('引用', () => {
	it('届いた分から出す。q タグで引用していないものは入れない', async () => {
		const target = ev({});
		const p = r.loadQuotes(target);
		const q = ev({ tags: [['q', target.id]] });
		last().push([q, ev({ tags: [['q', '9'.repeat(64)]] })]);
		expect(r.quotes.get(target.id)?.map((e) => e.id)).toEqual([q.id]);
		expect(r.quotesLoaded.has(target.id)).toBe(false);
		last().finish();
		await p;
		expect(r.quotesLoaded.has(target.id)).toBe(true);
	});
});

describe('zap の受領書', () => {
	it('届いた分から出し、打ち切ったら次に開いたときに取り直す', async () => {
		const target = ev({});
		const p = z.loadZaps(target);
		expect(last().timeout).toBe(r.SUMMARY_TIMEOUT);
		const receipt = ev({ kind: 9735, tags: [['e', target.id]] });
		last().push([receipt]);
		expect(z.zapReceipts.get(target.id)?.map((e) => e.id)).toEqual([receipt.id]);
		expect(z.zapsLoaded.has(target.id)).toBe(false);
		last().finish({ timedOut: true });
		await p;
		expect(z.zapsLoaded.has(target.id)).toBe(true);
		void z.loadZaps(target);
		expect(relay.calls).toHaveLength(2);
	});
});

describe('リアクション', () => {
	const A = 'wss://a.test';
	const B = 'wss://b.test';
	const lastPage = () => relay.byRelay.at(-1)!;
	const untilOf = (call: ByRelayCall, r: string) => call.queries.find((q) => q.relay === r)?.filters[0].until;
	/** created_at が from から1ずつ減る、その投稿へのリアクション count 件 */
	const reactionsTo = (id: string, count: number, from: number) =>
		Array.from({ length: count }, (_, i) => ev({ kind: 7, content: '+', created_at: from - i, tags: [['e', id]] }));

	async function open(id: string) {
		r.trackReactions(id);
		await vi.advanceTimersByTimeAsync(60);
	}
	const settle = () => vi.advanceTimersByTimeAsync(0);

	beforeEach(() => {
		vi.useFakeTimers();
		return () => vi.useRealTimers();
	});

	it('ページの終わりを待たずに足し、全部取り終えたら fullyLoaded にする', async () => {
		const target = ev({});
		await open(target.id);
		expect(lastPage().timeout).toBe(r.SUMMARY_TIMEOUT);
		lastPage().push(A, reactionsTo(target.id, 1, 1000));
		expect(r.reactions.get(target.id)).toHaveLength(1);
		expect(r.fullyLoaded.has(target.id)).toBe(false);
		lastPage().finish([A, B]);
		await settle();
		expect(r.fullyLoaded.has(target.id)).toBe(true);
		expect(relay.byRelay).toHaveLength(1);
		// 取り終えたものはもう問い合わせない
		await open(target.id);
		expect(relay.byRelay).toHaveLength(1);
	});

	it('上限まで返したリレーにだけ、そのリレーの一番古い時刻から続きを聞く', async () => {
		const target = ev({});
		await open(target.id);
		lastPage().push(A, reactionsTo(target.id, 300, 5000));
		lastPage().push(B, reactionsTo(target.id, 10, 9000));
		lastPage().finish([A, B]);
		await settle();
		expect(relay.byRelay).toHaveLength(2);
		expect(lastPage().queries.map((q) => q.relay)).toEqual([A]);
		expect(untilOf(lastPage(), A)).toBe(5000 - 299);
		lastPage().push(A, reactionsTo(target.id, 50, 4700));
		lastPage().finish([A]);
		await settle();
		expect(relay.byRelay).toHaveLength(2);
		expect(r.reactions.get(target.id)).toHaveLength(360);
		expect(r.fullyLoaded.has(target.id)).toBe(true);
	});

	it('上限まで届け終わる前に打ち切ったリレーも、届いた一番古い時刻から続きを聞く（1000件以上が300件台で止まらない）', async () => {
		const target = ev({});
		await open(target.id);
		// A は 120 件届けたところで時間切れ（返事を終えていない）
		lastPage().push(A, reactionsTo(target.id, 120, 5000));
		lastPage().finish([B]);
		await settle();
		expect(lastPage().queries.map((q) => q.relay)).toEqual([A]);
		expect(untilOf(lastPage(), A)).toBe(5000 - 119);
		lastPage().push(A, reactionsTo(target.id, 300, 4880));
		lastPage().finish([A]);
		await settle();
		expect(untilOf(lastPage(), A)).toBe(4880 - 299);
		lastPage().push(A, reactionsTo(target.id, 200, 4580));
		lastPage().finish([A]);
		await settle();
		expect(r.reactions.get(target.id)).toHaveLength(620);
		expect(r.fullyLoaded.has(target.id)).toBe(true);
		// 最後は全部取り終えたので、次に開いても取り直さない
		await open(target.id);
		expect(relay.byRelay).toHaveLength(3);
	});

	it('何も返さないまま時間切れになったリレーはあきらめ、次に開いたときに取り直す', async () => {
		const target = ev({});
		await open(target.id);
		lastPage().push(A, reactionsTo(target.id, 5, 1000));
		lastPage().finish([A]);
		await settle();
		expect(relay.byRelay).toHaveLength(1);
		expect(r.fullyLoaded.has(target.id)).toBe(true);
		r.trackReactions(target.id);
		expect(r.fullyLoaded.has(target.id)).toBe(false);
		await vi.advanceTimersByTimeAsync(60);
		expect(relay.byRelay).toHaveLength(2);
	});

	it('返事を終えないまま古いものを返さなくなったリレーは、そこでやめる', async () => {
		const target = ev({});
		await open(target.id);
		lastPage().push(A, reactionsTo(target.id, 5, 1000));
		lastPage().finish([B]);
		await settle();
		expect(untilOf(lastPage(), A)).toBe(996);
		// 境目の1件だけ返して、また返事を終えない
		lastPage().push(A, reactionsTo(target.id, 1, 996));
		lastPage().finish([]);
		await settle();
		expect(relay.byRelay).toHaveLength(2);
		expect(r.fullyLoaded.has(target.id)).toBe(true);
	});
});
