// ほかのユーザーのリレーリストを端末に覚える（relayListCache）
import { beforeEach, describe, expect, it } from 'vitest';
import { cachedRelayList, rememberRelayList, RELAY_LIST_CACHE_MAX } from './relayListCache';
import type { NostrEvent } from './types';

// localStorage の代わり（Node には無い）
const data = new Map<string, string>();
(globalThis as unknown as { localStorage: Pick<Storage, 'getItem' | 'setItem'> }).localStorage = {
	getItem: (k) => data.get(k) ?? null,
	setItem: (k, v) => void data.set(k, v)
};

function list(pubkey: string, created_at: number, kind = 10002): NostrEvent {
	return { id: `${pubkey}${created_at}`, pubkey, created_at, kind, tags: [['r', 'wss://a.example']], content: '', sig: '' };
}

describe('relayListCache', () => {
	beforeEach(() => data.clear());

	it('覚えたものを返す。覚えていない人は undefined', () => {
		rememberRelayList(list('a', 10));
		expect(cachedRelayList('a')?.created_at).toBe(10);
		expect(cachedRelayList('b')).toBeUndefined();
	});

	it('古い版では上書きしない', () => {
		rememberRelayList(list('a', 20));
		rememberRelayList(list('a', 10));
		expect(cachedRelayList('a')?.created_at).toBe(20);
		rememberRelayList(list('a', 30));
		expect(cachedRelayList('a')?.created_at).toBe(30);
	});

	it('kind:10002 以外は覚えない', () => {
		rememberRelayList(list('a', 10, 3));
		expect(cachedRelayList('a')).toBeUndefined();
	});

	it('上限を超えたら、しばらく使っていない人から消す', () => {
		for (let i = 0; i < RELAY_LIST_CACHE_MAX; i++) rememberRelayList(list(`p${i}`, 1));
		// p0 を使い直してから1人足すと、消えるのは p1
		rememberRelayList(list('p0', 1));
		rememberRelayList(list('new', 1));
		expect(cachedRelayList('p0')).toBeDefined();
		expect(cachedRelayList('p1')).toBeUndefined();
		expect(cachedRelayList('new')).toBeDefined();
	});

	it('壊れた中身なら何も無いことにする', () => {
		data.set('okra.relayLists.v1', '{');
		expect(cachedRelayList('a')).toBeUndefined();
		rememberRelayList(list('a', 1));
		expect(cachedRelayList('a')).toBeDefined();
	});
});
