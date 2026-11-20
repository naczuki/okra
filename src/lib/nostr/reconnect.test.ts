import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rxNostr, watchRelayConnections } from './client';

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
