// nostr-login に当てたパッチ（patches/）のうち、セキュリティのためのものが効いているか。
// nostr-login の版を上げてパッチを作り直したときに、抜け落ちていないかを確かめる
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const dist = readFileSync(require.resolve('@konemono/nostr-login'), 'utf8');

/** パッチで先頭に足した、URL を確かめる関数を取り出す */
function loadHelpers() {
	const head = dist.slice(0, dist.indexOf('var BUILD='));
	return new Function(
		'location',
		`${head};return { safe: __okraSafeUrl, open: __okraOpenSchemes, frame: __okraFrameSchemes };`
	)({ href: 'https://okra.example/' }) as { safe: (url: unknown, schemes: string[]) => unknown; open: string[]; frame: string[] };
}

describe('nostr-login のパッチ', () => {
	it('署名アプリなどから届いた URL を開く所・iframe に入れる所は、全部 URL を確かめている', () => {
		for (const sink of [
			'openPopup(e){if(!__okraSafeUrl(e,__okraOpenSchemes))throw',
			'n&&!r&&__okraSafeUrl(n,__okraOpenSchemes)&&(console.log("[nostrConnect] Opening Amber"),window.open(n,',
			'src:__okraSafeUrl(this.iframeUrl,__okraFrameSchemes)',
			'src:__okraSafeUrl(o,__okraFrameSchemes)',
			'h$1("iframe",{src:__okraSafeUrl(this.url,__okraFrameSchemes)'
		]) {
			expect(dist).toContain(sink);
		}
		// window.open と iframe はこれで全部（増えたら確かめる所を足す）
		expect(dist.match(/window\.open\(/g)).toHaveLength(2);
		expect(dist.match(/h\$1\("iframe",\{(?!key:"6d73b2b1)/g)).toHaveLength(3);
	});

	it('eval を使っていない（CSP で eval を許していないため）', () => {
		expect(dist).not.toMatch(/(?<![.\w])eval\(|new Function\(/);
	});

	it('javascript: などは開かない・iframe に入れない', () => {
		const { safe, open, frame } = loadHelpers();
		for (const bad of ['javascript:alert(1)', 'JavaScript:alert(1)', ' javascript:alert(1)', 'java\tscript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'vbscript:x']) {
			expect(safe(bad, open)).toBe('');
			expect(safe(bad, frame)).toBe('');
		}
		// 空のときも開かない（呼ぶ側は「開かない」と同じ扱い）
		expect(safe(undefined, open)).toBeFalsy();
		expect(safe('', open)).toBeFalsy();
	});

	it('https の URL と、署名アプリを開く nostrconnect: などはそのまま', () => {
		const { safe, open, frame } = loadHelpers();
		expect(safe('https://use.nsec.app/auth?x=1', open)).toBe('https://use.nsec.app/auth?x=1');
		expect(safe('nostrconnect://abc?relay=wss%3A%2F%2Fr.example', open)).toBe('nostrconnect://abc?relay=wss%3A%2F%2Fr.example');
		expect(safe('nostrsigner:abc', open)).toBe('nostrsigner:abc');
		expect(safe('https://nsec.app/iframe', frame)).toBe('https://nsec.app/iframe');
		// iframe には https だけ
		expect(safe('nostrconnect://abc', frame)).toBe('');
		expect(safe('http://a.example/', frame)).toBe('');
	});
});
