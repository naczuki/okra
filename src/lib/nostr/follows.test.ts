// フォロー・フォロー解除（NIP-02 kind:3）。リレーと署名を差し替えて、
// 最新版のタグと content を残して p タグだけ変えるか、フォローが消えそうなときに保存しないか、を見る
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { editFollowList, followsOf, isFollowing, petnameOf, removeFollows } from './followlist';
import type { NostrEvent } from './types';

const ME = 'a'.repeat(64);
const A = '1'.repeat(64);
const B = '2'.repeat(64);
const C = '3'.repeat(64);

const state = vi.hoisted(() => ({
	latest: undefined as NostrEvent | undefined,
	published: [] as { params: { kind: number; content: string; tags: string[][]; created_at?: number }; relays?: string[] }[],
	session: { pubkey: '' as string | null, follows: [] as string[] },
	own: { event: undefined as NostrEvent | undefined, at: 0 },
	applied: [] as NostrEvent[]
}));

vi.mock('./client', () => ({
	fetchLatest: vi.fn(async () => state.latest),
	publish: vi.fn(
		async (
			params: { kind: number; content: string; tags: string[][]; created_at?: number },
			opts: { relays?: string[] } = {}
		) => {
			state.published.push({ params, relays: opts.relays });
			return { ...params, id: 'f'.repeat(64), pubkey: ME, created_at: params.created_at ?? 0, sig: '' };
		}
	),
	replaceableCreatedAt: (latest?: { created_at: number }) => Math.max(1000, (latest?.created_at ?? 0) + 1)
}));

vi.mock('./session.svelte', () => ({
	session: state.session,
	ownContactsInfo: () => state.own,
	ownDataRelays: () => ({ relays: [], withDefault: true }),
	applyOwnContacts: (e: NostrEvent) => state.applied.push(e)
}));

vi.mock('../stores/settings.svelte', () => ({
	settings: { indexRelays: ['wss://index.example'], searchRelays: [] }
}));

const { removeFollowing, setFollowing, followState } = await import('./follows.svelte');

function contacts(tags: string[][], content = '', created_at = 100, pubkey = ME): NostrEvent {
	return { id: `${created_at}`.padStart(64, '0'), pubkey, created_at, kind: 3, tags, content, sig: '' };
}

beforeEach(() => {
	state.latest = undefined;
	state.published = [];
	state.session.pubkey = ME;
	state.session.follows = [];
	state.own = { event: undefined, at: 0 };
	state.applied = [];
	followState.busy = false;
});

describe('editFollowList', () => {
	it('足すときは末尾。ほかのタグはそのまま', () => {
		const r = editFollowList([['p', A, 'wss://r', 'pet'], ['t', 'nostr']], B, true);
		expect(r.changed).toBe(true);
		expect(r.tags).toEqual([['p', A, 'wss://r', 'pet'], ['t', 'nostr'], ['p', B]]);
	});

	it('外すときは同じ公開鍵の p タグを全部外す（大文字でも）', () => {
		const r = editFollowList([['p', A.toUpperCase()], ['p', B], ['p', A, 'wss://r']], A, false);
		expect(r.changed).toBe(true);
		expect(r.tags).toEqual([['p', B]]);
	});

	it('もうフォローしている・していないときは変えない', () => {
		expect(editFollowList([['p', A]], A, true).changed).toBe(false);
		expect(editFollowList([['p', A]], B, false).changed).toBe(false);
	});

	it('公開鍵の形式が違えば止める', () => {
		expect(() => editFollowList([], 'npub1xxx', true)).toThrow();
	});
});

describe('followsOf / isFollowing', () => {
	it('形式の正しい p タグだけ、重複を除いて読む', () => {
		const ev = contacts([['p', A], ['p', 'bad'], ['p', A], ['e', B], ['p', C]]);
		expect(followsOf(ev)).toEqual([A, C]);
		expect(isFollowing(ev, C)).toBe(true);
		expect(isFollowing(ev, B)).toBe(false);
		expect(isFollowing(undefined, A)).toBe(false);
	});
});

describe('petnameOf', () => {
	it('p タグの4つ目の値（呼び名）を読む。無い・空・フォローしていなければ undefined', () => {
		const ev = contacts([['p', A, 'wss://r', ' おくら '], ['p', B, '', ''], ['p', C]]);
		expect(petnameOf(ev, A)).toBe('おくら');
		expect(petnameOf(ev, B)).toBeUndefined();
		expect(petnameOf(ev, C)).toBeUndefined();
		expect(petnameOf(ev, ME)).toBeUndefined();
		expect(petnameOf(undefined, A)).toBeUndefined();
	});
});

describe('setFollowing', () => {
	it('最新版の content とタグを残して p を足し、インデックスリレーにも送る', async () => {
		state.latest = contacts([['p', A], ['t', 'x']], '{"wss://r":{"read":true}}', 500);
		state.session.follows = [A];
		state.own = { event: state.latest, at: 500 };
		await expect(setFollowing(B, true)).resolves.toBe(true);
		expect(state.published).toHaveLength(1);
		const { params, relays } = state.published[0];
		expect(params.kind).toBe(3);
		expect(params.content).toBe('{"wss://r":{"read":true}}');
		expect(params.tags).toEqual([['p', A], ['t', 'x'], ['p', B]]);
		expect(params.created_at).toBe(1000);
		expect(relays).toEqual(['wss://index.example']);
		expect(state.applied).toHaveLength(1);
	});

	it('フォロー解除は p だけ外す', async () => {
		state.latest = contacts([['p', A], ['p', B]], '', 500);
		state.session.follows = [A, B];
		await setFollowing(A, false);
		expect(state.published[0].params.tags).toEqual([['p', B]]);
	});

	it('最新版が取れず、手元にフォローがあるときは保存しない', async () => {
		state.session.follows = [A];
		await expect(setFollowing(B, true)).rejects.toThrow('取得できませんでした');
		expect(state.published).toHaveLength(0);
		expect(followState.busy).toBe(false);
	});

	it('取れた版が、前に知っていた版より古いときは保存しない', async () => {
		state.latest = contacts([['p', A]], '', 300);
		state.session.follows = [A, B];
		state.own = { event: undefined, at: 400 };
		await expect(setFollowing(C, true)).rejects.toThrow('最新のフォロー一覧');
		expect(state.published).toHaveLength(0);
	});

	it('手元の版の方が新しければ、そちらを元にする', async () => {
		state.latest = contacts([['p', A]], '', 300);
		state.own = { event: contacts([['p', A], ['p', B]], 'old-client', 400), at: 400 };
		state.session.follows = [A, B];
		await setFollowing(C, true);
		const { params } = state.published[0];
		expect(params.tags).toEqual([['p', A], ['p', B], ['p', C]]);
		expect(params.content).toBe('old-client');
	});

	it('ほかの人の一覧が返ってきても使わない', async () => {
		state.latest = contacts([['p', A]], '', 500, B);
		state.session.follows = [A];
		await expect(setFollowing(C, true)).rejects.toThrow();
		expect(state.published).toHaveLength(0);
	});

	it('フォロー一覧がまだ無い人は、新しく作る', async () => {
		await setFollowing(A, true);
		expect(state.published[0].params.tags).toEqual([['p', A]]);
		expect(state.published[0].params.content).toBe('');
	});

	it('もうフォローしているときは送らない', async () => {
		state.latest = contacts([['p', A]], '', 500);
		state.session.follows = [A];
		await expect(setFollowing(A, true)).resolves.toBe(false);
		expect(state.published).toHaveLength(0);
	});

	it('自分はフォローできない・ログインしていなければ止める', async () => {
		await expect(setFollowing(ME, true)).rejects.toThrow();
		state.session.pubkey = null;
		await expect(setFollowing(A, true)).rejects.toThrow('ログイン');
	});
});

describe('removeFollows', () => {
	it('何人かの p をまとめて外し、ほかのタグは残す', () => {
		const tags = [['p', A, '', 'あ'], ['t', 'x'], ['p', B], ['p', C]];
		expect(removeFollows(tags, [A, C])).toEqual({ tags: [['t', 'x'], ['p', B]], changed: true });
		expect(tags).toHaveLength(4);
	});

	it('フォローしていない人だけなら changed は false', () => {
		expect(removeFollows([['p', A]], [B]).changed).toBe(false);
	});
});

describe('removeFollowing', () => {
	it('何人外しても保存は1回で、最新版の content を残す', async () => {
		state.latest = contacts([['p', A], ['p', B], ['p', C]], 'relays', 500);
		state.session.follows = [A, B, C];
		state.own = { event: state.latest, at: 500 };
		await expect(removeFollowing([A, C])).resolves.toBe(true);
		expect(state.published).toHaveLength(1);
		expect(state.published[0].params.tags).toEqual([['p', B]]);
		expect(state.published[0].params.content).toBe('relays');
	});

	it('最新版が取れないときは保存しない', async () => {
		state.session.follows = [A, B];
		await expect(removeFollowing([A])).rejects.toThrow('取得できませんでした');
		expect(state.published).toHaveLength(0);
	});
});
