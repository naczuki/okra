// 署名の確かめを繰り返さない（verifyCache.ts）
import { describe, expect, it, vi } from 'vitest';
import { finalizeEvent, generateSecretKey, verifyEvent } from 'nostr-tools/pure';
import { cachedVerifier } from './verifyCache';
import type { NostrEvent } from './types';

const sk = generateSecretKey();
const make = (content: string): NostrEvent =>
	finalizeEvent({ kind: 1, created_at: 1795570000, tags: [], content }, sk) as NostrEvent;

describe('cachedVerifier', () => {
	it('同じイベントは一度だけ確かめ、2回目からは同じ結果を返す', async () => {
		const verify = vi.fn(async (e: NostrEvent) => verifyEvent({ ...e } as never));
		const v = cachedVerifier(verify);
		const e = make('a');
		expect(await Promise.all([v(e), v({ ...e }), v({ ...e })])).toEqual([true, true, true]);
		expect(verify).toHaveBeenCalledTimes(1);
	});

	it('ID と署名が同じでも、中身を書き換えたものは通さない', async () => {
		const verify = vi.fn(async (e: NostrEvent) => verifyEvent({ ...e } as never));
		const v = cachedVerifier(verify);
		const e = make('a');
		expect(await v(e)).toBe(true);
		expect(await v({ ...e, content: 'b' })).toBe(false);
		expect(await v({ ...e, tags: [['p', 'x']] })).toBe(false);
	});

	it('初めて届いたものでも、ID が中身と合わなければ通さない（署名を確かめる前に落とす）', async () => {
		const verify = vi.fn(async () => true);
		const v = cachedVerifier(verify);
		const real = make('本物');
		const fake = make('偽物');
		expect(await v({ ...fake, id: real.id })).toBe(false);
		expect(verify).not.toHaveBeenCalled();
		expect(await v(real)).toBe(true);
	});

	it('通らなかったものは覚えず、次も確かめる', async () => {
		const verify = vi.fn(async () => false);
		const v = cachedVerifier(verify);
		const e = make('a');
		expect(await v(e)).toBe(false);
		expect(await v(e)).toBe(false);
		expect(verify).toHaveBeenCalledTimes(2);
	});

	it('上限を超えたら古いものから忘れる', async () => {
		const verify = vi.fn(async () => true);
		const v = cachedVerifier(verify, 2);
		const [a, b, c] = [make('a'), make('b'), make('c')];
		await v(a);
		await v(b);
		await v(c);
		await v(a);
		expect(verify).toHaveBeenCalledTimes(4);
	});
});
