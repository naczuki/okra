import { describe, expect, it } from 'vitest';
import { isAnimatedAvif, isAnimatedImage, isAnimatedWebp, isApng } from './imageFormat';

const bytes = (...parts: (number[] | string)[]) =>
	new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)));
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const chunk = (type: string, len: number) => [...u32(len), ...[...type].map((c) => c.charCodeAt(0)), ...new Array(len + 4).fill(0)];

describe('isApng', () => {
	it('IDAT より前に acTL があれば APNG', () => {
		expect(isApng(bytes(sig, chunk('IHDR', 13), chunk('acTL', 8), chunk('IDAT', 10)))).toBe(true);
	});
	it('ふつうの PNG は違う', () => {
		expect(isApng(bytes(sig, chunk('IHDR', 13), chunk('iCCP', 300), chunk('IDAT', 10)))).toBe(false);
		expect(isApng(bytes('GIF89a'))).toBe(false);
	});
});

describe('isAnimatedWebp', () => {
	const vp8x = (flags: number) => bytes('RIFF', u32(0), 'WEBP', 'VP8X', u32(10), [flags, 0, 0, 0]);
	it('VP8X の animation フラグを見る', () => {
		expect(isAnimatedWebp(vp8x(0x02))).toBe(true);
		expect(isAnimatedWebp(vp8x(0x12))).toBe(true);
		expect(isAnimatedWebp(vp8x(0x10))).toBe(false);
	});
	it('VP8 / VP8L だけのものは動かない', () => {
		expect(isAnimatedWebp(bytes('RIFF', u32(0), 'WEBP', 'VP8L', u32(10), [0x02, 0, 0, 0]))).toBe(false);
	});
});

describe('isAnimatedAvif', () => {
	it('ftyp のブランドに avis があれば動く', () => {
		expect(isAnimatedAvif(bytes(u32(24), 'ftyp', 'avis', u32(0), 'avif', 'msf1'))).toBe(true);
		expect(isAnimatedAvif(bytes(u32(28), 'ftyp', 'avif', u32(0), 'avif', 'mif1', 'avis'))).toBe(true);
		expect(isAnimatedAvif(bytes(u32(24), 'ftyp', 'avif', u32(0), 'avif', 'mif1'))).toBe(false);
	});
});

describe('isAnimatedImage', () => {
	it('形式ごとに見分け、JPEG などは常に動かない', () => {
		expect(isAnimatedImage('image/png', bytes(sig, chunk('acTL', 8)))).toBe(true);
		expect(isAnimatedImage('image/jpeg', bytes([0xff, 0xd8]))).toBe(false);
	});
});
