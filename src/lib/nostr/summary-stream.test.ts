// ▽ の一覧（リアクション・リポスト・引用・zap）を、届いた分から出すか、
// 打ち切った（返事の無いリレーがあった）ときに次に開いたら取り直すか、を確かめる
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NostrEvent } from './types';

/** 問い合わせ1回分：届いたことにする（push）と、終わらせる（finish）を外から操作する */
interface Pending {
	filters: unknown;
	timeout?: number;
	push(events: NostrEvent[]): void;
	finish(opts?: { timedOut?: boolean; stats?: Map<string, { count: number; oldest: number }> }): void;
}
const relay = vi.hoisted(() => ({ calls: [] as Pending[] }));

vi.mock('./client', () => ({
	fetchEvents: vi.fn(async () => []),
	fetchLatest: vi.fn(async () => undefined),
	readRelays: () => [],
	signEvent: vi.fn(),
	publish: vi.fn(),
	relayHint: () => '',
	subscribe: () => ({ update() {}, close() {} }),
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
				finish({ timedOut = false, stats = new Map() } = {}) {
					resolve({ events: all, stats, timedOut });
				}
			});
		})
}));
vi.mock('../stores/settings.svelte', () => ({ settings: { indexRelays: [] } }));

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
	it('ページの終わりを待たずに足し、全部取り終えたら fullyLoaded にする', async () => {
		vi.useFakeTimers();
		const target = ev({});
		r.trackReactions(target.id);
		await vi.advanceTimersByTimeAsync(60);
		expect(last().timeout).toBe(r.SUMMARY_TIMEOUT);
		last().push([ev({ kind: 7, content: '+', tags: [['e', target.id]] })]);
		expect(r.reactions.get(target.id)).toHaveLength(1);
		expect(r.fullyLoaded.has(target.id)).toBe(false);
		last().finish();
		await vi.advanceTimersByTimeAsync(0);
		expect(r.fullyLoaded.has(target.id)).toBe(true);
		// 取り終えたものはもう問い合わせない
		r.trackReactions(target.id);
		await vi.advanceTimersByTimeAsync(60);
		expect(relay.calls).toHaveLength(1);
		vi.useRealTimers();
	});

	it('打ち切ったものは、次に開いたときに取り直す', async () => {
		vi.useFakeTimers();
		const target = ev({});
		r.trackReactions(target.id);
		await vi.advanceTimersByTimeAsync(60);
		last().finish({ timedOut: true });
		await vi.advanceTimersByTimeAsync(0);
		expect(r.fullyLoaded.has(target.id)).toBe(true);
		r.trackReactions(target.id);
		expect(r.fullyLoaded.has(target.id)).toBe(false);
		await vi.advanceTimersByTimeAsync(60);
		expect(relay.calls).toHaveLength(2);
		vi.useRealTimers();
	});
});
