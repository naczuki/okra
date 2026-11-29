// NIP-44 の暗号文の形か（isNip44Payload）。本物の暗号文（nostr-tools）は通し、平文の時刻などは通さないか確かめる
import { describe, expect, it } from 'vitest';
import { generateSecretKey, getPublicKey, nip44 } from 'nostr-tools';
import { isNip44Payload } from './mutelist';

/** 先頭のバイト（版）と長さを決めて作った base64 */
function payload(version: number, bytes: number): string {
	const data = new Uint8Array(bytes);
	data[0] = version;
	return btoa(String.fromCharCode(...data));
}

describe('isNip44Payload', () => {
	it('本物の NIP-44 の暗号文は、短いものも長いものも通す', () => {
		const key = nip44.v2.utils.getConversationKey(generateSecretKey(), getPublicKey(generateSecretKey()));
		for (const len of [1, 31, 32, 33, 100, 1000, 30000]) {
			const c = nip44.v2.encrypt('x'.repeat(len), key);
			expect(isNip44Payload(c), `平文 ${len} 文字`).toBe(true);
		}
		// いちばん短い暗号文は 132 文字・99 バイト（NIP-44 の下限ちょうど）
		const shortest = nip44.v2.encrypt('x', key);
		expect(shortest.length).toBe(132);
		expect(atob(shortest).length).toBe(99);
	});

	it('昔のクライアントが kind:30000 に入れた平文の時刻は通さない', () => {
		expect(isNip44Payload('1697953231')).toBe(false);
	});

	it('NIP-44 の decode_payload の確かめ方（132文字以上・99バイト以上・版が 2・先頭が "#" でない）に合わせる', () => {
		expect(isNip44Payload(payload(2, 99))).toBe(true);
		// 98 バイトは base64 では 132 文字（"=" で埋まる）だが、バイト数が足りない
		expect(payload(2, 98)).toHaveLength(132);
		expect(isNip44Payload(payload(2, 98))).toBe(false);
		expect(isNip44Payload(payload(1, 99))).toBe(false);
		expect(isNip44Payload(`#${payload(2, 99).slice(1)}`)).toBe(false);
		expect(isNip44Payload(`${payload(2, 99).slice(0, -1)}!`)).toBe(false);
	});
});
