import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cspDirectives, inlineScriptHashes } from '../csp.vite';

const sha = (s: string) => `sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}`;

describe('inlineScriptHashes', () => {
	it('属性の無い <script> の中身のハッシュ', () => {
		expect(inlineScriptHashes('<head><script>a()</script><script>\n\tb();\n</script></head>')).toEqual([sha('a()'), sha('\n\tb();\n')]);
	});
	it('src などの付いた <script> は数えない', () => {
		expect(inlineScriptHashes('<script src="/x.js"></script><script type="module">c()</script>')).toEqual([]);
	});
});

describe('cspDirectives', () => {
	const d = cspDirectives();
	it('スクリプトは okra のものと app.html に書いたものだけ（unsafe-inline・unsafe-eval は無し）', () => {
		const appHtml = readFileSync(new URL('./app.html', import.meta.url), 'utf8');
		const inline = [...appHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => sha(m[1]));
		expect(inline.length).toBeGreaterThan(0);
		expect(d['script-src']).toEqual(['self', 'wasm-unsafe-eval', ...inline]);
		expect(d['script-src']).not.toContain('unsafe-inline');
		expect(d['script-src']).not.toContain('unsafe-eval');
	});
	it('プラグイン・<base>・ほかのサイトの iframe に入れることは許さない', () => {
		expect(d['object-src']).toEqual(['none']);
		expect(d['base-uri']).toEqual(['none']);
		expect(d['frame-ancestors']).toEqual(['none']);
	});
});
