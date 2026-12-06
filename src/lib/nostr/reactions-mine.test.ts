// 自分のリアクション・リポストを先に調べる仕組み（trackMine）。リレーを差し替えて、
// 表示中の投稿について自分のリポスト（kind:6 / 16）を見つけて「リポストした」とみなすか、を見る
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NostrEvent } from './types';

const ME = 'a'.repeat(64);
const OTHER = 'b'.repeat(64);
const NOTE = '1'.repeat(64);
const NOTE2 = '2'.repeat(64);
const ARTICLE = `30023:${OTHER}:hello`;

const relay = vi.hoisted(() => ({
	events: [] as NostrEvent[],
	filters: [] as unknown[]
}));

vi.mock('./client', () => ({
	fetchEvents: vi.fn(async (filters: unknown) => {
		relay.filters.push(filters);
		return relay.events;
	}),
	// 自分のリアクション・リポストも届いた分から色を付ける
	streamEvents: vi.fn(async (filters: unknown, onBatch: (events: NostrEvent[]) => void) => {
		relay.filters.push(filters);
		onBatch(relay.events);
		return relay.events;
	}),
	// ▽ の一覧（リポスト・引用・リアクション）は届いた分から出す
	streamEventsWithStats: vi.fn(async (filters: unknown, onBatch: (events: NostrEvent[]) => void) => {
		relay.filters.push(filters);
		onBatch(relay.events);
		return { events: relay.events, stats: new Map(), timedOut: false, unanswered: [] };
	}),
	publish: vi.fn(),
	relayHint: () => '',
	seenRelays: () => [],
	subscribe: () => ({ update() {}, close() {} })
}));

const { addMyRepost, loadQuotes, quotes, reactions, repostedByMe, reposts, trackMine } = await import(
	'./reactions.svelte'
);
const { registerDeletion } = await import('./deletions.svelte');

let n = 0;
function ev(partial: Partial<NostrEvent>): NostrEvent {
	n++;
	return {
		id: n.toString(16).padStart(64, '0'),
		pubkey: ME,
		created_at: 100 + n,
		kind: 6,
		tags: [],
		content: '',
		sig: '',
		...partial
	};
}

beforeEach(() => {
	relay.events = [];
	relay.filters = [];
	vi.useFakeTimers();
});

async function flush() {
	await vi.advanceTimersByTimeAsync(500);
}

describe('trackMine', () => {
	it('自分のリアクションとリポストを1回の問い合わせで調べる', async () => {
		relay.events = [
			ev({ kind: 7, content: '🎉', tags: [['e', NOTE]] }),
			ev({ kind: 6, tags: [['e', NOTE], ['p', OTHER]] }),
			// 自分以外のものが混ざっても使わない
			ev({ kind: 6, pubkey: OTHER, tags: [['e', NOTE2]] })
		];
		trackMine(NOTE, ME);
		trackMine(NOTE2, ME);
		trackMine(ARTICLE, ME);
		await flush();
		expect(relay.filters).toHaveLength(1);
		expect(relay.filters[0]).toEqual([
			{ kinds: [7, 6, 16], authors: [ME], '#e': [NOTE, NOTE2] },
			{ kinds: [7, 16], authors: [ME], '#a': [ARTICLE] }
		]);
		expect(repostedByMe(NOTE)).toBe(true);
		expect(repostedByMe(NOTE2)).toBe(false);
		expect(reactions.get(NOTE)?.map((e) => e.content)).toEqual(['🎉']);
	});

	it('記事のリポスト（kind:16）は a タグのアドレスでも見つける', async () => {
		const address = `30023:${OTHER}:other`;
		relay.events = [ev({ kind: 16, tags: [['e', '3'.repeat(64)], ['a', address], ['k', '30023']] })];
		trackMine(address, ME);
		await flush();
		expect(repostedByMe(address)).toBe(true);
	});

	it('削除したリポストは数えない', () => {
		const target = '4'.repeat(64);
		const mine = ev({ kind: 6, tags: [['e', target]] });
		addMyRepost(mine);
		expect(repostedByMe(target)).toBe(true);
		registerDeletion(ev({ kind: 5, tags: [['e', mine.id]] }));
		expect(repostedByMe(target)).toBe(false);
	});

	it('一覧（▽）を読み込み済みなら、その場でしたリポストも一覧に足す。読み込み前は足さない', () => {
		const loaded = '5'.repeat(64);
		const notLoaded = '6'.repeat(64);
		reposts.set(loaded, []);
		addMyRepost(ev({ kind: 6, tags: [['e', loaded]] }));
		addMyRepost(ev({ kind: 6, tags: [['e', notLoaded]] }));
		expect(reposts.get(loaded)).toHaveLength(1);
		expect(reposts.has(notLoaded)).toBe(false);
	});

	it('ログインし直したら前の人の分は忘れる', async () => {
		const target = '7'.repeat(64);
		addMyRepost(ev({ kind: 6, tags: [['e', target]] }));
		expect(repostedByMe(target)).toBe(true);
		trackMine(target, OTHER);
		expect(repostedByMe(target)).toBe(false);
		await flush();
	});
});

describe('loadQuotes（NIP-18 の q タグ）', () => {
	it('q タグでその投稿を引用しているものを探し、新しい順に並べる', async () => {
		const target = ev({ kind: 1, pubkey: OTHER });
		const older = ev({ kind: 1, created_at: 10, tags: [['q', target.id, 'wss://r.test']] });
		const newer = ev({ kind: 1111, created_at: 20, tags: [['q', target.id]] });
		relay.events = [
			older,
			newer,
			// リレーが絞らずに返してきた、関係ないもの・引用ではない種類は使わない
			ev({ kind: 1, tags: [['q', '9'.repeat(64)]] }),
			ev({ kind: 6, tags: [['q', target.id]] })
		];
		await loadQuotes(target);
		expect(relay.filters.at(-1)).toEqual({ kinds: [1, 42, 1111], '#q': [target.id] });
		expect(quotes.get(target.id)?.map((e) => e.id)).toEqual([newer.id, older.id]);
	});

	it('記事などは、今の版の ID とアドレスの両方で探す', async () => {
		const article = ev({ kind: 30023, pubkey: OTHER, tags: [['d', 'quoted']] });
		const address = `30023:${OTHER}:quoted`;
		relay.events = [ev({ kind: 1, tags: [['q', address]] })];
		await loadQuotes(article);
		expect(relay.filters.at(-1)).toEqual({ kinds: [1, 42, 1111], '#q': [article.id, address] });
		expect(quotes.get(address)).toHaveLength(1);
	});
});
