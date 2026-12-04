// NIP-46 の接続時に求める許可。署名する kind が漏れると、nokandro などでその操作だけ「permission denied」になる
import { describe, expect, it } from 'vitest';
import { NIP46_PERMS, SIGNED_KINDS } from './signerPerms';

describe('NIP46_PERMS', () => {
	it('okra が署名する kind をすべて求める', () => {
		// 2026-12-04：投稿のピン留め（10001）が漏れていて、nokandro で permission denied になった。
		// ブックマーク・記事・プロフィール・投票も同じく漏れていた
		for (const kind of [0, 1, 3, 1018, 1068, 10001, 10003, 30023, 30078]) {
			expect(NIP46_PERMS.split(',')).toContain(`sign_event:${kind}`);
		}
	});

	it('同じ kind を2回並べない', () => {
		expect(new Set(SIGNED_KINDS).size).toBe(SIGNED_KINDS.length);
	});

	it('暗号化・復号も求める', () => {
		expect(NIP46_PERMS.split(',')).toEqual(expect.arrayContaining(['nip44_encrypt', 'nip44_decrypt', 'nip04_decrypt']));
	});
});
