// 復号した非公開の項目を版ごとに端末に覚える（privateCache.ts）：同じ版なら署名アプリに復号を依頼しない・
// 版が変われば復号し直す・ほかの人のリストや見るだけのログインでは覚えない・ログアウトで消す、を確かめる
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NostrEvent } from './types';

const ME = 'a'.repeat(64);
const OTHER = 'b'.repeat(64);

// localStorage の代わり（Node には無い）
const store = new Map<string, string>();
(globalThis as unknown as { localStorage: Partial<Storage> }).localStorage = {
	getItem: (k: string) => store.get(k) ?? null,
	setItem: (k: string, v: string) => void store.set(k, v),
	removeItem: (k: string) => void store.delete(k),
	key: (i: number) => [...store.keys()][i] ?? null,
	get length() {
		return store.size;
	}
};

const readOnly = vi.hoisted(() => ({ on: false }));
vi.mock('../stores/readOnly', () => ({ isReadOnly: () => readOnly.on }));

// 暗号文の代わりに「enc:」＋JSON を使う
const decrypt = vi.hoisted(() => vi.fn());
vi.mock('./privateItems', () => ({ decryptPrivateTags: decrypt }));

const { cachedPrivateTags, decryptPrivateTagsCached, forgetAllPrivateTags, rememberPrivateTags } = await import(
	'./privateCache'
);

const ev = (id: string, tags: string[][], created_at = 100, pubkey = ME, kind = 10003): NostrEvent => ({
	id: id.padStart(64, '0'),
	pubkey,
	created_at,
	kind,
	tags,
	content: `enc:${JSON.stringify(tags)}`,
	sig: ''
});

beforeEach(() => {
	store.clear();
	readOnly.on = false;
	decrypt.mockReset();
	decrypt.mockImplementation(async (content: string) => JSON.parse(content.slice(4)) as string[][]);
});

describe('decryptPrivateTagsCached', () => {
	it('同じ版は2回目から署名アプリに依頼しない', async () => {
		const e = ev('1', [['p', OTHER]]);
		expect(await decryptPrivateTagsCached(e, ME)).toEqual([['p', OTHER]]);
		expect(await decryptPrivateTagsCached(e, ME)).toEqual([['p', OTHER]]);
		expect(decrypt).toHaveBeenCalledTimes(1);
	});

	it('版が変われば復号し直し、新しい版だけを覚える', async () => {
		await decryptPrivateTagsCached(ev('1', [['p', OTHER]], 100), ME);
		const next = ev('2', [['e', 'x']], 200);
		expect(await decryptPrivateTagsCached(next, ME)).toEqual([['e', 'x']]);
		expect(decrypt).toHaveBeenCalledTimes(2);
		expect(cachedPrivateTags(ev('1', [['p', OTHER]], 100), ME)).toBeUndefined();
		expect(cachedPrivateTags(next, ME)).toEqual([['e', 'x']]);
	});

	it('古い版では新しい版の覚えを上書きしない', async () => {
		const next = ev('2', [['e', 'x']], 200);
		await decryptPrivateTagsCached(next, ME);
		await decryptPrivateTagsCached(ev('1', [['p', OTHER]], 100), ME);
		expect(cachedPrivateTags(next, ME)).toEqual([['e', 'x']]);
	});

	it('d の違うリストは別々に覚える', async () => {
		const a = { ...ev('1', [['p', OTHER]], 100, ME, 30007), tags: [['d', '7']] };
		const b = { ...ev('2', [['p', ME]], 100, ME, 30007), tags: [['d', '6']] };
		await decryptPrivateTagsCached(a, ME);
		await decryptPrivateTagsCached(b, ME);
		expect(cachedPrivateTags(a, ME)).toEqual([['p', OTHER]]);
		expect(cachedPrivateTags(b, ME)).toEqual([['p', ME]]);
	});

	it('ほかの人のリスト・見るだけのログインでは覚えない', async () => {
		await decryptPrivateTagsCached(ev('1', [['p', OTHER]], 100, OTHER), ME);
		readOnly.on = true;
		decrypt.mockResolvedValue([]);
		await decryptPrivateTagsCached(ev('2', [['p', OTHER]]), ME);
		expect(store.size).toBe(0);
	});

	it('復号できなかったものは覚えない', async () => {
		decrypt.mockRejectedValue(new Error('denied'));
		await expect(decryptPrivateTagsCached(ev('1', [['p', OTHER]]), ME)).rejects.toThrow('denied');
		expect(store.size).toBe(0);
	});
});

describe('forgetAllPrivateTags', () => {
	it('どのアカウントの分も消し、ほかの保存は残す', () => {
		rememberPrivateTags(ev('1', [['p', OTHER]]), ME, [['p', OTHER]]);
		rememberPrivateTags(ev('2', [['p', ME]], 100, OTHER), OTHER, [['p', ME]]);
		store.set('okra.settings', '{}');
		forgetAllPrivateTags();
		expect([...store.keys()]).toEqual(['okra.settings']);
	});
});
