import { describe, expect, it } from 'vitest';
import { isAllowedTarget, isPrivateHost } from './safeUrl';

// URL のパーサーを通した後のホスト名で判定するので、テストも new URL(...).hostname を使う
const host = (u: string) => new URL(u).hostname;

describe('isPrivateHost', () => {
	it.each([
		'http://localhost/',
		'http://foo.localhost/',
		'http://printer.local/',
		'http://db.internal/',
		'http://intranet/',
		'http://localhost./',
		'http://127.0.0.1/',
		'http://127.1/',
		'http://2130706433/', // 127.0.0.1 の10進表記
		'http://0x7f.0.0.1/',
		'http://0/',
		'http://10.1.2.3/',
		'http://100.64.0.1/',
		'http://169.254.169.254/', // クラウドのメタデータ
		'http://172.16.0.1/',
		'http://172.31.255.255/',
		'http://192.168.1.1/',
		'http://198.18.0.1/',
		'http://224.0.0.1/',
		'http://255.255.255.255/',
		'http://[::1]/',
		'http://[::]/',
		'http://[fc00::1]/',
		'http://[fd12:3456::1]/',
		'http://[fe80::1]/',
		'http://[ff02::1]/',
		'http://[::ffff:127.0.0.1]/',
		'http://[::ffff:10.0.0.1]/',
		'http://[::127.0.0.1]/',
		'http://[64:ff9b::7f00:1]/',
		'http://[2002:7f00:1::]/'
	])('%s は内部向け', (u) => {
		expect(isPrivateHost(host(u))).toBe(true);
	});

	it.each([
		'https://example.com/',
		'https://sub.example.co.jp/',
		'https://fdic.gov/', // fc / fd で始まるだけのホスト名は IPv6 ではない
		'https://fcbarcelona.com/',
		'https://1.1.1.1/',
		'https://172.32.0.1/',
		'https://100.63.0.1/',
		'https://[2606:4700:4700::1111]/',
		'https://[::ffff:8.8.8.8]/'
	])('%s は外向け', (u) => {
		expect(isPrivateHost(host(u))).toBe(false);
	});
});

describe('isAllowedTarget', () => {
	it('http / https の公開ホストだけ通す', () => {
		expect(isAllowedTarget(new URL('https://example.com/a?b=1'))).toBe(true);
		expect(isAllowedTarget(new URL('http://example.com:80/'))).toBe(true);
		expect(isAllowedTarget(new URL('https://example.com:443/'))).toBe(true);
	});
	it('スキーム・認証情報・ポートが怪しいものは通さない', () => {
		expect(isAllowedTarget(new URL('ftp://example.com/'))).toBe(false);
		expect(isAllowedTarget(new URL('file:///etc/passwd'))).toBe(false);
		expect(isAllowedTarget(new URL('https://user:pw@example.com/'))).toBe(false);
		expect(isAllowedTarget(new URL('https://example.com:6379/'))).toBe(false);
	});
});
