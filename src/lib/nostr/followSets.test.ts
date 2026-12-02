// フォローセット（NIP-51 kind:30000）の非公開の人を、署名を差し替えて復号できるか確かめる
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NostrEvent } from './types';
import { fakeNip44Decrypt, fakeNip44Encrypt } from './fakeNip44';

const ME = 'a'.repeat(64);
const A = '1'.repeat(64);
const B = '2'.repeat(64);
const C = '3'.repeat(64);

// 暗号化の代わり：NIP-44 の形だけまねる（fakeNip44.ts）
const signer = {
	nip44: {
		encrypt: vi.fn(async (_pk: string, text: string) => fakeNip44Encrypt(text)),
		decrypt: vi.fn(async (_pk: string, text: string) => fakeNip44Decrypt(text))
	}
};
(globalThis as unknown as { window: unknown }).window = { nostr: signer };

const {
	clearFollowSetSecrets,
	decryptFollowSets,
	followSetDecrypted,
	followSetError,
	followSetMembers,
	hasPrivateMembers,
	isFollowSet,
	listedFollowSets,
	privatePubkeys
} = await import('./followSets.svelte');

let n = 0;
function set(tags: string[][], content = '', pubkey = ME, d?: string): NostrEvent {
	n++;
	return {
		id: n.toString(16).padStart(64, '0'),
		pubkey,
		created_at: 1000,
		kind: 30000,
		tags: [['d', d ?? `list-${n}`], ...tags],
		content,
		sig: ''
	};
}
const enc = (tags: string[][]) => fakeNip44Encrypt(JSON.stringify(tags));
const settle = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
	clearFollowSetSecrets();
	signer.nip44.decrypt.mockClear();
});

describe('privatePubkeys', () => {
	it('p タグの公開鍵（64桁の16進）だけを取る', () => {
		expect(privatePubkeys([['p', A], ['t', 'nostr'], ['p', 'zz'], ['p', B, 'wss://r']])).toEqual([A, B]);
	});
});

describe('isFollowSet', () => {
	it('人（公開の p タグ）か非公開の項目（暗号文）があるものはリスト', () => {
		expect(isFollowSet(set([['p', A]]))).toBe(true);
		expect(isFollowSet(set([], enc([['p', B]])))).toBe(true);
	});

	it('NIP-51 で使わなくなった d が "mute" のものは出さない（今はミュートリスト kind:10000）', () => {
		expect(isFollowSet(set([['p', A]], enc([['p', B]]), ME, 'mute'))).toBe(false);
	});

	it('昔のクライアントが平文の時刻だけを入れたもの（d が notifications/lastOpened など）は出さない', () => {
		expect(isFollowSet(set([], '1697953231', ME, 'notifications/lastOpened'))).toBe(false);
		expect(isFollowSet(set([], '1679175853', ME, 'chats/null/lastOpened'))).toBe(false);
		expect(isFollowSet(set([]))).toBe(false);
	});
});

describe('decryptFollowSets', () => {
	it('非公開の人を復号して、公開の人と合わせる（重複は除く）', async () => {
		const s = set([['p', A]], enc([['p', B], ['p', A]]));
		expect(followSetMembers(s)).toEqual([A]);
		expect(followSetDecrypted(s)).toBe(false);
		expect(hasPrivateMembers(s)).toBe(true);
		decryptFollowSets(ME, [s]);
		await settle();
		expect(followSetDecrypted(s)).toBe(true);
		expect(followSetMembers(s)).toEqual([A, B]);
		expect(hasPrivateMembers(s)).toBe(true);
	});

	it('非公開の人だけのリストも読める。同じ版は1回だけ復号する', async () => {
		const s = set([], enc([['p', C]]));
		decryptFollowSets(ME, [s]);
		decryptFollowSets(ME, [s]);
		await settle();
		expect(followSetMembers(s)).toEqual([C]);
		expect(signer.nip44.decrypt).toHaveBeenCalledTimes(1);
	});

	it('非公開の項目が無いもの・ほかの人のものは復号しない', async () => {
		const plain = set([['p', A]]);
		const other = set([], enc([['p', B]]), B);
		decryptFollowSets(ME, [plain, other]);
		await settle();
		expect(signer.nip44.decrypt).not.toHaveBeenCalled();
		expect(followSetDecrypted(plain)).toBe(true);
		expect(hasPrivateMembers(plain)).toBe(false);
		expect(followSetMembers(other)).toEqual([]);
	});

	it('復号して人がいなければ、非公開の人はいないとみなす', async () => {
		const s = set([['p', A]], enc([['t', 'nostr']]));
		decryptFollowSets(ME, [s]);
		await settle();
		expect(hasPrivateMembers(s)).toBe(false);
		expect(followSetMembers(s)).toEqual([A]);
	});

	it('content が暗号文の形でなければ、非公開の項目は無いものとして復号を依頼しない', async () => {
		const s = set([['p', A]], '1697953231');
		decryptFollowSets(ME, [s]);
		await settle();
		expect(signer.nip44.decrypt).not.toHaveBeenCalled();
		expect(followSetDecrypted(s)).toBe(true);
		expect(hasPrivateMembers(s)).toBe(false);
		expect(followSetMembers(s)).toEqual([A]);
	});

	it('読めなければ公開の人だけで、理由を残す', async () => {
		const s = set([['p', A]], enc([['p', B]]));
		signer.nip44.decrypt.mockImplementationOnce(async () => {
			throw new Error('復号できません');
		});
		decryptFollowSets(ME, [s]);
		await settle();
		expect(followSetDecrypted(s)).toBe(false);
		expect(followSetError(s)).toBe('復号できません');
		expect(followSetMembers(s)).toEqual([A]);
	});

	it('ログアウトしたら復号した中身を捨てる', async () => {
		const s = set([], enc([['p', B]]));
		decryptFollowSets(ME, [s]);
		await settle();
		clearFollowSetSecrets();
		expect(followSetMembers(s)).toEqual([]);
	});
});

describe('listedFollowSets（リストタブ・検索画面に出すリスト）', () => {
	beforeEach(() => clearFollowSetSecrets());

	it('名前（無ければ d）の順に並べ、名前も人もいないリストは出さない', () => {
		const b = set([['title', 'ぶどう'], ['p', A]]);
		const a = set([['title', 'あんず']]);
		const noName = set([['p', B]], '', ME, 'zzz');
		const empty = set([], '', ME, 'empty');
		expect(listedFollowSets([b, empty, noName, a]).map((l) => l.id)).toEqual([noName.id, a.id, b.id]);
	});
});
