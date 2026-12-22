import { describe, expect, it } from 'vitest';
import { parseOgp, readHead } from './parse';

const BASE = 'https://x.test/page';

describe('parseOgp', () => {
	it('属性の順・引用符の違い・引用符の中の「>」を読む', () => {
		const html = `<head><meta content='A > B' property='og:title'><meta name="description" content="1 &lt; 2 &#x3042;">
			<meta property="og:image" content="/a.png"></head>`;
		expect(parseOgp(html, BASE)).toMatchObject({ title: 'A > B', description: '1 < 2 あ', image: 'https://x.test/a.png' });
	});

	it('OGP が無ければ <title>。http(s) でない画像は使わない', () => {
		const html = '<title>題名</title><meta property="og:image" content="javascript:alert(1)">';
		expect(parseOgp(html, BASE)).toEqual({ title: '題名', description: undefined, image: undefined, siteName: undefined });
	});

	it('範囲外の数値文字参照で例外にならない', () => {
		expect(parseOgp('<title>a&#99999999;b</title>', BASE).title).toBe('ab');
	});

	it('閉じない <meta・<title が並んでいても、すぐ終わる', () => {
		for (const part of ['<meta ', '<meta "', '<title ', '<meta property="og:title" ']) {
			const from = performance.now();
			parseOgp(part.repeat(500_000 / part.length), BASE);
			expect(performance.now() - from, part).toBeLessThan(1500);
		}
	});
});

describe('readHead', () => {
	const bytes = (s: string) => new TextEncoder().encode(s);
	const read = async (body: ReadableStream<Uint8Array>, max = 1000) => new TextDecoder().decode(await readHead(body, max));

	it('</head> が切れ目で分かれていても、そこで止める', async () => {
		let pulled = 0;
		const parts = ['<head><title>a</title></he', 'ad><body>', '長い本文'];
		const body = new ReadableStream<Uint8Array>(
			{ pull: (c) => (pulled < parts.length ? c.enqueue(bytes(parts[pulled++])) : c.close()) },
			{ highWaterMark: 0 }
		);
		expect(await read(body)).toBe('<head><title>a</title></head><body>');
		expect(pulled).toBe(2);
	});

	it('途中で切れたら、読めた分を返す', async () => {
		let n = 0;
		const body = new ReadableStream<Uint8Array>({
			pull: (c) => (n++ === 0 ? c.enqueue(bytes('<title>a</title>')) : c.error(new Error('時間切れ')))
		}, { highWaterMark: 0 });
		expect(await read(body)).toBe('<title>a</title>');
	});
});
