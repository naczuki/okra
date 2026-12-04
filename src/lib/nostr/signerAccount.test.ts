// 署名した鍵が okra のアカウントと違うときに止めるか（2026-12-04 にテストアカウントのフォロー一覧が上書きされた件）
import { describe, expect, it } from 'vitest';
import { checkSignedBy } from './client';

const ME = 'a'.repeat(64);
const OTHER = 'b'.repeat(64);

describe('checkSignedBy', () => {
	it('同じアカウントの鍵なら通す', () => {
		expect(() => checkSignedBy({ pubkey: ME }, ME)).not.toThrow();
	});

	it('別の鍵で署名されていたら止める', () => {
		expect(() => checkSignedBy({ pubkey: OTHER }, ME)).toThrow('ログイン中のアカウントと違う');
	});

	it('ログインしていなければ止める', () => {
		expect(() => checkSignedBy({ pubkey: ME }, null)).toThrow('ログイン');
	});
});
