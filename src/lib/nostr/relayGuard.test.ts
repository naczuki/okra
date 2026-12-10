// ほかの人が書いたリレー（リレーヒント・ほかの人のリレーリストなど）のうち、ws:// や手元・内部のアドレスには
// 問い合わせも送信もしないこと。自分で設定したリレーは今までどおり使うこと
import { afterEach, describe, expect, it, vi } from 'vitest';
import { canConnectRelay, fetchEvents, publish, rxNostr, subscribe, usableRelays } from './client';
import { settings } from '../stores/settings.svelte';

afterEach(() => {
	vi.restoreAllMocks();
	settings.globalExtraRelays = [];
});

/** rxNostr.use の代わり。渡された送り先を覚え、何も届けずに終える */
function stubUse() {
	return vi.spyOn(rxNostr, 'use').mockImplementation(
		() =>
			({
				subscribe: (o: { complete?: () => void }) => {
					setTimeout(() => o.complete?.(), 0);
					return { unsubscribe() {} };
				}
			}) as never
	);
}

describe('canConnectRelay', () => {
	it('ほかの人が書いたものは wss:// の公開ホストだけ', () => {
		expect(canConnectRelay('wss://relay.example.com')).toBe(true);
		expect(canConnectRelay('ws://relay.example.com')).toBe(false);
		expect(canConnectRelay('wss://192.168.1.10')).toBe(false);
		expect(usableRelays(['wss://a.example', 'ws://localhost:7777', 'wss://b.example'])).toEqual([
			'wss://a.example',
			'wss://b.example'
		]);
	});
	it('自分のリレー（既定のリレー・設定のリレー）なら ws:// や手元のアドレスでもつなぐ', () => {
		vi.spyOn(rxNostr, 'getDefaultRelays').mockReturnValue({
			'ws://localhost:7777': { url: 'ws://localhost:7777', read: true, write: true }
		});
		expect(canConnectRelay('ws://localhost:7777/')).toBe(true);
		settings.globalExtraRelays = ['ws://192.168.1.20:4848'];
		expect(canConnectRelay('ws://192.168.1.20:4848')).toBe(true);
		expect(canConnectRelay('ws://192.168.1.21:4848')).toBe(false);
	});
});

describe('問い合わせ・送信', () => {
	it('つながないリレーだけなら、既定のリレーにも聞かずに空で終える', async () => {
		const use = stubUse();
		expect(await fetchEvents({ kinds: [1] }, { relays: ['ws://localhost:7777', 'wss://10.0.0.1'] })).toEqual([]);
		const sub = subscribe({ kinds: [1] }, () => {}, { relays: ['wss://printer.local'] });
		sub.close();
		expect(use).not.toHaveBeenCalled();
	});
	it('混ざっていれば、つないでよいものだけに聞く', async () => {
		const use = stubUse();
		await fetchEvents({ kinds: [1] }, { relays: ['wss://ok.example', 'ws://localhost:7777'], timeout: 50 });
		expect(use).toHaveBeenCalledTimes(1);
		expect(use.mock.calls[0][1]).toEqual({ on: { relays: ['wss://ok.example'], defaultReadRelays: false } });
	});
	it('既定のリレーも使うときは、つないでよいものと既定のリレーに聞く', async () => {
		const use = stubUse();
		await fetchEvents({ kinds: [1] }, { relays: ['ws://localhost:7777'], withDefault: true, timeout: 50 });
		expect(use).toHaveBeenCalledTimes(1);
		// relays が空になったので、既定のリレーだけ（rx-nostr の既定の動き）
		expect(use.mock.calls[0][1]).toBeUndefined();
	});
	it('送り先がつながないリレーだけなら送らない（署名もしない）', async () => {
		await expect(publish({ kind: 1, content: 'x', tags: [] }, { relays: ['ws://localhost:7777'], only: true })).rejects.toThrow();
	});
});
