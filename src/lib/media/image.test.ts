import { describe, expect, it } from 'vitest';
import { IMAGE_PRESETS, isApng, keepAsIsType, renamed, targetSize, webpKind } from './image';

describe('targetSize', () => {
	it('短い辺を設定の長さに合わせる（大きくはしない）', () => {
		expect(targetSize(4000, 3000, IMAGE_PRESETS.medium.maxShortEdge)).toEqual({ width: 1365, height: 1024 });
		expect(targetSize(3000, 4000, IMAGE_PRESETS.low.maxShortEdge)).toEqual({ width: 800, height: 1066 });
		expect(targetSize(500, 400, IMAGE_PRESETS.high.maxShortEdge)).toEqual({ width: 500, height: 400 });
	});

	it('長い辺は 8192px まで・画素数は 800 万まで', () => {
		expect(targetSize(40000, 2048, 2048)).toEqual({ width: 8192, height: 419 });
		const s = targetSize(4000, 4000, 4000);
		expect(s.width * s.height).toBeLessThanOrEqual(8e6);
	});

	it('大きさが分からなければ投げる', () => {
		expect(() => targetSize(0, 10, 100)).toThrow();
	});
});

function webp(chunk: string, flags = 0): Uint8Array {
	const bytes = new Uint8Array(32);
	const put = (at: number, s: string) => [...s].forEach((c, i) => (bytes[at + i] = c.charCodeAt(0)));
	put(0, 'RIFF');
	put(8, 'WEBP');
	put(12, chunk);
	bytes[20] = flags;
	return bytes;
}

describe('webpKind', () => {
	it('VP8 / VP8L は静止画、VP8X はアニメーションのフラグを見る', () => {
		expect(webpKind(webp('VP8 '))).toBe('static');
		expect(webpKind(webp('VP8L'))).toBe('static');
		expect(webpKind(webp('VP8X', 0x10))).toBe('static');
		expect(webpKind(webp('VP8X', 0x02))).toBe('animated');
	});

	it('WebP でなければ invalid', () => {
		expect(webpKind(new Uint8Array(32))).toBe('invalid');
		expect(webpKind(webp('ABCD'))).toBe('invalid');
	});
});

describe('renamed', () => {
	it('拡張子を書き出した形式に替える', () => {
		expect(renamed('photo.HEIC.jpg', 'image/webp')).toBe('photo.HEIC.webp');
		expect(renamed('noext', 'image/jpeg')).toBe('noext.jpg');
		expect(renamed('a.png', 'image/avif')).toBe('a.png');
	});
});

/** PNG のチャンクを並べたもの（中身・CRC は 0 でよい） */
function png(...chunks: [string, number][]): Uint8Array {
	const parts: number[] = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
	for (const [type, len] of chunks) {
		parts.push((len >>> 24) & 255, (len >>> 16) & 255, (len >>> 8) & 255, len & 255);
		parts.push(...[...type].map((c) => c.charCodeAt(0)));
		parts.push(...new Array(len + 4).fill(0));
	}
	return new Uint8Array(parts);
}

describe('isApng', () => {
	it('IDAT より前に acTL があれば APNG', () => {
		expect(isApng(png(['IHDR', 13], ['iCCP', 3000], ['acTL', 8], ['IDAT', 10]))).toBe(true);
	});
	it('acTL が無い・IDAT より後ろなら静止画', () => {
		expect(isApng(png(['IHDR', 13], ['IDAT', 10], ['IEND', 0]))).toBe(false);
		expect(isApng(png(['IHDR', 13], ['IDAT', 10], ['acTL', 8]))).toBe(false);
	});
	it('PNG でなければ false', () => {
		expect(isApng(new TextEncoder().encode('GIF89a......'))).toBe(false);
	});
});

describe('keepAsIsType', () => {
	const ascii = (s: string) => new TextEncoder().encode(s);
	it('GIF は種類の名前に関係なく中身で見分ける', () => {
		expect(keepAsIsType(ascii('GIF89a\x01\x00'))).toBe('image/gif');
		expect(keepAsIsType(ascii('GIF87a\x01\x00'))).toBe('image/gif');
	});
	it('APNG・アニメーションの WebP もそのまま', () => {
		expect(keepAsIsType(png(['IHDR', 13], ['acTL', 8], ['IDAT', 1]))).toBe('image/apng');
		const w = new Uint8Array(32);
		w.set(ascii('RIFF'), 0);
		w.set(ascii('WEBPVP8X'), 8);
		w[20] = 0x02;
		expect(keepAsIsType(w)).toBe('image/webp');
	});
	it('静止画の PNG・JPEG は縮める', () => {
		expect(keepAsIsType(png(['IHDR', 13], ['IDAT', 1]))).toBeUndefined();
		expect(keepAsIsType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBeUndefined();
	});
});
