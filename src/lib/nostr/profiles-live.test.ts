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
const fake = vi.hoisted(() => ({
	indexRelays: ['wss://index.example'],
	searchRelays: ['wss://search.example'],
	fallbackRelays: ['wss://fallback.example'],
	/** プロフィールの問い合わせ（authors）を順に */
	asked: [] as string[][],
	/** リレーが持っているプロフィール */
	held: new Map<string, unknown>(),
	/** 返事（EOSE）を返さないリレー */
	silent: [] as string[],
	/** 問い合わせが timeout で打ち切られるか */
	timedOut: false,
	/** インデックスリレー・既定の読み込みリレー以外のリレーが持っているプロフィール（リレー → イベント） */
	elsewhere: new Map<string, NostrEvent[]>(),
	/** その先で探した問い合わせ（リレーと authors） */
	further: [] as { relays: string[]; authors: string[] }[],
	/** kind:10002 の返事（インデックスリレー・既定の読み込みリレー） */
	relayLists: [] as NostrEvent[],
	/** それ以外のリレーが持っている kind:10002（リレー → イベント） */
	relayListsElsewhere: new Map<string, NostrEvent[]>(),
	/** kind:10002 の問い合わせ（リレーと authors） */
	relayListAsks: [] as { relays: string[]; authors: string[] }[]
}));

vi.mock('./client', () => ({
	fetchEvents: async (filter: { kinds?: number[]; authors?: string[] }, opts: { relays?: string[]; withDefault?: boolean } = {}) => {
		if (!filter.kinds?.includes(10002)) return [];
		const relays = opts.relays ?? [];
		const authors = filter.authors ?? [];
		fake.relayListAsks.push({ relays, authors });
		const atIndex = opts.withDefault || relays.some((r) => fake.indexRelays.includes(r));
		return [...(atIndex ? fake.relayLists : []), ...relays.flatMap((r) => fake.relayListsElsewhere.get(r) ?? [])].filter(
			(e) => authors.includes(e.pubkey)
		);
	},
	streamEvents: async (
		filter: { authors?: string[] },
		onBatch: (events: NostrEvent[]) => void,
		opts: { relays?: string[] } = {}
	) => {
		const relays = opts.relays ?? [];
		const authors = filter.authors ?? [];
		fake.further.push({ relays, authors });
		const events = relays.flatMap((r) => fake.elsewhere.get(r) ?? []).filter((e) => authors.includes(e.pubkey));
		if (events.length) onBatch(events);
		return events;
	},
	streamEventsWithStats: async (
		filter: { authors?: string[] },
		onBatch: (events: NostrEvent[]) => void
	) => {
		fake.asked.push(filter.authors ?? []);
		const events = (filter.authors ?? []).flatMap((a) => (fake.held.has(a) ? [fake.held.get(a) as NostrEvent] : []));
		if (events.length) onBatch(events);
		return { events, stats: new Map(), timedOut: fake.timedOut, unanswered: [...fake.silent] };
	},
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
	fake.asked = [];
	fake.held.clear();
	fake.silent = [];
	fake.timedOut = false;
	fake.searchRelays = ['wss://search.example'];
	fake.elsewhere.clear();
	fake.further = [];
	fake.relayLists = [];
	fake.relayListsElsewhere.clear();
	fake.relayListAsks = [];
	fake.fallbackRelays = ['wss://fallback.example'];
	cache = await import('./cache.svelte');
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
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

describe('返事の無いリレーがあって見つからなかったプロフィールの取り直し', () => {
	const asks = (pubkey: string) => fake.asked.filter((a) => a.includes(pubkey)).length;
	/** 取り直しの間を全部待つ（最後の取り直しの問い合わせが終わるところまで） */
	const waitAllRetries = async () => {
		for (const d of cache.PROFILE_RETRY_DELAYS) await vi.advanceTimersByTimeAsync(d + 200);
	};

	it('返事の無いリレーがあって見つからなかった人は、10秒・30秒・2分・10分あとに取り直し、それで終わる', async () => {
		fake.silent = ['wss://silent.example'];
		cache.requestProfile(pk(1));
		await vi.advanceTimersByTimeAsync(200);
		expect(asks(pk(1))).toBe(1);
		await vi.advanceTimersByTimeAsync(9_000);
		expect(asks(pk(1))).toBe(1);
		await vi.advanceTimersByTimeAsync(1_200);
		expect(asks(pk(1))).toBe(2);
		await vi.advanceTimersByTimeAsync(30_200);
		expect(asks(pk(1))).toBe(3);
		await vi.advanceTimersByTimeAsync(120_200);
		expect(asks(pk(1))).toBe(4);
		await vi.advanceTimersByTimeAsync(600_200);
		expect(asks(pk(1))).toBe(5);
		await vi.advanceTimersByTimeAsync(3_600_000);
		expect(asks(pk(1))).toBe(5);
	});

	it('取り直しで届いたら名前がその場で出て、それからは取り直さない', async () => {
		fake.silent = ['wss://silent.example'];
		cache.requestProfile(pk(1));
		await vi.advanceTimersByTimeAsync(200);
		expect(cache.profiles.has(pk(1))).toBe(false);
		expect(cache.missingProfiles.has(pk(1))).toBe(true);
		fake.held.set(pk(1), profileEvent(pk(1), 100, 'ペコ'));
		await vi.advanceTimersByTimeAsync(10_200);
		expect(cache.displayName(pk(1))).toBe('ペコ');
		expect(cache.missingProfiles.has(pk(1))).toBe(false);
		await waitAllRetries();
		expect(asks(pk(1))).toBe(2);
	});

	it('timeout で打ち切ったときも取り直す', async () => {
		fake.timedOut = true;
		cache.requestProfile(pk(1));
		await vi.advanceTimersByTimeAsync(200);
		await vi.advanceTimersByTimeAsync(10_200);
		expect(asks(pk(1))).toBe(2);
	});

	it('全部のリレーが答えて、それでも無かった人は取り直さない', async () => {
		cache.requestProfile(pk(1));
		await vi.advanceTimersByTimeAsync(200);
		await waitAllRetries();
		expect(asks(pk(1))).toBe(1);
	});

	it('取り直しを待っている人は、まとめて1回で問い合わせる', async () => {
		fake.silent = ['wss://silent.example'];
		cache.requestProfile(pk(1));
		cache.requestProfile(pk(2));
		await vi.advanceTimersByTimeAsync(200);
		await vi.advanceTimersByTimeAsync(10_200);
		expect(fake.asked).toEqual([
			[pk(1), pk(2)],
			[pk(1), pk(2)]
		]);
	});

	it('通信が戻ったら（online）、回数を使い切った人も今すぐ取り直し、間も最初から数え直す', async () => {
		const win = new EventTarget();
		vi.stubGlobal('window', win);
		vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
		fake.silent = ['wss://silent.example'];
		cache.requestProfile(pk(1));
		await vi.advanceTimersByTimeAsync(200);
		await waitAllRetries();
		expect(asks(pk(1))).toBe(5);
		win.dispatchEvent(new Event('online'));
		await vi.advanceTimersByTimeAsync(200);
		expect(asks(pk(1))).toBe(6);
		await vi.advanceTimersByTimeAsync(10_200);
		expect(asks(pk(1))).toBe(7);
	});

	it('画面に戻ったら、回数を使い切った人を1回取り直す（1分のうちに何度戻っても1回）', async () => {
		vi.stubGlobal('window', new EventTarget());
		const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
		vi.stubGlobal('document', doc);
		fake.silent = ['wss://silent.example'];
		cache.requestProfile(pk(1));
		await vi.advanceTimersByTimeAsync(200);
		await waitAllRetries();
		expect(asks(pk(1))).toBe(5);
		doc.dispatchEvent(new Event('visibilitychange'));
		await vi.advanceTimersByTimeAsync(200);
		expect(asks(pk(1))).toBe(6);
		doc.dispatchEvent(new Event('visibilitychange'));
		await vi.advanceTimersByTimeAsync(200);
		expect(asks(pk(1))).toBe(6);
		await vi.advanceTimersByTimeAsync(60_000);
		doc.dispatchEvent(new Event('visibilitychange'));
		await vi.advanceTimersByTimeAsync(200);
		expect(asks(pk(1))).toBe(7);
		// 回数は使い切ったままなので、そのあと待っても取り直さない
		await vi.advanceTimersByTimeAsync(3_600_000);
		expect(asks(pk(1))).toBe(7);
	});

	it('取り直しの間を待っている最中に画面に戻っても、待っている人はそのまま待つ', async () => {
		vi.stubGlobal('window', new EventTarget());
		const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
		vi.stubGlobal('document', doc);
		fake.silent = ['wss://silent.example'];
		cache.requestProfile(pk(1));
		await vi.advanceTimersByTimeAsync(200);
		doc.dispatchEvent(new Event('visibilitychange'));
		await vi.advanceTimersByTimeAsync(200);
		expect(asks(pk(1))).toBe(1);
		await vi.advanceTimersByTimeAsync(10_000);
		expect(asks(pk(1))).toBe(2);
	});
});

describe('インデックスリレー・既定の読み込みリレーに無かったプロフィール', () => {
	const relayList = (pubkey: string, write: string[]): NostrEvent => ({
		id: `${pubkey.slice(0, 60)}1000`,
		pubkey,
		created_at: 1000,
		kind: 10002,
		tags: write.map((url) => ['r', url, 'write']),
		content: '',
		sig: ''
	});

	it('検索リレーにあれば、名前がその場で出る（見つからなかった扱いにしない）', async () => {
		fake.elsewhere.set('wss://search.example', [profileEvent(pk(1), 100, 'オクラ')]);
		cache.requestProfile(pk(1));
		await vi.advanceTimersByTimeAsync(200);
		expect(cache.displayName(pk(1))).toBe('オクラ');
		expect(cache.missingProfiles.has(pk(1))).toBe(false);
	});

	it('その人の書き込みリレー（NIP-65）にあれば、そこから取る。同じリレーに聞く人は1回にまとめる', async () => {
		fake.relayLists = [relayList(pk(1), ['wss://w.example']), relayList(pk(2), ['wss://w.example'])];
		fake.elsewhere.set('wss://w.example', [profileEvent(pk(1), 100, 'いち'), profileEvent(pk(2), 100, 'に')]);
		cache.requestProfile(pk(1));
		cache.requestProfile(pk(2));
		await vi.advanceTimersByTimeAsync(200);
		expect(cache.displayName(pk(1))).toBe('いち');
		expect(cache.displayName(pk(2))).toBe('に');
		expect(fake.further.filter((q) => q.relays.includes('wss://w.example'))).toEqual([
			{ relays: ['wss://w.example'], authors: [pk(1), pk(2)] }
		]);
	});

	it('インデックスリレーで見つかった人は、その先を探さない', async () => {
		fake.held.set(pk(1), profileEvent(pk(1), 100, 'ペコ'));
		cache.requestProfile(pk(1));
		await vi.advanceTimersByTimeAsync(200);
		expect(fake.further).toEqual([]);
	});

	it('どこにも無ければ、見つからなかった扱いにする', async () => {
		cache.requestProfile(pk(1));
		await vi.advanceTimersByTimeAsync(200);
		expect(fake.further).toEqual([
			{ relays: ['wss://search.example', 'wss://fallback.example', 'wss://relay.damus.io'], authors: [pk(1)] }
		]);
		expect(cache.missingProfiles.has(pk(1))).toBe(true);
	});

	it('kind:10002 がインデックスリレー・読み込みリレーに無い人は、広く探すリレーで見つけて、その書き込みリレーから kind:0 を取る', async () => {
		// 同じリレーが末尾の「/」の有無違いで2回書かれているリストでも読める
		const list = {
			...relayList(pk(1), []),
			tags: [
				['r', 'wss://w.example/'],
				['r', 'wss://relay.damus.io/'],
				['r', 'wss://relay.damus.io']
			]
		};
		fake.relayListsElsewhere.set('wss://relay.damus.io', [list]);
		fake.elsewhere.set('wss://w.example/', [profileEvent(pk(1), 100, 'しゅうすい')]);
		cache.requestProfile(pk(1));
		await vi.advanceTimersByTimeAsync(200);
		expect(cache.displayName(pk(1))).toBe('しゅうすい');
		expect(cache.missingProfiles.has(pk(1))).toBe(false);
		expect(fake.relayListAsks.map((q) => q.relays)).toEqual([
			['wss://index.example'],
			['wss://search.example', 'wss://fallback.example', 'wss://relay.damus.io']
		]);
		// 広く探すリレー（relay.damus.io）にはもう聞いているので、書き込みリレーとしては聞き直さない
		expect(fake.further.map((q) => q.relays)).toEqual([
			['wss://search.example', 'wss://fallback.example', 'wss://relay.damus.io'],
			['wss://w.example/']
		]);
	});

	it('広く探すリレーにある kind:0 も取る', async () => {
		fake.elsewhere.set('wss://fallback.example', [profileEvent(pk(1), 100, 'オクラ')]);
		cache.requestProfile(pk(1));
		await vi.advanceTimersByTimeAsync(200);
		expect(cache.displayName(pk(1))).toBe('オクラ');
	});

	it('広く探しても kind:10002 が無かった人は、10分は広く探し直さない', async () => {
		await cache.authorWriteRelays([pk(1)]);
		await cache.authorWriteRelays([pk(1)]);
		expect(fake.relayListAsks.filter((q) => q.relays.includes('wss://relay.damus.io'))).toHaveLength(1);
		vi.setSystemTime(Date.now() + 10 * 60_000);
		await cache.authorWriteRelays([pk(1)]);
		expect(fake.relayListAsks.filter((q) => q.relays.includes('wss://relay.damus.io'))).toHaveLength(2);
	});

	it('返信の宛先の読み込みリレーを調べるとき（inboxRelays）は、広く探さない（投稿を待たせない）', async () => {
		await cache.inboxRelays([pk(1)]);
		expect(fake.relayListAsks.map((q) => q.relays)).toEqual([['wss://index.example']]);
	});

	it('再読み込みでは検索リレーにも聞く', async () => {
		fake.elsewhere.set('wss://search.example', [profileEvent(pk(1), 100, 'オクラ')]);
		await cache.refreshProfile(pk(1));
		expect(cache.displayName(pk(1))).toBe('オクラ');
	});

	it('再読み込みでは広く探すリレーにも聞く', async () => {
		fake.elsewhere.set('wss://relay.damus.io', [profileEvent(pk(1), 100, 'オクラ')]);
		await cache.refreshProfile(pk(1));
		expect(cache.displayName(pk(1))).toBe('オクラ');
	});
});
