import { describe, expect, it } from 'vitest';
import { relayInfoDetail } from './relayInfo';
import { relayMark } from './relayStatus.svelte';

describe('relayInfoDetail', () => {
	it('NIP-11 の文書から画面に出す項目を取り出す', () => {
		const d = relayInfoDetail({
			software: 'git+https://github.com/hoytech/strfry.git',
			version: '1.0.0',
			supported_nips: [1, '11', 'x', 42],
			limitation: { auth_required: false, payment_required: true, max_message_length: 131072, max_filters: 10 },
			pubkey: 'A'.repeat(64),
			contact: 'admin@example.com'
		});
		expect(d).toMatchObject({
			software: 'git+https://github.com/hoytech/strfry.git',
			version: '1.0.0',
			nips: [1, 11, 42],
			authRequired: false,
			paymentRequired: true,
			maxMessageLength: 131072,
			maxFilters: 10,
			pubkey: 'a'.repeat(64),
			contact: 'admin@example.com'
		});
	});

	it('形の違うものは捨てる', () => {
		const d = relayInfoDetail({ pubkey: 'npub1xxx', limitation: { max_filters: '10', auth_required: 'yes' } });
		expect(d.pubkey).toBeUndefined();
		expect(d.maxFilters).toBeUndefined();
		expect(d.authRequired).toBeUndefined();
		expect(relayInfoDetail(null).nips).toEqual([]);
	});
});

describe('relayMark', () => {
	it('言葉にするのは接続中・再接続中・エラーだけ。ふつうに切れているものは無印', () => {
		expect(relayMark('connected')).toBe('ok');
		expect(relayMark('connecting')).toBe('ok');
		expect(relayMark('waiting-for-retrying')).toBe('retry');
		expect(relayMark('retrying')).toBe('retry');
		expect(relayMark('error')).toBe('error');
		expect(relayMark('rejected')).toBe('error');
		expect(relayMark('dormant')).toBeNull();
		expect(relayMark('terminated')).toBeNull();
		expect(relayMark('initialized')).toBeNull();
		expect(relayMark(undefined)).toBeNull();
	});
});
