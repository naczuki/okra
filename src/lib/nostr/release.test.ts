// アプリのリリース（kind:30063）の見出し：アプリの ID・バージョン・アプリ（kind:32267）のアドレスの読み方
import { describe, expect, it } from 'vitest';
import { appMeta, releaseInfo, releaseTitle } from './release';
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
