// 検索を保存したタブ：自分宛てに暗号化して kind:30078 に保存する・端末だけに保存する、を署名とリレーを差し替えて確かめる
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NostrEvent } from './types';
import { fakeNip44Decrypt, fakeNip44Encrypt } from './fakeNip44';

const ME = 'a'.repeat(64);
const RELAYS = { relays: [], withDefault: true };

const signer: { nip44?: { encrypt: (pk: string, s: string) => Promise<string>; decrypt: (pk: string, s: string) => Promise<string> } } = {};
const nip44 = {
	encrypt: async (_pk: string, text: string) => fakeNip44Encrypt(text),
	decrypt: async (_pk: string, text: string) => fakeNip44Decrypt(text)
};
(globalThis as unknown as { window: unknown }).window = { nostr: signer };

// localStorage の代わり（Node には無い）
const store = new Map<string, string>();
(globalThis as unknown as { localStorage: Partial<Storage> }).localStorage = {
	getItem: (k: string) => store.get(k) ?? null,
	setItem: (k: string, v: string) => void store.set(k, v),
	removeItem: (k: string) => void store.delete(k)
};

const state = {
	latest: undefined as NostrEvent | undefined,
	published: [] as { kind: number; content: string; tags: string[][]; created_at?: number }[]
};
vi.mock('./client', () => ({
	fetchLatest: vi.fn(async () => state.latest),
	publish: vi.fn(async (params: { kind: number; content: string; tags: string[][]; created_at?: number }) => {
		state.published.push(params);
		const event = { ...params, id: 'f'.repeat(64), pubkey: ME, created_at: params.created_at ?? 0, sig: '' };
		state.latest = event as NostrEvent;
		return event;
	}),
	replaceableCreatedAt: (latest?: { created_at: number }) => Math.max(1000, (latest?.created_at ?? 0) + 1)
}));

const { savedSearches, SAVED_SEARCHES_D } = await import('./savedSearches.svelte');

const ramen = { name: 'ラーメン', query: 'ラーメン', mentions: {}, from: '', scope: 'follows' as const, list: '', kinds: [1] };

beforeEach(() => {
	store.clear();
	state.latest = undefined;
	state.published = [];
	signer.nip44 = nip44;
	savedSearches.use(ME);
});

describe('保存（NIP-44 に対応しているとき）', () => {
	it('自分宛てに暗号化して kind:30078 に保存し、中身は平文で出さない', async () => {
		expect(await savedSearches.add(ramen, RELAYS)).toBe(true);
		expect(state.published).toHaveLength(1);
		const ev = state.published[0];
		expect(ev.kind).toBe(30078);
		expect(ev.tags).toEqual([['d', SAVED_SEARCHES_D]]);
		expect(ev.content).not.toContain('ラーメン');
		expect(JSON.parse(fakeNip44Decrypt(ev.content)).searches[0].query).toBe('ラーメン');
		expect(savedSearches.synced.map((s) => s.name)).toEqual(['ラーメン']);
	});

	it('同じ条件は保存しない', async () => {
		await savedSearches.add(ramen, RELAYS);
		expect(await savedSearches.add({ ...ramen, name: '別の名前' }, RELAYS)).toBe(false);
		expect(state.published).toHaveLength(1);
	});

	it('別の端末で足したものを消さずに足す', async () => {
		state.latest = {
			id: '1'.repeat(64),
			pubkey: ME,
			created_at: 500,
			kind: 30078,
			tags: [['d', SAVED_SEARCHES_D]],
			content: fakeNip44Encrypt(JSON.stringify({ searches: [{ ...ramen, id: 'other', query: 'うどん', name: 'うどん' }] })),
			sig: ''
		};
		await savedSearches.add(ramen, RELAYS);
		expect(savedSearches.synced.map((s) => s.name)).toEqual(['うどん', 'ラーメン']);
	});

	it('読み込んだ保存を復号して出し、名前を変える・外す', async () => {
		await savedSearches.add(ramen, RELAYS);
		savedSearches.use(ME);
		store.clear();
		savedSearches.use(ME);
		expect(savedSearches.items).toEqual([]);
		await savedSearches.load(ME, state.latest);
		const id = savedSearches.items[0].id;
		await savedSearches.rename(id, 'らーめん', RELAYS);
		expect(savedSearches.get(id)?.name).toBe('らーめん');
		await savedSearches.remove(id, RELAYS);
		expect(savedSearches.items).toEqual([]);
	});

	it('最新版が取れない（前に保存したものがある）ときは上書きしない', async () => {
		await savedSearches.add(ramen, RELAYS);
		state.latest = undefined;
		await expect(savedSearches.add({ ...ramen, query: 'うどん' }, RELAYS)).rejects.toThrow();
		expect(state.published).toHaveLength(1);
	});
});

describe('NIP-44 に対応していないとき', () => {
	it('この端末だけに保存し、リレーには送らない', async () => {
		signer.nip44 = undefined;
		expect(await savedSearches.add(ramen, RELAYS)).toBe(true);
		expect(state.published).toHaveLength(0);
		expect(savedSearches.local.map((s) => s.name)).toEqual(['ラーメン']);
		savedSearches.use(ME);
		expect(savedSearches.local.map((s) => s.name)).toEqual(['ラーメン']);
	});
});
