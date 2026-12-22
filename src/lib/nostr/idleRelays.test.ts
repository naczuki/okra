// 使い終わったリレー（引用のヒントなど、既定でないもの）が、つないだまま残らないか。
// 本物の rx-nostr と client.ts を使い、WebSocket だけ偽物にして、閉じ方・つながり方の違うリレーをまねる
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Mode = 'echo' | 'other' | 'cut' | 'silent' | 'slow' | 'drop';

const net = vi.hoisted(() => {
	/** 開いた接続（URL ごと） */
	const sockets: { url: string; readyState: number }[] = [];
	/** 落ちたリレーが、またつながるようになる時刻（URL ごと） */
	const downUntil = new Map<string, number>();
	class FakeSocket extends EventTarget {
		readyState = 0;
		url: string;
		mode: string;
		constructor(url: string | URL) {
			super();
			this.url = String(url);
			this.mode = new URL(this.url).hostname.split('.')[0];
			sockets.push(this);
			setTimeout(() => {
				if (this.readyState !== 0) return;
				if (Date.now() < (downUntil.get(this.url) ?? 0)) return this.end(1006);
				this.readyState = 1;
				this.dispatchEvent(new Event('open'));
			}, this.mode === 'slow' ? 15_000 : 10);
		}
		send(data: string) {
			const msg = JSON.parse(data) as unknown[];
			if (msg[0] !== 'REQ') return;
			setTimeout(() => {
				this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(['EOSE', msg[1]]) }));
				// 使い終わって3秒後に1回だけ急に落ちて、12秒のあいだつながらない（再起動など）
				if (this.mode !== 'drop' || downUntil.has(this.url)) return;
				downUntil.set(this.url, Date.now() + 15_000);
				setTimeout(() => this.end(1006), 3000);
			}, 10);
		}
		close(code?: number) {
			if (this.readyState >= 2) return;
			this.readyState = 2;
			// 相手の返事：同じ番号・別の番号・返事をせずに回線を切る・何も返ってこない
			if (this.mode === 'silent') return;
			setTimeout(() => this.end(this.mode === 'other' ? 1000 : this.mode === 'cut' ? 1006 : (code ?? 1005)), 50);
		}
		end(code: number) {
			if (this.readyState === 3) return;
			this.readyState = 3;
			this.dispatchEvent(Object.assign(new Event('close'), { code }));
		}
	}
	vi.stubGlobal('WebSocket', FakeSocket);
	vi.stubGlobal('fetch', async () => new Response('{}'));
	return { sockets };
});

const { fetchEvents, rxNostr, setRelays, subscribe } = await import('./client');

const count = (url: string) => net.sockets.filter((s) => s.url.startsWith(url)).length;
const open = (url: string) => net.sockets.filter((s) => s.url.startsWith(url) && s.readyState < 2).length;
const ID = 'a'.repeat(64);

beforeEach(() => {
	vi.useFakeTimers();
	net.sockets.length = 0;
});
afterEach(() => {
	vi.useRealTimers();
});

describe('使い終わったリレーを切る', () => {
	const cases: [Mode, string][] = [
		['echo', '同じ番号で閉じ返す'],
		['other', '別の番号で閉じ返す'],
		['cut', '返事をせずに回線を切る'],
		['silent', '閉じる返事が来ない'],
		['slow', 'つながるのに15秒かかる'],
		['drop', '使い終わったあとに落ちて、しばらくしてからつながる']
	];
	for (const [mode, name] of cases) {
		it(`${name}リレー`, async () => {
			const url = `wss://${mode}.idle.example`;
			const done = fetchEvents({ ids: [ID] }, { relays: [url], timeout: 5000 });
			await vi.advanceTimersByTimeAsync(5000);
			await done;
			expect(count(url)).toBeGreaterThan(0);
			await vi.advanceTimersByTimeAsync(60_000);
			expect(open(url)).toBe(0);
			expect(rxNostr.getRelayStatus(url)?.connection).toBe('dormant');
			// 切ったあとに、つなぎ直していない（落ちたリレーだけは、rx-nostr が何度か試す）
			if (mode !== 'drop') expect(count(url)).toBe(1);
		});
	}

	it('切ったあとでも、また聞けばすぐつなぐ（閉じる返事を待たない）', async () => {
		const url = 'wss://silent.again.example';
		const ask = async () => {
			const from = Date.now();
			let took = -1;
			void fetchEvents({ ids: [ID] }, { relays: [url], timeout: 5000 }).then(() => (took = Date.now() - from));
			await vi.advanceTimersByTimeAsync(20_000);
			return took;
		};
		await ask();
		expect(open(url)).toBe(0);
		expect(await ask()).toBeLessThan(1000);
		expect(count(url)).toBe(2);
	});

	it('購読しているリレーと、既定のリレーは切らない', async () => {
		const own = 'wss://own.keep.example';
		const extra = 'wss://slow.keep.example';
		setRelays([{ url: own, read: true, write: true }]);
		// rx-nostr は、既定にした時の「使っていなければ10秒後に切る」を取り消さないので、それが過ぎてから
		await vi.advanceTimersByTimeAsync(15_000);
		const base = fetchEvents({ kinds: [1] }, { timeout: 5000 });
		const sub = subscribe({ kinds: [1] }, () => {}, { relays: [extra] });
		await vi.advanceTimersByTimeAsync(120_000);
		await base;
		expect(open(own)).toBe(1);
		expect(open(extra)).toBe(1);
		sub.close();
		await vi.advanceTimersByTimeAsync(15_000);
		expect(open(own)).toBe(1);
		expect(open(extra)).toBe(0);
	});
});
