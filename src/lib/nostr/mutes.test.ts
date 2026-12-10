// ミュートの保存（setMuted）を、リレーと署名を差し替えて確かめる。
// 非公開の項目（暗号文）を消さずに書き直せるか、読めないときは保存しないか、を見る
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NostrEvent } from './types';
import { fakeNip44Decrypt, fakeNip44Encrypt } from './fakeNip44';

const ME = 'a'.repeat(64);
const A = '1'.repeat(64);
const B = '2'.repeat(64);
const C = '3'.repeat(64);

const client = vi.hoisted(() => ({
	latest: undefined as NostrEvent | undefined,
	published: [] as { kind: number; content: string; tags: string[][]; created_at?: number }[]
}));

vi.mock('./client', () => ({
	fetchLatest: vi.fn(async () => client.latest),
	publish: vi.fn(async (p: { kind: number; content: string; tags: string[][]; created_at?: number }) => {
		client.published.push(p);
		return { ...p, id: 'f'.repeat(64), pubkey: ME, created_at: p.created_at ?? 0, sig: '' };
	}),
	replaceableCreatedAt: (latest?: { created_at: number }) => Math.max(1000, (latest?.created_at ?? 0) + 1),
	subscribe: () => ({ update() {}, close() {} }),
	writeRelays: () => []
}));

// 暗号化の代わり：NIP-44 は形だけまねる（fakeNip44.ts）。NIP-04 は "…?iv=04" を付けるだけ
const signer = {
	nip44: {
		encrypt: vi.fn(async (_pk: string, text: string) => fakeNip44Encrypt(text)),
		decrypt: vi.fn(async (_pk: string, text: string) => fakeNip44Decrypt(text))
	},
	nip04: {
		encrypt: vi.fn(async (_pk: string, text: string) => `${text}?iv=04`),
		decrypt: vi.fn(async (_pk: string, text: string) => text.replace(/\?iv=04$/, ''))
	}
};
(globalThis as unknown as { window: unknown }).window = { nostr: signer };

// localStorage の代わり（Node には無い）
const store = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
	getItem: (k: string) => store.get(k) ?? null,
	setItem: (k: string, v: string) => void store.set(k, String(v)),
	removeItem: (k: string) => void store.delete(k),
	key: (i: number) => [...store.keys()][i] ?? null,
	clear: () => store.clear(),
	get length() {
		return store.size;
	}
};

const { setMuted, restoreMutes, loadMuteList, mutedPubkeys, isPrivateMute, muteState, forgetPrivateMutes } = await import(
	'./mutes.svelte'
);

function list(tags: string[][], content = '', created_at = 100): NostrEvent {
	return { id: `${created_at}`.padStart(64, '0'), pubkey: ME, created_at, kind: 10000, tags, content, sig: '' };
}

const enc44 = (tags: string[][]) => fakeNip44Encrypt(JSON.stringify(tags));
const privateOf = (content: string) => JSON.parse(fakeNip44Decrypt(content)) as string[][];

beforeEach(() => {
	client.latest = undefined;
	client.published = [];
	store.clear();
	vi.clearAllMocks();
	restoreMutes(ME);
});

describe('setMuted', () => {
	it('追加は非公開の末尾。公開の項目と、ほかの非公開の項目（word など）は残す', async () => {
		client.latest = list([['p', A], ['t', 'nostr']], enc44([['p', B], ['word', 'spam']]));
		await setMuted('p', C, true);
		expect(client.published).toHaveLength(1);
		const ev = client.published[0];
		expect(ev.kind).toBe(10000);
		expect(ev.tags).toEqual([['p', A], ['t', 'nostr']]);
		expect(privateOf(ev.content)).toEqual([['p', B], ['word', 'spam'], ['p', C]]);
		expect(ev.created_at).toBe(1000);
		expect([...mutedPubkeys].sort()).toEqual([A, B, C]);
		expect(isPrivateMute('p', C)).toBe(true);
		expect(isPrivateMute('p', A)).toBe(false);
	});

	it('解除は公開・非公開の両方から外す', async () => {
		client.latest = list([['p', A], ['t', 'nostr']], enc44([['p', B], ['word', 'spam']]));
		await setMuted('p', A, false);
		expect(client.published[0].tags).toEqual([['t', 'nostr']]);
		expect(privateOf(client.published[0].content)).toEqual([['p', B], ['word', 'spam']]);

		client.published = [];
		client.latest = list([['t', 'nostr']], enc44([['p', B]]), 2000);
		await setMuted('p', B, false);
		expect(client.published[0].content).toBe('');
		expect(client.published[0].tags).toEqual([['t', 'nostr']]);
	});

	it('NIP-04 の暗号文も読み、書き直すときは NIP-44 にする', async () => {
		client.latest = list([], `${JSON.stringify([['p', B]])}?iv=04`);
		await setMuted('e', C, true);
		expect(signer.nip04.decrypt).toHaveBeenCalled();
		expect(client.published[0].content).toBe(enc44([['p', B], ['e', C]]));
	});

	it('もうミュートしているものは送らない', async () => {
		client.latest = list([['p', A]]);
		await setMuted('p', A, true);
		expect(client.published).toHaveLength(0);
	});

	it('非公開の項目が読めないときは保存しない（消してしまわないため）', async () => {
		client.latest = list([['p', A]], enc44([['p', B]]));
		signer.nip44.decrypt.mockImplementationOnce(async () => {
			throw new Error('復号できません');
		});
		await expect(setMuted('p', C, true)).rejects.toThrow('復号できません');
		expect(client.published).toHaveLength(0);
		expect(muteState.busy).toBe(false);
	});

	it('content が暗号文の形でなければ、署名アプリに依頼せずに読めないとし、保存もしない', async () => {
		client.latest = list([['p', A]], 'こわれた暗号文');
		await expect(setMuted('p', C, true)).rejects.toThrow('暗号文の形になっていません');
		expect(signer.nip44.decrypt).not.toHaveBeenCalled();
		expect(client.published).toHaveLength(0);
		expect(muteState.busy).toBe(false);
	});

	it('前に読めたリストが取得できないときは保存しない', async () => {
		await loadMuteList(ME, list([['p', A]]));
		client.latest = undefined;
		await expect(setMuted('p', C, true)).rejects.toThrow('取得できませんでした');
		expect(client.published).toHaveLength(0);
	});

	it('リストがまだ無ければ新しく作る（非公開で）', async () => {
		await setMuted('p', C, true);
		expect(client.published[0].tags).toEqual([]);
		expect(privateOf(client.published[0].content)).toEqual([['p', C]]);
	});
});

describe('loadMuteList', () => {
	it('公開の項目と、復号した非公開の項目の両方を使う', async () => {
		await loadMuteList(ME, list([['p', A]], enc44([['p', B]])));
		expect([...mutedPubkeys].sort()).toEqual([A, B]);
		expect(muteState.privateError).toBe('');
	});

	it('復号できなければ公開の項目だけ使い、理由を残す', async () => {
		signer.nip44.decrypt.mockImplementationOnce(async () => {
			throw new Error('復号できません');
		});
		await loadMuteList(ME, list([['p', A]], enc44([['p', B]])));
		expect([...mutedPubkeys]).toEqual([A]);
		expect(muteState.privateError).toContain('復号できません');
	});

	it('content が暗号文の形でなければ、署名アプリに依頼せずに公開の項目だけ使い、理由を残す', async () => {
		await loadMuteList(ME, list([['p', A]], 'こわれた暗号文'));
		expect(signer.nip44.decrypt).not.toHaveBeenCalled();
		expect([...mutedPubkeys]).toEqual([A]);
		expect(muteState.privateError).toContain('暗号文の形になっていません');
	});

	it('古い版では上書きしない', async () => {
		await loadMuteList(ME, list([['p', A]], '', 200));
		await loadMuteList(ME, list([['p', B]], '', 100));
		expect([...mutedPubkeys]).toEqual([A]);
	});

	it('同じ版を続けて読み込んでも、復号を依頼するのは1回', async () => {
		const ev = list([['p', A]], enc44([['p', B]]));
		await Promise.all([loadMuteList(ME, ev), loadMuteList(ME, ev)]);
		await loadMuteList(ME, ev);
		expect(signer.nip44.decrypt).toHaveBeenCalledTimes(1);
		expect([...mutedPubkeys].sort()).toEqual([A, B]);
	});
});

describe('端末への保存', () => {
	const V3 = `okra.mutes.v3:${ME}`;
	const V2 = `okra.mutes.v2:${ME}`;

	it('イベントと、その版を復号した非公開の項目を保存する', async () => {
		const ev = list([['p', A]], enc44([['p', B]]));
		await loadMuteList(ME, ev);
		expect([...store.keys()]).toEqual([V3]);
		expect(JSON.parse(store.get(V3)!)).toEqual({ event: ev, privateTags: [['p', B]] });
	});

	it('復号できなかったときは保存しない（次に開いたときにもう一度復号する）', async () => {
		signer.nip44.decrypt.mockRejectedValueOnce(new Error('denied'));
		await loadMuteList(ME, list([['p', A]], enc44([['p', B]])));
		expect(muteState.privateError).not.toBe('');
		expect(store.has(V3)).toBe(false);
	});

	it('前に復号した版なら、開き直しても復号を依頼せずに非公開の項目まで隠す', async () => {
		await loadMuteList(ME, list([['p', A]], enc44([['p', B]])));
		expect(signer.nip44.decrypt).toHaveBeenCalledTimes(1);
		restoreMutes(ME);
		expect([...mutedPubkeys].sort()).toEqual([A, B]);
		expect(isPrivateMute('p', B)).toBe(true);
		// 同じ版が届いても復号しない
		await loadMuteList(ME, list([['p', A]], enc44([['p', B]])));
		expect(signer.nip44.decrypt).toHaveBeenCalledTimes(1);
	});

	it('ほかの端末で変えた新しい版が届いたら、復号し直す', async () => {
		await loadMuteList(ME, list([['p', A]], enc44([['p', B]])));
		restoreMutes(ME);
		await loadMuteList(ME, list([['p', A]], enc44([['p', B], ['p', C]]), 200));
		expect(signer.nip44.decrypt).toHaveBeenCalledTimes(2);
		expect([...mutedPubkeys].sort()).toEqual([A, B, C]);
		expect(JSON.parse(store.get(V3)!).privateTags).toEqual([['p', B], ['p', C]]);
	});

	it('前に復号した版のまま、復号せずにミュートを足せる（非公開の項目を消さない）', async () => {
		const ev = list([['p', A]], enc44([['p', B]]));
		await loadMuteList(ME, ev);
		restoreMutes(ME);
		client.latest = ev;
		await setMuted('p', C, true);
		expect(signer.nip44.decrypt).toHaveBeenCalledTimes(1);
		expect(privateOf(client.published[0].content)).toEqual([['p', B], ['p', C]]);
	});

	it('ログアウトしたら、復号した非公開の項目を端末から消す（イベントは暗号文のまま残す）', async () => {
		const ev = list([['p', A]], enc44([['p', B]]));
		await loadMuteList(ME, ev);
		forgetPrivateMutes();
		expect(JSON.parse(store.get(V3)!)).toEqual({ event: ev });
		// 次にログインしたときは、公開の項目はすぐに、非公開の項目は復号し直してから隠す
		restoreMutes(ME);
		expect([...mutedPubkeys]).toEqual([A]);
		await vi.waitFor(() => expect([...mutedPubkeys].sort()).toEqual([A, B]));
		expect(signer.nip44.decrypt).toHaveBeenCalledTimes(2);
	});

	it('前の形式（v2。イベントだけ）の保存も読み、復号してから v3 で保存し直す', async () => {
		store.set(V2, JSON.stringify(list([['p', A]], enc44([['p', B]]))));
		restoreMutes(ME);
		expect([...mutedPubkeys]).toEqual([A]);
		await vi.waitFor(() => expect([...mutedPubkeys].sort()).toEqual([A, B]));
		expect(isPrivateMute('p', B)).toBe(true);
		expect([...store.keys()]).toEqual([V3]);
		expect(JSON.parse(store.get(V3)!).privateTags).toEqual([['p', B]]);
	});

	it('復号が済む前にミュートしても、非公開の項目を消さない', async () => {
		const ev = list([['p', A]], enc44([['p', B]]));
		store.set(V2, JSON.stringify(ev));
		client.latest = ev;
		// 復号に時間がかかる署名方法（リモート署名など）のつもり
		signer.nip44.decrypt.mockImplementationOnce(
			(_pk: string, text: string) => new Promise((ok) => setTimeout(() => ok(fakeNip44Decrypt(text)), 30))
		);
		restoreMutes(ME);
		expect([...mutedPubkeys]).toEqual([A]);
		await setMuted('p', C, true);
		expect(signer.nip44.decrypt).toHaveBeenCalledTimes(1);
		expect(privateOf(client.published[0].content)).toEqual([['p', B], ['p', C]]);
	});

	it('前の形式（平文の非公開の項目）の保存は、どのアカウントの分も消す', () => {
		store.set(`okra.mutes.v1:${ME}`, JSON.stringify({ event: list([]), privateTags: [['p', B]] }));
		store.set(`okra.mutes.v1:${A}`, '{}');
		store.set('okra.settings', '{}');
		restoreMutes(ME);
		expect([...store.keys()]).toEqual(['okra.settings']);
	});
});
