// リポストの直後の投稿：リレーを差し替えて、リポストのあとに最初に書いた投稿を取れるか
// （窓を広げる・多すぎる窓を狭める・無いとき・返事が無いとき）を確かめる
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isFiltered, type LazyFilter } from 'rx-nostr';
import type { RelayQuery, RelayReply } from './client';
import type { NostrEvent } from './types';

// リレーの代わり：NIP-01 どおり「条件に合う新しい順に limit 件」を返す
const relay = vi.hoisted(() => ({ events: [] as NostrEvent[], down: false, queries: 0 }));

function answer(filters: LazyFilter[]): NostrEvent[] {
	const out = new Map<string, NostrEvent>();
	for (const f of filters) {
		const { limit, ...rest } = f;
		relay.events
			.filter((e) => isFiltered(e, rest as never))
			.sort((a, b) => b.created_at - a.created_at)
			.slice(0, limit ?? Infinity)
			.forEach((e) => out.set(e.id, e));
	}
	return [...out.values()];
}

vi.mock('./client', () => ({
	readRelays: () => ['wss://r.example'],
	relayReachable: () => true,
	relayHint: () => '',
	seenRelays: () => [],
	subscribe: () => ({ update() {}, close() {} }),
	fetchEvents: async () => [],
	fetchByRelay: async (qs: RelayQuery[]) => {
		const replies = new Map<string, RelayReply>();
		if (relay.down) return replies;
		for (const q of qs) {
			relay.queries++;
			replies.set(q.relay, { finished: true, events: answer(q.filters) });
		}
		return replies;
	}
}));
vi.mock('./feeds.svelte', () => ({}));
vi.mock('./channels.svelte', () => ({ channels: new Map() }));

const { elapsedLabel, findNextPost } = await import('./afterRepost.svelte');

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);
const NOW = 1_800_000_000;
let n = 0;
function note(created_at: number, pubkey = A, kind = 1): NostrEvent {
	n++;
	return { id: n.toString(16).padStart(64, '0'), pubkey, created_at, kind, tags: [], content: '', sig: '' };
}
const spec = { filters: [{ kinds: [1], authors: [A] }] };

beforeEach(() => {
	relay.events = [];
	relay.down = false;
	relay.queries = 0;
});

describe('findNextPost', () => {
	it('リポストのあとに最初に書いた投稿（前の投稿・ほかの人・ほかの種類は見ない）', async () => {
		const t = NOW - 86_400;
		const first = note(t + 120);
		relay.events = [note(t - 10), note(t + 30, B), note(t + 60, A, 6), first, note(t + 500), note(t + 7200)];
		expect(await findNextPost(spec, A, t, NOW)).toEqual({ state: 'found', event: first });
	});

	it('何日もあとでも、窓を広げて見つける', async () => {
		const t = NOW - 30 * 86_400;
		const first = note(t + 5 * 86_400);
		relay.events = [first, note(t + 6 * 86_400)];
		expect(await findNextPost(spec, A, t, NOW)).toEqual({ state: 'found', event: first });
	});

	it('リポストのすぐあとにたくさん書いていても、一番古いものを取る', async () => {
		const t = NOW - 86_400;
		const many = Array.from({ length: 500 }, (_, i) => note(t + 5 + i * 3));
		relay.events = many;
		expect(await findNextPost(spec, A, t, NOW)).toEqual({ state: 'found', event: many[0] });
	});

	it('同じ秒の投稿も「直後」に含める', async () => {
		const t = NOW - 100;
		const same = note(t);
		relay.events = [same, note(t + 10)];
		expect(await findNextPost(spec, A, t, NOW)).toEqual({ state: 'found', event: same });
	});

	it('今まで何も書いていなければ none', async () => {
		relay.events = [note(NOW - 1000)];
		expect(await findNextPost(spec, A, NOW - 500, NOW)).toEqual({ state: 'none' });
	});

	it('リレーから返事が無ければ failed', async () => {
		relay.down = true;
		expect(await findNextPost(spec, A, NOW - 500, NOW)).toEqual({ state: 'failed' });
	});
});

describe('elapsedLabel', () => {
	it('秒・分・時間・日で出す', () => {
		expect(elapsedLabel(0)).toBe('0秒後');
		expect(elapsedLabel(59)).toBe('59秒後');
		expect(elapsedLabel(60)).toBe('1分後');
		expect(elapsedLabel(3599)).toBe('59分後');
		expect(elapsedLabel(3600)).toBe('1時間後');
		expect(elapsedLabel(86_400 * 3 + 5)).toBe('3日後');
	});
});
