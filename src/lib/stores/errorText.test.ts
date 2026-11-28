import { describe, expect, it } from 'vitest';
import { errorText } from './ui.svelte';

/** nostr-login の Nip46Error と同じ形（name・code）のエラー */
function nip46Error(message: string, code: string): Error {
	const e = new Error(message) as Error & { code: string };
	e.name = 'Nip46Error';
	e.code = code;
	return e;
}

describe('errorText', () => {
	it('キーストアの時間切れは日本語にする', () => {
		expect(errorText(nip46Error('Request timeout', 'TIMEOUT'))).toBe('キーストアから応答がありませんでした');
	});

	it('キーストアに接続の許可が無いときは、ログインし直すよう案内する', () => {
		expect(
			errorText(
				nip46Error(
					'No permission created for this client. Please logout from the client and create a new bunker connection',
					'SIGNER_REJECTED'
				)
			)
		).toBe('キーストアにこの接続の許可がありません。ログアウトして、ログインし直してください');
	});

	it('応答待ちのキャンセルは日本語にする', () => {
		expect(errorText(new Error('Cancelled by user'))).toBe('キャンセルしました');
	});

	it('キーストアが断ったときは、キーストアの文をそのまま出す', () => {
		expect(errorText(nip46Error('user rejected', 'SIGNER_REJECTED'))).toBe('user rejected');
	});

	it('ほかのエラーは message、Error でなければ文字列にする', () => {
		expect(errorText(new Error('送信がタイムアウトしました'))).toBe('送信がタイムアウトしました');
		expect(errorText('cancelled')).toBe('cancelled');
	});
});
