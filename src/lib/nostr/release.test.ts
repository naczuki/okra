// アプリのリリース（kind:30063）の見出し：アプリの ID・バージョン・アプリ（kind:32267）のアドレスの読み方と、本文が暗号文かの見分け
import { describe, expect, it } from 'vitest';
import { generateSecretKey, getPublicKey, nip44 } from 'nostr-tools';
import { isNip44Payload } from './mutelist';
import { appMeta, isEncryptedContent, releaseInfo, releaseTitle } from './release';
import type { NostrEvent } from './types';

const PK = '28325397535e68d766955819c0916e0ffa520848ad33357e79bc7cee7ff8d47e';
const OTHER = 'd6dc95542e18b8b7aec2f14610f55c335abebec76f3db9e58c254661d0593a0c';

function ev(kind: number, tags: string[][], pubkey = PK): NostrEvent {
	return { id: 'e'.repeat(64), pubkey, created_at: 1, kind, tags, content: '', sig: '' };
}

describe('releaseInfo', () => {
	it('Zapstore の形（i と version、a タグなし）', () => {
		const e = ev(30063, [
			['i', 'io.github.omochice.pinosu'],
			['version', '1.0.0'],
			['d', 'io.github.omochice.pinosu@1.0.0']
		]);
		expect(releaseInfo(e)).toEqual({
			appId: 'io.github.omochice.pinosu',
			version: '1.0.0',
			appAddress: `32267:${PK}:io.github.omochice.pinosu`
		});
	});

	it('NIP-51 の例の形（a タグでアプリを指す）。a のほうの公開鍵を使う', () => {
		const e = ev(30063, [
			['d', 'com.example.app@0.0.1'],
			['a', `32267:${OTHER}:com.example.app`]
		]);
		expect(releaseInfo(e)).toEqual({
			appId: 'com.example.app',
			version: '0.0.1',
			appAddress: `32267:${OTHER}:com.example.app`
		});
	});

	it('i も version も a も無ければ d（ID@バージョン）から。@ はいちばん後ろのもので分ける', () => {
		const e = ev(30063, [['d', 'org.example@beta@2.1']]);
		expect(releaseInfo(e)).toMatchObject({ appId: 'org.example@beta', version: '2.1' });
	});

	it('アプリの ID が分からなければ、アプリのアドレスは無し', () => {
		expect(releaseInfo(ev(30063, [['d', 'release-1']]))).toEqual({
			appId: '',
			version: '',
			appAddress: undefined
		});
	});
});

describe('releaseTitle', () => {
	const release = ev(30063, [
		['i', 'io.github.omochice.pinosu'],
		['version', '1.0.0'],
		['d', 'io.github.omochice.pinosu@1.0.0']
	]);

	it('アプリの名前＋バージョン', () => {
		const app = ev(32267, [
			['d', 'io.github.omochice.pinosu'],
			['name', 'Pinosu']
		]);
		expect(releaseTitle(release, app)).toBe('Pinosu 1.0.0');
	});

	it('アプリの名前がまだ分からなければアプリの ID', () => {
		expect(releaseTitle(release)).toBe('io.github.omochice.pinosu 1.0.0');
	});

	it('何も読めなければ d、それも無ければ（無題のリリース）', () => {
		expect(releaseTitle(ev(30063, [['d', 'release-1']]))).toBe('release-1');
		expect(releaseTitle(ev(30063, []))).toBe('(無題のリリース)');
	});
});

describe('appMeta', () => {
	it('http(s) でないアイコンは使わない', () => {
		const app = ev(32267, [
			['name', ' Pinosu '],
			['icon', 'javascript:alert(1)']
		]);
		expect(appMeta(app)).toEqual({ name: 'Pinosu', icon: undefined });
		expect(appMeta(undefined)).toEqual({});
	});
});

describe('isEncryptedContent', () => {
	it('NIP-44 の暗号文（前後の改行は無視）', () => {
		const key = nip44.v2.utils.getConversationKey(generateSecretKey(), getPublicKey(generateSecretKey()));
		const c = nip44.v2.encrypt(JSON.stringify([['p', PK]]), key);
		expect(isEncryptedContent(c)).toBe(true);
		expect(isEncryptedContent(`${c}\n`)).toBe(true);
	});

	it('NIP-04 の暗号文（base64?iv=base64）', () => {
		expect(isEncryptedContent('3mA0bzEP5qmqlMtBbFZo3Q==?iv=4f1lKvjZ7fmGQgvbBXsbGg==')).toBe(true);
	});

	it('リリースノート（Markdown）・空は暗号文ではない', () => {
		expect(isEncryptedContent('### Features\n\n* read feeds ([#967](https://github.com/o/p/issues/967))')).toBe(false);
		expect(isEncryptedContent('')).toBe(false);
	});

	it('本文の中の URL に ?iv= があっても暗号文ではない', () => {
		expect(isEncryptedContent('see https://example.com/download?iv=abc for details')).toBe(false);
	});

	it('英字と空白だけの長い文は、atob で読めて先頭のバイトが 2 になっても暗号文ではない', () => {
		const squeezed = `Also${'fixedmanysmallbugsinthisversion'.repeat(6)}`;
		const text = squeezed.slice(0, squeezed.length - (squeezed.length % 4)).match(/.{1,24}/g)!.join(' ');
		// NIP-44 の形を見るだけ（isNip44Payload）なら、この文は暗号文として通ってしまう
		expect(isNip44Payload(text)).toBe(true);
		expect(isEncryptedContent(text)).toBe(false);
	});
});
