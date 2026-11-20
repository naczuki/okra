// ミュートの保存（setMuted）を、リレーと署名を差し替えて確かめる。
// 非公開の項目（暗号文）を消さずに書き直せるか、読めないときは保存しないか、を見る
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NostrEvent } from './types';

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

// 暗号化の代わり：NIP-44 は "44:"、NIP-04 は "…?iv=04" を付けるだけ
const signer = {
	nip44: {
		encrypt: vi.fn(async (_pk: string, text: string) => `44:${text}`),
		decrypt: vi.fn(async (_pk: string, text: string) => {
			if (!text.startsWith('44:')) throw new Error('復号できません');
			return text.slice(3);
		})
	},
	nip04: {
		encrypt: vi.fn(async (_pk: string, text: string) => `${text}?iv=04`),
		decrypt: vi.fn(async (_pk: string, text: string) => text.replace(/\?iv=04$/, ''))
	}
};
(globalThis as unknown as { window: unknown }).window = { nostr: signer };

const { setMuted, restoreMutes, loadMuteList, mutedPubkeys, isPrivateMute, muteState } = await import(
	'./mutes.svelte'
);

function list(tags: string[][], content = '', created_at = 100): NostrEvent {
	return { id: `${created_at}`.padStart(64, '0'), pubkey: ME, created_at, kind: 10000, tags, content, sig: '' };
}

const enc44 = (tags: string[][]) => `44:${JSON.stringify(tags)}`;
const privateOf = (content: string) => JSON.parse(content.replace(/^44:/, '')) as string[][];

beforeEach(() => {
	client.latest = undefined;
	client.published = [];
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
		client.latest = list([['p', A]], 'こわれた暗号文');
		await expect(setMuted('p', C, true)).rejects.toThrow('復号できません');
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
		await loadMuteList(ME, list([['p', A]], 'こわれた暗号文'));
		expect([...mutedPubkeys]).toEqual([A]);
		expect(muteState.privateError).toContain('復号できません');
	});

	it('古い版では上書きしない', async () => {
		await loadMuteList(ME, list([['p', A]], '', 200));
		await loadMuteList(ME, list([['p', B]], '', 100));
		expect([...mutedPubkeys]).toEqual([A]);
	});
});
