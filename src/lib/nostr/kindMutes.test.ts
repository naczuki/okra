// 種類ごとのミュート（NIP-51 kind:30007）と、リスト（kind:30000）への足し外し。
// リレーと署名・暗号化を差し替えて、最新版のほかの項目を残すか、非公開で足すか、外すときに両方から外すか、を見る
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NostrEvent } from './types';

const ME = 'a'.repeat(64);
const X = '1'.repeat(64);
const Y = '2'.repeat(64);

const state = vi.hoisted(() => ({
	fetched: [] as NostrEvent[],
	published: [] as { kind: number; content: string; tags: string[][]; created_at?: number }[]
}));

vi.mock('./client', () => ({
	fetchEvents: vi.fn(async () => state.fetched),
	fetchLatest: vi.fn(async () => state.fetched.toSorted((a, b) => b.created_at - a.created_at)[0]),
	publish: vi.fn(async (params: { kind: number; content: string; tags: string[][]; created_at?: number }) => {
		state.published.push(params);
		return { ...params, id: `p${state.published.length}`.padStart(64, '0'), pubkey: ME, created_at: params.created_at ?? 0, sig: '' };
	}),
	writeRelays: () => [],
	replaceableCreatedAt: (latest?: { created_at: number }) => Math.max(1000, (latest?.created_at ?? 0) + 1)
}));

// 暗号文の代わりに「enc:」＋JSON を使う
vi.mock('./privateItems', () => ({
	decryptPrivateTags: vi.fn(async (content: string) => (content ? (JSON.parse(content.slice(4)) as string[][]) : [])),
	encryptPrivateTags: vi.fn(async (tags: string[][]) => (tags.length ? `enc:${JSON.stringify(tags)}` : ''))
}));

vi.mock('./mutelist', async (importOriginal) => ({
	...(await importOriginal<typeof import('./mutelist')>()),
	isNip44Payload: (content: string) => content.startsWith('enc:')
}));

vi.mock('../stores/settings.svelte', () => ({ settings: { indexRelays: [] } }));

const { clearKindMutes, isGroupMuted, isKindMuted, kindMuteState, loadKindMutes, setGroupMuted } = await import(
	'./kindMutes.svelte'
);

const { setInFollowSet } = await import('./followSets.svelte');

const ev = (kind: number, tags: string[][], content = '', created_at = 100, pubkey = ME): NostrEvent => ({
	id: `${kind}${created_at}${JSON.stringify(tags).length}`.padStart(64, '0'),
	pubkey,
	created_at,
	kind,
	tags,
	content,
	sig: ''
});

beforeEach(() => {
	state.fetched = [];
	state.published = [];
	clearKindMutes();
	kindMuteState.pubkey = ME;
});

describe('isKindMuted', () => {
	it('d の kind のイベントを、入っている人が作ったときだけ隠す（プロフィールのその人は除く）', async () => {
		await loadKindMutes(ME, [ev(30007, [['d', '6'], ['p', X]]), ev(30007, [['d', '1'], ['p', Y]])]);
		expect(isKindMuted(ev(6, [], '', 1, X))).toBe(true);
		expect(isKindMuted(ev(1, [], '', 1, X))).toBe(false);
		expect(isKindMuted(ev(6, [], '', 1, Y))).toBe(false);
		// okra が使わない d（kind:1）は読まない
		expect(isKindMuted(ev(1, [], '', 1, Y))).toBe(false);
		expect(isKindMuted(ev(6, [], '', 1, X), X)).toBe(false);
		expect(isGroupMuted(X, 'repost')).toBe(true);
		expect(isGroupMuted(X, 'reaction')).toBe(false);
	});
	it('非公開の項目も復号できたら隠す', async () => {
		await loadKindMutes(ME, [ev(30007, [['d', '7']], `enc:${JSON.stringify([['p', Y]])}`)]);
		await new Promise((r) => setTimeout(r, 0));
		expect(isKindMuted(ev(7, [], '+', 1, Y))).toBe(true);
	});
});

describe('setGroupMuted', () => {
	it('リポストは kind:6 と 16 の両方に、非公開で足す（ほかの項目は残す）', async () => {
		state.fetched = [ev(30007, [['d', '6'], ['p', Y]], '', 200)];
		await setGroupMuted(X, 'repost', true);
		expect(state.published).toEqual([
			{ kind: 30007, content: `enc:${JSON.stringify([['p', X]])}`, tags: [['d', '6'], ['p', Y]], created_at: 1000 },
			{ kind: 30007, content: `enc:${JSON.stringify([['p', X]])}`, tags: [['d', '16']], created_at: 1000 }
		]);
		expect(isGroupMuted(X, 'repost')).toBe(true);
	});
	it('解除は公開・非公開の両方から外す', async () => {
		state.fetched = [ev(30007, [['d', '7'], ['p', X], ['p', Y]], `enc:${JSON.stringify([['p', X]])}`, 200)];
		await setGroupMuted(X, 'reaction', false);
		expect(state.published).toEqual([{ kind: 30007, content: '', tags: [['d', '7'], ['p', Y]], created_at: 1000 }]);
		expect(isGroupMuted(X, 'reaction')).toBe(false);
	});
	it('保存済みのものを取得できないときは保存しない', async () => {
		await loadKindMutes(ME, [ev(30007, [['d', '7'], ['p', Y]])]);
		state.fetched = [];
		await expect(setGroupMuted(X, 'reaction', true)).rejects.toThrow('取得できませんでした');
		expect(state.published).toEqual([]);
		expect(kindMuteState.busy).toBe(false);
	});
});

describe('setInFollowSet', () => {
	it('公開の p タグを末尾に足し、content はそのまま残す', async () => {
		const set = ev(30000, [['d', 'friends'], ['title', '友だち'], ['p', Y]], `enc:${JSON.stringify([['p', Y]])}`, 300);
		state.fetched = [set];
		await setInFollowSet(set, X, true);
		expect(state.published).toEqual([
			{ kind: 30000, content: set.content, tags: [['d', 'friends'], ['title', '友だち'], ['p', Y], ['p', X]], created_at: 1000 }
		]);
	});
	it('非公開で入っている人は、暗号化し直して外す', async () => {
		const set = ev(30000, [['d', 'friends']], `enc:${JSON.stringify([['p', X], ['p', Y]])}`, 300);
		state.fetched = [set];
		await setInFollowSet(set, X, false);
		expect(state.published).toEqual([
			{ kind: 30000, content: `enc:${JSON.stringify([['p', Y]])}`, tags: [['d', 'friends']], created_at: 1000 }
		]);
	});
	it('もう入っていれば保存しない', async () => {
		const set = ev(30000, [['d', 'friends']], `enc:${JSON.stringify([['p', X]])}`, 300);
		state.fetched = [set];
		await setInFollowSet(set, X, true);
		expect(state.published).toEqual([]);
	});
});
