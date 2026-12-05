import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rxNostr, wakeRelays, watchRelayConnections } from './client';

// 本物の rx-nostr で「5回でつなぎ直しをあきらめて error で止まる → reconnect() で戻り、購読が送り直される」ことは、
// 手元の偽リレー（ws）を止めて・再開して確かめた。ここでは見張りの間隔だけを確かめる
describe('つながらなくなったリレーをつなぎ直す', () => {
	let listeners: Record<string, () => void>;
	let status: Record<string, string>;
	let reconnect: ReturnType<typeof vi.fn<(url: string) => void>>;
	let stop: (() => void) | undefined;

	function relays(prefix: string) {
		status = {
			[`wss://${prefix}-down`]: 'error',
			[`wss://${prefix}-up`]: 'connected',
			[`wss://${prefix}-write-only`]: 'error',
			[`wss://${prefix}-rejected`]: 'rejected'
		};
		const config = (url: string, read = true) => ({ url, read, write: true });
		vi.spyOn(rxNostr, 'getDefaultRelays').mockReturnValue({
			[`wss://${prefix}-down`]: config(`wss://${prefix}-down`),
			[`wss://${prefix}-up`]: config(`wss://${prefix}-up`),
			[`wss://${prefix}-write-only`]: config(`wss://${prefix}-write-only`, false),
			[`wss://${prefix}-rejected`]: config(`wss://${prefix}-rejected`)
		});
	}

	beforeEach(() => {
		vi.useFakeTimers();
		listeners = {};
		const target = {
			addEventListener: (type: string, f: () => void) => (listeners[type] = f),
			removeEventListener() {}
		};
		vi.stubGlobal('document', { visibilityState: 'visible', ...target });
		vi.stubGlobal('window', target);
		vi.spyOn(rxNostr, 'getRelayStatus').mockImplementation(
			(url: string) => ({ connection: status[url] }) as never
		);
		reconnect = vi.fn<(url: string) => void>();
		vi.spyOn(rxNostr, 'reconnect').mockImplementation(reconnect);
	});

	afterEach(() => {
		stop?.();
		vi.useRealTimers();
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('error の読み込みリレーだけを、間隔を延ばしながらつなぎ直す', () => {
		relays('a');
		stop = watchRelayConnections();
		vi.advanceTimersByTime(10_000);
		expect(reconnect.mock.calls).toEqual([['wss://a-down']]);
		vi.advanceTimersByTime(20_000); // 30秒後：まだ（次は40秒後）
		expect(reconnect).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(10_000); // 40秒後
		expect(reconnect).toHaveBeenCalledTimes(2);
		vi.advanceTimersByTime(50_000); // 90秒後：まだ（次は100秒後）
		expect(reconnect).toHaveBeenCalledTimes(2);
		vi.advanceTimersByTime(10_000); // 100秒後
		expect(reconnect).toHaveBeenCalledTimes(3);
	});

	it('画面に戻ったとき・通信が戻ったときは待たずにつなぎ直す（10秒以内には続けない）', () => {
		relays('b');
		stop = watchRelayConnections();
		listeners.visibilitychange();
		expect(reconnect).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(5_000);
		listeners.online();
		expect(reconnect).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(6_000);
		listeners.online();
		expect(reconnect).toHaveBeenCalledTimes(2);
	});

	it('画面を見ていない間は定期的にはつなぎ直さない', () => {
		relays('c');
		vi.stubGlobal('document', { visibilityState: 'hidden', addEventListener() {}, removeEventListener() {} });
		stop = watchRelayConnections();
		vi.advanceTimersByTime(60_000);
		expect(reconnect).not.toHaveBeenCalled();
	});

	it('止めたらもうつなぎ直さない', () => {
		relays('d');
		stop = watchRelayConnections();
		stop();
		stop = undefined;
		vi.advanceTimersByTime(60_000);
		expect(reconnect).not.toHaveBeenCalled();
	});
});

// 本物の rx-nostr（3.7.8）と手元の偽リレー（ws）で、「既定の読み込みリレーでないリレーが error で止まると、
// リレーが戻っても問い合わせは0件のまま。中の接続の connectManually() でつなぎ直すと届く」ことを確かめた（2026-12-05）
describe('問い合わせる前に、止まっているリレーをつなぎ直す', () => {
	let status: Record<string, string>;
	let reconnect: ReturnType<typeof vi.fn<(url: string) => void>>;
	let manual: Record<string, ReturnType<typeof vi.fn>>;

	beforeEach(() => {
		vi.useFakeTimers();
		status = {
			'wss://index-down/': 'error',
			'wss://index-down-2/': 'error',
			'wss://index-down-3/': 'error',
			'wss://index-up/': 'connected',
			'wss://read-down/': 'error',
			'wss://retrying/': 'retrying'
		};
		vi.spyOn(rxNostr, 'getRelayStatus').mockImplementation(
			(url: string) => ({ connection: status[url] }) as never
		);
		vi.spyOn(rxNostr, 'getDefaultRelays').mockReturnValue({
			'wss://read-down/': { url: 'wss://read-down/', read: true, write: true }
		});
		reconnect = vi.fn<(url: string) => void>();
		vi.spyOn(rxNostr, 'reconnect').mockImplementation(reconnect);
		manual = {};
		const connections = {
			get: (url: string) => {
				manual[url] ??= vi.fn();
				return { connectManually: manual[url] };
			}
		};
		Object.defineProperty(rxNostr, 'connections', { value: connections, configurable: true });
	});

	afterEach(() => {
		delete (rxNostr as unknown as { connections?: unknown }).connections;
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it('error のリレーだけをつなぎ直す（既定の読み込みリレーは reconnect、それ以外は中の接続を直接）', () => {
		wakeRelays(['wss://index-down/', 'wss://index-up/', 'wss://read-down/', 'wss://retrying/']);
		expect(manual['wss://index-down/']).toHaveBeenCalledTimes(1);
		expect(manual['wss://index-up/']).toBeUndefined();
		expect(manual['wss://retrying/']).toBeUndefined();
		expect(reconnect.mock.calls).toEqual([['wss://read-down/']]);
	});

	it('同じリレーは10秒あけてからでないと、もう一度つなぎ直さない', () => {
		wakeRelays(['wss://index-down-2/']);
		vi.advanceTimersByTime(5_000);
		wakeRelays(['wss://index-down-2/']);
		expect(manual['wss://index-down-2/']).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(6_000);
		wakeRelays(['wss://index-down-2/']);
		expect(manual['wss://index-down-2/']).toHaveBeenCalledTimes(2);
	});

	it('rx-nostr の中の接続が見つからなくても止まらない', () => {
		delete (rxNostr as unknown as { connections?: unknown }).connections;
		expect(() => wakeRelays(['wss://index-down-3/'])).not.toThrow();
	});
});
