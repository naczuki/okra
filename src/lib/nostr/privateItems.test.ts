// 非公開の項目の暗号化・復号を、署名アプリに1件ずつ頼むか確かめる。
// Nostash（NIP-07）は同時に頼むと返事が別の頼みに届く（https://github.com/tyiu/nostash/issues/1）ので、そのまねをする
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ME = 'a'.repeat(64);
const A = '1'.repeat(64);
const B = '2'.repeat(64);
const C = '3'.repeat(64);

// Nostash のまね：返事の宛先を1つの変数に入れるので、前の頼みが終わる前に次を頼むと、
// 前の頼みの返事が次の頼みに届き、前の頼みには返事が来ない。暗号化は "44:" を付けるだけ
let replyTo: ((text: string) => void) | undefined;
let asking = 0;
let mostAtOnce = 0;
function nostashLike(answer: (text: string) => string) {
	return vi.fn(
		(_pk: string, text: string) =>
			new Promise<string>((resolve) => {
				replyTo = resolve;
				asking++;
				mostAtOnce = Math.max(mostAtOnce, asking);
				setTimeout(() => {
					asking--;
					replyTo?.(answer(text));
				}, 5);
			})
	);
}
const signer = {
	nip44: {
		encrypt: nostashLike((text) => `44:${text}`),
		decrypt: nostashLike((text) => text.slice(3))
	}
};
(globalThis as unknown as { window: unknown }).window = { nostr: signer };

const { decryptPrivateTags, encryptPrivateTags } = await import('./privateItems');

const enc = (tags: string[][]) => `44:${JSON.stringify(tags)}`;

beforeEach(() => {
	mostAtOnce = 0;
	signer.nip44.decrypt.mockClear();
	signer.nip44.encrypt.mockClear();
});

afterEach(() => {
	vi.useRealTimers();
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

	it('前の頼みが失敗しても、次の頼みは止まらない', async () => {
		signer.nip44.decrypt.mockImplementationOnce(() => Promise.reject(new Error('復号できません')));
		const [first, second] = await Promise.allSettled([
			decryptPrivateTags(enc([['p', A]]), ME),
			decryptPrivateTags(enc([['p', B]]), ME)
		]);
		expect(first).toMatchObject({ status: 'rejected', reason: new Error('復号できません') });
		expect(second).toEqual({ status: 'fulfilled', value: [['p', B]] });
	});

	it('返事が来ない頼みは時間切れで諦めて次へ進む。待ち時間は署名アプリに頼んだときから数える', async () => {
		vi.useFakeTimers();
		// 1件目は返事が来ない（Nostash は復号に失敗すると返事をしない）。2件目は返事に60秒かかる（承認を待つなど）
		signer.nip44.decrypt.mockImplementationOnce(() => new Promise<string>(() => {}));
		signer.nip44.decrypt.mockImplementationOnce(
			(_pk: string, text: string) => new Promise<string>((ok) => setTimeout(() => ok(text.slice(3)), 60_000))
		);
		const first = decryptPrivateTags(enc([['p', A]]), ME);
		const second = decryptPrivateTags(enc([['p', B]]), ME);
		const firstFailed = expect(first).rejects.toThrow('非公開の項目の復号がタイムアウトしました');
		await vi.advanceTimersByTimeAsync(0);
		expect(signer.nip44.decrypt).toHaveBeenCalledTimes(1);
		// 待ち時間（70秒）が過ぎると1件目を諦めて、2件目を頼む
		await vi.advanceTimersByTimeAsync(70_000);
		await firstFailed;
		expect(signer.nip44.decrypt).toHaveBeenCalledTimes(2);
		// 2件目は頼んでから60秒後に返事が来る（最初から数えると130秒だが、時間切れにしない）
		await vi.advanceTimersByTimeAsync(60_000);
		await expect(second).resolves.toEqual([['p', B]]);
	});
});
