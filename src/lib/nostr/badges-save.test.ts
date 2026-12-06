// 自分のプロフィールバッジ（NIP-58 kind:10008）の保存。リレーと署名を差し替えて、
// 最新版のほかのタグと content を残すか、古い kind:30008 から kind:10008 に移すか、取得できないときに保存しないか、を見る
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NostrEvent } from './types';

const ME = 'a'.repeat(64);
const ISSUER = 'b'.repeat(64);
const E1 = '1'.repeat(64);
const E2 = '2'.repeat(64);
const A1 = `30009:${ISSUER}:okra`;
const A2 = `30009:${ISSUER}:star`;

const state = vi.hoisted(() => ({
	lists: [] as NostrEvent[],
	awards: [] as NostrEvent[],
	published: [] as { kind: number; content: string; tags: string[][]; created_at?: number }[]
}));

vi.mock('./client', () => ({
	fetchEvents: vi.fn(async (filters: unknown) => {
		const list = Array.isArray(filters) ? filters : [filters];
		const kinds = list.flatMap((f) => (f as { kinds: number[] }).kinds);
		return kinds.includes(8) ? state.awards : state.lists;
	}),
	publish: vi.fn(async (params: { kind: number; content: string; tags: string[][]; created_at?: number }) => {
		state.published.push(params);
		return { ...params, id: 'f'.repeat(64), pubkey: ME, created_at: params.created_at ?? 0, sig: '' };
	}),
	readRelays: () => [],
	writeRelays: () => [],
	relayHint: () => '',
	seenRelays: () => [],
	replaceableCreatedAt: (latest?: { created_at: number }) => Math.max(1000, (latest?.created_at ?? 0) + 1)
}));

vi.mock('./cache.svelte', () => ({
	addressCache: new Map(),
	addressKey: (k: number, p: string, d: string) => `${k}:${p}:${d}`,
	eventCache: new Map(),
	missingAddresses: new Set(),
	missingEvents: new Set(),
	putEvent: () => {},
	requestAddress: () => {},
	requestEvent: () => {}
}));

vi.mock('./mutes.svelte', () => ({ mutedPubkeys: new Set() }));
vi.mock('../stores/settings.svelte', () => ({ settings: { indexRelays: [], searchRelays: [] } }));

const { ensureMyBadges, moveMyBadge, myBadges, setBadgeShown } = await import('./badges.svelte');

const list = (kind: number, tags: string[][], created_at = 100, content = ''): NostrEvent => ({
	id: `${created_at}`.padStart(64, '0'),
	pubkey: ME,
	created_at,
	kind,
	tags,
	content,
	sig: ''
});

beforeEach(() => {
	state.lists = [];
	state.awards = [];
	state.published = [];
	myBadges.pubkey = null;
	myBadges.busy = false;
});

describe('setBadgeShown', () => {
	it('最新版の最後に足し、ほかのタグと content は残す', async () => {
		state.lists = [list(10008, [['a', A1], ['e', E1], ['client', 'x']], 100, 'memo')];
		await ensureMyBadges(ME);
		await setBadgeShown({ a: A2, e: E2 }, true);
		expect(state.published).toEqual([
			{
				kind: 10008,
				content: 'memo',
				tags: [['a', A1], ['e', E1], ['client', 'x'], ['a', A2], ['e', E2]],
				created_at: 1000
			}
		]);
		expect(myBadges.list?.tags.at(-1)).toEqual(['e', E2]);
	});

	it('古い kind:30008 しか無ければ、その中身から kind:10008 を作る（d タグは外す）', async () => {
		state.lists = [list(30008, [['d', 'profile_badges'], ['a', A1], ['e', E1]], 200)];
		await ensureMyBadges(ME);
		await setBadgeShown({ a: A1, e: E1 }, false);
		expect(state.published).toEqual([{ kind: 10008, content: '', tags: [], created_at: 1000 }]);
	});

	it('保存済みのものを取得できないときは保存しない', async () => {
		state.lists = [list(10008, [['a', A1], ['e', E1]])];
		await ensureMyBadges(ME);
		state.lists = [];
		await expect(setBadgeShown({ a: A2, e: E2 }, true)).rejects.toThrow('取得できませんでした');
		expect(state.published).toEqual([]);
		expect(myBadges.busy).toBe(false);
	});
});

describe('moveMyBadge', () => {
	it('組を入れ替えて保存する', async () => {
		state.lists = [list(10008, [['a', A1], ['e', E1], ['a', A2], ['e', E2]])];
		await ensureMyBadges(ME);
		await moveMyBadge(E2, -1);
		expect(state.published[0].tags).toEqual([['a', A2], ['e', E2], ['a', A1], ['e', E1]]);
	});
});
