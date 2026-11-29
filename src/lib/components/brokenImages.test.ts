// 読み込めなかった画像（アイコンなど）を、間をおいて読み直すかを確かめる
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// 画像の代わり：読み込めるかは net.ok で決め、読み込んだ URL を net.loads に覚える
const net = vi.hoisted(() => ({ ok: new Set<string>(), loads: [] as string[], referrer: [] as string[] }));
class FakeImage {
	onload: (() => void) | null = null;
	onerror: (() => void) | null = null;
	referrerPolicy = '';
	set src(url: string) {
		net.loads.push(url);
		net.referrer.push(this.referrerPolicy);
		queueMicrotask(() => (net.ok.has(url) ? this.onload?.() : this.onerror?.()));
	}
}

const A = 'https://image.example/a.jpg';
const B = 'https://image.example/b.jpg';

let mod: typeof import('./brokenImages.svelte');
let win: EventTarget;
let doc: EventTarget & { visibilityState: string };

beforeEach(async () => {
	vi.useFakeTimers();
	vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
	vi.resetModules();
	net.ok.clear();
	net.loads = [];
	net.referrer = [];
	win = new EventTarget();
	doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
	vi.stubGlobal('Image', FakeImage);
	vi.stubGlobal('window', win);
	vi.stubGlobal('document', doc);
	vi.stubGlobal('navigator', { onLine: true });
	mod = await import('./brokenImages.svelte');
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

const loadsOf = (url: string) => net.loads.filter((u) => u === url).length;
/** 読み直しの間を全部待つ */
const waitAllRetries = async () => {
	for (const d of mod.RETRY_DELAYS) await vi.advanceTimersByTimeAsync(d);
};

describe('読み込めなかった画像の読み直し', () => {
	it('読み込めなかった画像はしばらく出さず、3秒後に読み直して、読み込めたら出す', async () => {
		mod.markBroken(A);
		expect(mod.isBroken(A)).toBe(true);
		expect(mod.isBroken(B)).toBe(false);
		net.ok.add(A);
		await vi.advanceTimersByTimeAsync(2_900);
		expect(loadsOf(A)).toBe(0);
		await vi.advanceTimersByTimeAsync(100);
		expect(loadsOf(A)).toBe(1);
		expect(mod.isBroken(A)).toBe(false);
		// 読み直しも img と同じく Referer を付けない
		expect(net.referrer).toEqual(['no-referrer']);
	});

	it('読み直しても読めなければ、間を 10秒・30秒・2分・5分と延ばし、使い切ったら止める', async () => {
		mod.markBroken(A);
		await vi.advanceTimersByTimeAsync(3_000);
		expect(loadsOf(A)).toBe(1);
		await vi.advanceTimersByTimeAsync(9_900);
		expect(loadsOf(A)).toBe(1);
		await vi.advanceTimersByTimeAsync(100);
		expect(loadsOf(A)).toBe(2);
		await vi.advanceTimersByTimeAsync(30_000);
		expect(loadsOf(A)).toBe(3);
		await vi.advanceTimersByTimeAsync(120_000);
		expect(loadsOf(A)).toBe(4);
		await vi.advanceTimersByTimeAsync(300_000);
		expect(loadsOf(A)).toBe(5);
		await vi.advanceTimersByTimeAsync(3_600_000);
		expect(loadsOf(A)).toBe(5);
		expect(mod.isBroken(A)).toBe(true);
	});

	it('同じ画像を使う所がいくつあっても（error が何度来ても）、読み直しは1回', async () => {
		mod.markBroken(A);
		mod.markBroken(A);
		await vi.advanceTimersByTimeAsync(1_000);
		mod.markBroken(A);
		await vi.advanceTimersByTimeAsync(2_000);
		expect(loadsOf(A)).toBe(1);
	});

	it('通信が戻ったら（online）、使い切ったものも今すぐ読み直し、回数も最初から数え直す', async () => {
		mod.markBroken(A);
		await waitAllRetries();
		expect(loadsOf(A)).toBe(5);
		win.dispatchEvent(new Event('online'));
		await vi.advanceTimersByTimeAsync(0);
		expect(loadsOf(A)).toBe(6);
		// 今読み直したのが1回目なので、次は 10秒後
		await vi.advanceTimersByTimeAsync(9_900);
		expect(loadsOf(A)).toBe(6);
		await vi.advanceTimersByTimeAsync(100);
		expect(loadsOf(A)).toBe(7);
	});

	it('通信が無いと分かっているときは回数を使わず、通信が戻ったら読み直す', async () => {
		vi.stubGlobal('navigator', { onLine: false });
		mod.markBroken(A);
		await waitAllRetries();
		expect(loadsOf(A)).toBe(0);
		vi.stubGlobal('navigator', { onLine: true });
		net.ok.add(A);
		win.dispatchEvent(new Event('online'));
		await vi.advanceTimersByTimeAsync(0);
		expect(loadsOf(A)).toBe(1);
		expect(mod.isBroken(A)).toBe(false);
	});

	it('画面に戻ったら、使い切ったものを1回読み直す（1分のうちに何度戻っても1回。待っている最中のものは待つ）', async () => {
		mod.markBroken(A);
		await waitAllRetries();
		mod.markBroken(B);
		expect(loadsOf(A)).toBe(5);
		doc.dispatchEvent(new Event('visibilitychange'));
		await vi.advanceTimersByTimeAsync(0);
		expect(loadsOf(A)).toBe(6);
		expect(loadsOf(B)).toBe(0);
		doc.dispatchEvent(new Event('visibilitychange'));
		await vi.advanceTimersByTimeAsync(0);
		expect(loadsOf(A)).toBe(6);
		await vi.advanceTimersByTimeAsync(60_000);
		net.ok.add(A);
		doc.dispatchEvent(new Event('visibilitychange'));
		await vi.advanceTimersByTimeAsync(0);
		expect(loadsOf(A)).toBe(7);
		expect(mod.isBroken(A)).toBe(false);
	});

	it('読み込めたあとまた読み込めなくなったら、続きの間から待つ（読み直しを繰り返し続けない）', async () => {
		net.ok.add(A);
		mod.markBroken(A);
		await vi.advanceTimersByTimeAsync(3_000);
		expect(mod.isBroken(A)).toBe(false);
		mod.markBroken(A);
		await vi.advanceTimersByTimeAsync(9_900);
		expect(loadsOf(A)).toBe(1);
		await vi.advanceTimersByTimeAsync(100);
		expect(loadsOf(A)).toBe(2);
	});
});
