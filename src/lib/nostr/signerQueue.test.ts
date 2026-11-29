// 署名アプリへの頼み（非公開の項目の暗号化・復号、署名）を1件ずつにするか確かめる。
// Nostash（NIP-07）は同時に頼むと返事が別の頼みに届く（https://github.com/tyiu/nostash/issues/1）ので、そのまねをする
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeNip44Decrypt, fakeNip44Encrypt } from './fakeNip44';

const ME = 'a'.repeat(64);
const A = '1'.repeat(64);
const B = '2'.repeat(64);
const C = '3'.repeat(64);

// Nostash のまね：返事の宛先を1つの変数に入れる（署名・暗号化・復号で同じもの）ので、前の頼みが終わる前に
// 次を頼むと、前の頼みの返事が次の頼みに届き、前の頼みには返事が来ない。暗号化は NIP-44 の形だけまねる（fakeNip44.ts）
let replyTo: ((value: unknown) => void) | undefined;
let asking = 0;
let mostAtOnce = 0;
function nostashLike<A extends unknown[], R>(answer: (...args: A) => R) {
	return vi.fn(
		(...args: A) =>
			new Promise<R>((resolve) => {
				replyTo = resolve as (value: unknown) => void;
				asking++;
				mostAtOnce = Math.max(mostAtOnce, asking);
				setTimeout(() => {
					asking--;
					replyTo?.(answer(...args));
				}, 5);
			})
	);
}
const signer = {
	// nostr-login が覚えている公開鍵を返すだけ（拡張機能には頼まない）
	getPublicKey: async () => ME,
	signEvent: nostashLike((event: Record<string, unknown>) => ({ ...event, id: 'e'.repeat(64), sig: 's'.repeat(128) })),
	nip44: {
		encrypt: nostashLike((_pk: string, text: string) => fakeNip44Encrypt(text)),
		decrypt: nostashLike((_pk: string, text: string) => fakeNip44Decrypt(text))
	}
};
(globalThis as unknown as { window: unknown }).window = { nostr: signer };

const { decryptPrivateTags, encryptPrivateTags } = await import('./privateItems');
const { signEvent } = await import('./client');
const { auth } = await import('../stores/auth.svelte');

const enc = (tags: string[][]) => fakeNip44Encrypt(JSON.stringify(tags));

beforeEach(() => {
	mostAtOnce = 0;
	// 前のテストで使わなかった mockImplementationOnce も消し、Nostash のまねに戻す
	signer.signEvent.mockReset();
	signer.nip44.decrypt.mockReset();
	signer.nip44.encrypt.mockReset();
});

afterEach(() => {
	vi.useRealTimers();
	auth.method = '';
});

describe('Nostash のまね', () => {
	it('同時に頼むと、前の頼みの返事が次の頼みに届く（直さないとこうなる）', async () => {
		void signer.nip44.decrypt(ME, enc([['p', A]]));
		const second = await signer.nip44.decrypt(ME, enc([['p', B]]));
		expect(JSON.parse(second)).toEqual([['p', A]]);
		// 残りの返事（宛先はもう無い）が次のテストの頼みに届かないように待つ
		await vi.waitFor(() => expect(asking).toBe(0));
	});
});

describe('1件ずつ頼む', () => {
	it('ミュート・ブックマーク・フォローセットを一度に復号しても、それぞれ自分の中身になる', async () => {
		const results = await Promise.all([
			decryptPrivateTags(enc([['p', A]]), ME),
			decryptPrivateTags(enc([['p', B]]), ME),
			decryptPrivateTags(enc([['p', C]]), ME)
		]);
		expect(results).toEqual([[['p', A]], [['p', B]], [['p', C]]]);
		expect(signer.nip44.decrypt).toHaveBeenCalledTimes(3);
		expect(mostAtOnce).toBe(1);
	});

	it('暗号化と復号も同時には頼まない', async () => {
		const [plain, cipher] = await Promise.all([
			decryptPrivateTags(enc([['p', A]]), ME),
			encryptPrivateTags([['p', B]], ME, '非公開でミュート')
		]);
		expect(plain).toEqual([['p', A]]);
		expect(cipher).toBe(enc([['p', B]]));
		expect(mostAtOnce).toBe(1);
	});

	it('署名も、復号やほかの署名と同時には頼まない', async () => {
		const [plain, post, reaction] = await Promise.all([
			decryptPrivateTags(enc([['p', A]]), ME),
			signEvent({ kind: 1, content: 'こんにちは', tags: [] }),
			signEvent({ kind: 7, content: '+', tags: [['e', B]] })
		]);
		expect(plain).toEqual([['p', A]]);
		expect(post).toMatchObject({ kind: 1, content: 'こんにちは', pubkey: ME, sig: 's'.repeat(128) });
		expect(reaction).toMatchObject({ kind: 7, content: '+', tags: [['e', B]], pubkey: ME });
		expect(signer.signEvent).toHaveBeenCalledTimes(2);
		expect(mostAtOnce).toBe(1);
	});

	it('前の頼みが失敗しても、次の頼みは止まらない', async () => {
		signer.nip44.decrypt.mockImplementationOnce(() => Promise.reject(new Error('復号できません')));
		const [first, second] = await Promise.allSettled([
			decryptPrivateTags(enc([['p', A]]), ME),
			decryptPrivateTags(enc([['p', B]]), ME)
		]);
		expect(first).toMatchObject({ status: 'rejected', reason: new Error('復号できません') });
		expect(second).toEqual({ status: 'fulfilled', value: [['p', B]] });
	});

	it('返事が来ない頼みは10秒で待つのをやめて次を頼む（その頼みは70秒で時間切れ）。待ち時間は頼んだときから数える', async () => {
		vi.useFakeTimers();
		// 1件目は返事が来ない（Nostash は復号に失敗すると返事をしない）。2件目は返事に65秒かかる（承認を待つなど）
		signer.nip44.decrypt.mockImplementationOnce(() => new Promise<string>(() => {}));
		signer.nip44.decrypt.mockImplementationOnce(
			(_pk: string, text: string) => new Promise<string>((ok) => setTimeout(() => ok(fakeNip44Decrypt(text)), 65_000))
		);
		const first = decryptPrivateTags(enc([['p', A]]), ME);
		const second = decryptPrivateTags(enc([['p', B]]), ME);
		const firstFailed = expect(first).rejects.toThrow('非公開の項目の復号がタイムアウトしました');
		await vi.advanceTimersByTimeAsync(9_999);
		expect(signer.nip44.decrypt).toHaveBeenCalledTimes(1);
		// 1件目を頼んでから10秒たっても返事が無いので、2件目を頼む
		await vi.advanceTimersByTimeAsync(1);
		expect(signer.nip44.decrypt).toHaveBeenCalledTimes(2);
		// 1件目は頼んでから70秒で時間切れ
		await vi.advanceTimersByTimeAsync(60_000);
		await firstFailed;
		// 2件目は頼んでから65秒後（最初から数えると75秒）に返事が来る。時間切れにしない
		await vi.advanceTimersByTimeAsync(5_000);
		await expect(second).resolves.toEqual([['p', B]]);
	});

	it('NIP-46（nostr-login の connect）は前の頼みを待たずに頼む（同時に頼んでもずれない）', async () => {
		auth.method = 'connect';
		signer.nip44.decrypt.mockImplementationOnce(async (_pk: string, text: string) => fakeNip44Decrypt(text));
		signer.nip44.decrypt.mockImplementationOnce(async (_pk: string, text: string) => fakeNip44Decrypt(text));
		const first = decryptPrivateTags(enc([['p', A]]), ME);
		const second = decryptPrivateTags(enc([['p', B]]), ME);
		// どちらの返事も待たないうちに、2件とも頼んでいる
		expect(signer.nip44.decrypt).toHaveBeenCalledTimes(2);
		expect(await Promise.all([first, second])).toEqual([[['p', A]], [['p', B]]]);
	});
});
