// 置き換え可能イベントを最初の1件で使い、あとから届いた新しい版を知らせる（firstThenNewer）
import { describe, expect, it } from 'vitest';
import { firstThenNewer } from './latest';
import type { NostrEvent } from './types';

function ev(created_at: number): NostrEvent {
	return { id: `${created_at}`.padStart(64, '0'), pubkey: 'a'.repeat(64), created_at, kind: 3, tags: [], content: '', sig: '' };
}

/** 問い合わせの代わり：send で1件ずつ届け、end で終える */
function fakeQuery() {
	let onEvent!: (e: NostrEvent) => void;
	let end!: () => void;
	const run = (cb: (e: NostrEvent) => void) => {
		onEvent = cb;
		return new Promise<void>((resolve) => (end = resolve));
	};
	return { run, send: (e: NostrEvent) => onEvent(e), end: () => end() };
}

describe('firstThenNewer', () => {
	it('最初の1件が届いたら、ほかの返事を待たずに返す', async () => {
		const q = fakeQuery();
		const { first } = firstThenNewer(q.run);
		q.send(ev(100));
		await expect(first).resolves.toEqual(ev(100));
	});

	it('あとから届いた新しい版だけを onNewer に渡し、終わったら一番新しい版を返す', async () => {
		const q = fakeQuery();
		const newer: number[] = [];
		const { first, settled } = firstThenNewer(q.run, (e) => newer.push(e.created_at));
		q.send(ev(100));
		q.send(ev(90));
		q.send(ev(120));
		q.send(ev(110));
		q.end();
		await expect(first).resolves.toEqual(ev(100));
		await expect(settled).resolves.toEqual(ev(120));
		expect(newer).toEqual([120]);
	});

	it('1件も届かなければ、終わったときに undefined を返す', async () => {
		const q = fakeQuery();
		let done = false;
		const { first } = firstThenNewer(q.run);
		void first.then(() => (done = true));
		await Promise.resolve();
		expect(done).toBe(false);
		q.end();
		await expect(first).resolves.toBeUndefined();
	});

	it('問い合わせが失敗しても、そこまでに届いたもので終わる', async () => {
		const { first, settled } = firstThenNewer(() => Promise.reject(new Error('x')));
		await expect(first).resolves.toBeUndefined();
		await expect(settled).resolves.toBeUndefined();
	});
});
