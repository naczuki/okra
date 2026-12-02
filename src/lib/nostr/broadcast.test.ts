import { describe, expect, it } from 'vitest';
import { applyOk, blockedByProtection, finishResults, isProtectedEvent, okCount, startResults } from './broadcast';
import type { NostrEvent } from './types';

const ev = (tags: string[][], pubkey = 'me'): NostrEvent =>
	({ id: 'x', pubkey, created_at: 0, kind: 1, tags, content: '', sig: '' }) as NostrEvent;

describe('保護されたイベント（NIP-70）', () => {
	it('「-」タグだけのタグがあれば保護されている', () => {
		expect(isProtectedEvent(ev([['-']]))).toBe(true);
		expect(isProtectedEvent(ev([['t', '-']]))).toBe(false);
		expect(isProtectedEvent(ev([]))).toBe(false);
	});
	it('ほかの人の保護されたイベントだけ送れない', () => {
		expect(blockedByProtection(ev([['-']], 'other'), 'me')).toBe(true);
		expect(blockedByProtection(ev([['-']], 'me'), 'me')).toBe(false);
		expect(blockedByProtection(ev([['-']], 'other'), null)).toBe(true);
		expect(blockedByProtection(ev([], 'other'), 'me')).toBe(false);
	});
});

describe('リレーごとの結果', () => {
	it('同じリレーは1つにまとめて、返事を入れて、残りを返事なしにする', () => {
		let r = startResults(['wss://a.example', 'wss://a.example/', 'wss://b.example', 'wss://c.example']);
		expect(r.map((x) => x.url)).toEqual(['wss://a.example', 'wss://b.example', 'wss://c.example']);
		r = applyOk(r, { from: 'wss://a.example/', ok: true });
		r = applyOk(r, { from: 'wss://b.example', ok: false, notice: 'blocked: rate-limited' });
		r = applyOk(r, { from: 'wss://unknown.example', ok: true });
		r = finishResults(r);
		expect(r).toEqual([
			{ url: 'wss://a.example', status: 'ok', reason: undefined },
			{ url: 'wss://b.example', status: 'failed', reason: 'blocked: rate-limited' },
			{ url: 'wss://c.example', status: 'none' }
		]);
		expect(okCount(r)).toBe(1);
	});
});
