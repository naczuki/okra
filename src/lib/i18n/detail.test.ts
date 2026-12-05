import { afterEach, describe, expect, it } from 'vitest';
import { detail, k } from './detail.svelte';
import { t } from '.';

describe('わかる人用モードの補足（k）', () => {
	afterEach(() => {
		detail.on = false;
	});

	it('オフのときは NIP・kind のカッコだけを外す', () => {
		expect(k('フォロー一覧（NIP-02 kind:3）から削除します。')).toBe('フォロー一覧から削除します。');
		expect(k('リアクション（kind:7）を、リポスト（NIP-18 の kind:16）として')).toBe('リアクションを、リポストとして');
		expect(k('ミュートリスト（NIP-51 kind:10000）に非公開（暗号化）で追加')).toBe('ミュートリストに非公開（暗号化）で追加');
	});

	it('オンのときはそのまま', () => {
		detail.on = true;
		expect(k('フォロー一覧（NIP-02 kind:3）から削除します。')).toBe('フォロー一覧（NIP-02 kind:3）から削除します。');
	});

	it('辞書の文言は読むたびにモードに合わせる', () => {
		expect(t.settings.muteHint).not.toContain('kind:');
		detail.on = true;
		expect(t.settings.muteHint).toContain('kind:10000');
	});

	it('エラーの文はいつも番号を出す', () => {
		expect(t.errors.savedMutesFailed).toContain('kind:10000');
	});
});
