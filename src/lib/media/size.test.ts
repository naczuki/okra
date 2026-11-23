import { describe, expect, it } from 'vitest';
import { longBytes, shortBytes, sizeChange } from './size';

describe('shortBytes', () => {
	it('B・K・M・G。10 未満は小数点以下 1 桁、それ以上は整数', () => {
		expect(shortBytes(950)).toBe('950B');
		expect(shortBytes(1536)).toBe('1.5K');
		expect(shortBytes(190 * 1024)).toBe('190K');
		expect(shortBytes(1.74 * 1024 * 1024)).toBe('1.7M');
		expect(shortBytes(12.4 * 1024 * 1024)).toBe('12M');
		expect(shortBytes(2.5 * 1024 ** 3)).toBe('2.5G');
	});

	it('丸めて 10 になるときは整数', () => {
		expect(shortBytes(9.97 * 1024)).toBe('10K');
	});
});

describe('longBytes', () => {
	it('単位の前に空白、K・M・G には B を付ける', () => {
		expect(longBytes(950)).toBe('950 B');
		expect(longBytes(1.74 * 1024 * 1024)).toBe('1.7 MB');
	});
});

describe('sizeChange', () => {
	it('縮めたときは元→縮めたあと（何% 小さくなったか）', () => {
		expect(sizeChange(1.74 * 1024 * 1024, 190 * 1024)).toEqual({ short: '1.7M→190K', long: '1.7 MB → 190 KB（89% 小さく）' });
	});

	it('縮めなかったときは元の大きさだけ', () => {
		expect(sizeChange(15000, undefined)).toEqual({ short: '15K', long: '15 KB（元のまま）' });
		expect(sizeChange(15000, 15000).short).toBe('15K');
	});
});
