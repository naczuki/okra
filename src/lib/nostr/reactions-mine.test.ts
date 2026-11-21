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
	fetchEventsWithStats: vi.fn(async () => ({ events: [], stats: new Map() })),
	publish: vi.fn(),
	relayHint: () => '',
	subscribe: () => ({ update() {}, close() {} })
}));

const { addMyRepost, reactions, repostedByMe, reposts, trackMine } = await import('./reactions.svelte');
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
