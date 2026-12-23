// 読み込めなかった画像（アイコンなど）を、間をおいて読み直すかを確かめる
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// 画像の代わり：読み込めるかは net.ok で決め、読み込んだ URL を net.loads に覚える
const net = vi.hoisted(() => ({
	ok: new Set<string>(),
	/** 読み込み中のまま止まる（load も error も来ない）画像 */
	hang: new Set<string>(),
	loads: [] as string[],
	referrer: [] as string[],
	/** 打ち切られた（src を外された）画像 */
	aborted: [] as string[],
	/** キャッシュに壊れたまま残っている画像（キャッシュを使わずに取り直すと直る） */
	badCache: new Set<string>(),
	/** キャッシュを使わない取り直し（fetch）の URL と指定 */
	refetched: [] as { url: string; init: RequestInit }[],
	/** 取り直しの返事が来ない画像 */
	refetchHang: new Set<string>()
}));
/** fetch の代わり：つながるもの（ok・badCache）には返事をし、キャッシュを新しくする */
const fakeFetch = (url: string, init: RequestInit) =>
	new Promise<Response>((resolve, reject) => {
		net.refetched.push({ url, init });
		init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
		if (net.refetchHang.has(url)) return;
		queueMicrotask(() => {
			if (!net.ok.has(url) && !net.badCache.has(url)) return reject(new TypeError('Failed to fetch'));
			if (init.cache === 'reload' && net.badCache.delete(url)) net.ok.add(url);
			resolve({ type: 'opaque' } as Response);
		});
	});
class FakeImage {
	onload: (() => void) | null = null;
	onerror: (() => void) | null = null;
	referrerPolicy = '';
	private url = '';
	set src(url: string) {
		this.url = url;
		net.loads.push(url);
		net.referrer.push(this.referrerPolicy);
		if (net.hang.has(url)) return;
		queueMicrotask(() => (net.ok.has(url) ? this.onload?.() : this.onerror?.()));
	}
	removeAttribute(name: string) {
		if (name === 'src') net.aborted.push(this.url);
	}
}

// 画面に入ったかを外から決める IntersectionObserver の代わり
const io = vi.hoisted(() => ({
	observed: new Set<unknown>(),
	callback: undefined as undefined | ((entries: { target: unknown; isIntersecting: boolean }[]) => void)
}));
class FakeIntersectionObserver {
	constructor(cb: (entries: { target: unknown; isIntersecting: boolean }[]) => void) {
		io.callback = cb;
	}
	observe(el: unknown) {
		io.observed.add(el);
	}
	unobserve(el: unknown) {
		io.observed.delete(el);
	}
}
const enter = (el: unknown) => io.callback?.([{ target: el, isIntersecting: true }]);
/** 画面の img の代わり（complete と load・error だけ） */
const fakeImg = () => Object.assign(new EventTarget(), { complete: false }) as unknown as HTMLImageElement & { complete: boolean };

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
	net.hang.clear();
	net.loads = [];
	net.referrer = [];
	net.aborted = [];
	net.badCache.clear();
	net.refetched = [];
	net.refetchHang.clear();
	vi.stubGlobal('fetch', fakeFetch);
	io.observed.clear();
	io.callback = undefined;
	vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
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

describe('読み込み中のまま止まった画像', () => {
	it('読み直しが止まったままなら1分で打ち切って、次の読み直しを待つ', async () => {
		net.hang.add(A);
		mod.markBroken(A);
		await vi.advanceTimersByTimeAsync(3_000);
		expect(loadsOf(A)).toBe(1);
		await vi.advanceTimersByTimeAsync(mod.PROBE_TIMEOUT - 100);
		expect(net.aborted).toEqual([]);
		await vi.advanceTimersByTimeAsync(100);
		expect(net.aborted).toEqual([A]);
		// 次の読み直し（10秒後）で読み込めれば出す
		net.hang.delete(A);
		net.ok.add(A);
		await vi.advanceTimersByTimeAsync(10_000);
		expect(loadsOf(A)).toBe(2);
		expect(mod.isBroken(A)).toBe(false);
	});

	it('画面に入ってから20秒経っても load も error も来なければ、読み込めなかったことにする', async () => {
		const img = fakeImg();
		const stop = mod.watchStall(A)(img);
		expect(io.observed.has(img)).toBe(true);
		enter(img);
		await vi.advanceTimersByTimeAsync(mod.STALL_MS - 100);
		expect(mod.isBroken(A)).toBe(false);
		await vi.advanceTimersByTimeAsync(100);
		expect(mod.isBroken(A)).toBe(true);
		expect(io.observed.has(img)).toBe(false);
		if (typeof stop === 'function') stop();
	});

	it('画面に入る前（loading="lazy" でまだ読み込みを始めていない）は数えない', async () => {
		const img = fakeImg();
		mod.watchStall(A)(img);
		await vi.advanceTimersByTimeAsync(mod.STALL_MS * 10);
		expect(mod.isBroken(A)).toBe(false);
		enter(img);
		await vi.advanceTimersByTimeAsync(mod.STALL_MS);
		expect(mod.isBroken(A)).toBe(true);
	});

	it('読み込めたら（load）数えるのをやめる', async () => {
		const img = fakeImg();
		mod.watchStall(A)(img);
		enter(img);
		await vi.advanceTimersByTimeAsync(5_000);
		img.complete = true;
		img.dispatchEvent(new Event('load'));
		await vi.advanceTimersByTimeAsync(mod.STALL_MS * 2);
		expect(mod.isBroken(A)).toBe(false);
		expect(io.observed.has(img)).toBe(false);
	});

	it('もう読み込み終わっている img は見張らない', () => {
		const img = fakeImg();
		img.complete = true;
		mod.watchStall(A)(img);
		expect(io.observed.has(img)).toBe(false);
	});

	it('画面が隠れている間は止まったとみなさず、戻ってから数える', async () => {
		const img = fakeImg();
		mod.watchStall(A)(img);
		enter(img);
		doc.visibilityState = 'hidden';
		await vi.advanceTimersByTimeAsync(mod.STALL_MS * 3);
		expect(mod.isBroken(A)).toBe(false);
		doc.visibilityState = 'visible';
		await vi.advanceTimersByTimeAsync(mod.STALL_MS);
		expect(mod.isBroken(A)).toBe(true);
	});

	it('外したら（画像が変わった・消えた）数えるのをやめる', async () => {
		const img = fakeImg();
		const stop = mod.watchStall(A)(img);
		enter(img);
		if (typeof stop === 'function') stop();
		await vi.advanceTimersByTimeAsync(mod.STALL_MS * 2);
		expect(mod.isBroken(A)).toBe(false);
	});
});

describe('止まった画像の読み直しは、目印を付けた別の URL で読む', () => {
	it('止まったことの無い画像はそのままの URL、止まったら ?okra-retry=回数 を付けて読み直す', async () => {
		expect(mod.imageSrc(A)).toBe(A);
		const img = fakeImg();
		mod.watchStall(A)(img);
		enter(img);
		await vi.advanceTimersByTimeAsync(mod.STALL_MS);
		expect(mod.isBroken(A)).toBe(true);
		const retry1 = `${A}?okra-retry=1`;
		expect(mod.imageSrc(A)).toBe(retry1);
		net.ok.add(retry1);
		await vi.advanceTimersByTimeAsync(mod.RETRY_DELAYS[0]);
		expect(net.loads).toContain(retry1);
		expect(mod.isBroken(A)).toBe(false);
	});

	it('読み込めなかった（error）だけの画像は目印を付けない', async () => {
		mod.markBroken(A);
		net.ok.add(A);
		await vi.advanceTimersByTimeAsync(mod.RETRY_DELAYS[0]);
		expect(mod.isBroken(A)).toBe(false);
		expect(mod.imageSrc(A)).toBe(A);
	});

	it('札を押して読み直す（unmarkBroken）と、すぐ出して、止まったものは目印を変える', () => {
		mod.markBroken(A, true);
		mod.unmarkBroken(A);
		expect(mod.isBroken(A)).toBe(false);
		expect(mod.imageSrc(A)).toBe(`${A}?okra-retry=2`);
		mod.markBroken(B);
		mod.unmarkBroken(B);
		expect(mod.imageSrc(B)).toBe(B);
	});

	it('もとからクエリのある URL には & でつなぐ。http(s) でないものはそのまま', () => {
		expect(mod.withRetryParam('https://x.example/a?sig=1', 3)).toBe('https://x.example/a?sig=1&okra-retry=3');
		expect(mod.withRetryParam('data:image/png;base64,AAAA', 1)).toBe('data:image/png;base64,AAAA');
	});
});

describe('壊れた画像がブラウザのキャッシュに残っているとき', () => {
	it('読み直しても読めなければ、キャッシュを使わずに取り直して出す', async () => {
		net.badCache.add(A);
		mod.markBroken(A);
		await vi.advanceTimersByTimeAsync(mod.RETRY_DELAYS[0]);
		expect(net.refetched.map((f) => f.url)).toEqual([A]);
		// Referer と Cookie は img と同じ。よそのサーバーなので中身は読まない
		expect(net.refetched[0].init).toMatchObject({
			cache: 'reload',
			mode: 'no-cors',
			credentials: 'include',
			referrerPolicy: 'no-referrer'
		});
		expect(loadsOf(A)).toBe(2);
		expect(mod.isBroken(A)).toBe(false);
		// 読み終わったら、取り直しの通信も残さない
		expect(net.refetched[0].init.signal?.aborted).toBe(true);
	});

	it('ふつうに読めた画像は取り直さない（遅いだけの画像を2回待たない）', async () => {
		net.ok.add(A);
		mod.markBroken(A);
		await vi.advanceTimersByTimeAsync(mod.RETRY_DELAYS[0]);
		expect(mod.isBroken(A)).toBe(false);
		expect(net.refetched).toEqual([]);
	});

	it('取り直しもつながらなければ、もう一度は読まずに次を待つ', async () => {
		mod.markBroken(A);
		await vi.advanceTimersByTimeAsync(mod.RETRY_DELAYS[0]);
		expect(net.refetched.length).toBe(1);
		expect(loadsOf(A)).toBe(1);
		expect(mod.isBroken(A)).toBe(true);
	});

	it('取り直しの返事が来なければ、読み直しと合わせて1分で打ち切り、次を待つ', async () => {
		net.badCache.add(A);
		net.refetchHang.add(A);
		mod.markBroken(A);
		await vi.advanceTimersByTimeAsync(mod.RETRY_DELAYS[0] + mod.PROBE_TIMEOUT);
		expect(net.refetched[0].init.signal?.aborted).toBe(true);
		net.refetchHang.delete(A);
		await vi.advanceTimersByTimeAsync(mod.RETRY_DELAYS[1]);
		expect(net.refetched.length).toBe(2);
		expect(mod.isBroken(A)).toBe(false);
	});

	it('押して読み直すときも、先に取り直してから出す（同じ画像がいくつあっても1回）', async () => {
		net.badCache.add(A);
		mod.markBroken(A);
		mod.unmarkBroken(A);
		mod.unmarkBroken(A);
		await vi.advanceTimersByTimeAsync(0);
		expect(net.refetched.length).toBe(1);
		expect(net.ok.has(A)).toBe(true);
		expect(mod.isBroken(A)).toBe(false);
	});

	it('押したあとの取り直しの返事が遅ければ、3秒で待つのをやめて出してみる', async () => {
		net.refetchHang.add(A);
		mod.markBroken(A);
		mod.unmarkBroken(A);
		await vi.advanceTimersByTimeAsync(mod.REFETCH_WAIT - 100);
		expect(mod.isBroken(A)).toBe(true);
		await vi.advanceTimersByTimeAsync(100);
		expect(mod.isBroken(A)).toBe(false);
	});

	it('data: の画像は取り直さない', async () => {
		const data = 'data:image/png;base64,AAAA';
		mod.markBroken(data);
		await vi.advanceTimersByTimeAsync(mod.RETRY_DELAYS[0]);
		expect(net.refetched).toEqual([]);
	});
});
