import { describe, expect, it } from 'vitest';
import { IMAGE_PRESETS, renamed, targetSize, webpKind } from './image';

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
