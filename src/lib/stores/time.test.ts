import { describe, expect, it } from 'vitest';
import { absoluteTime } from './ui.svelte';

// 端末の時刻で組み立てるので、どのタイムゾーンで動かしても同じ結果になる
const sec = (y: number, mo: number, d: number, h: number, mi: number) =>
	Math.floor(new Date(y, mo - 1, d, h, mi).getTime() / 1000);

describe('absoluteTime', () => {
	const now = sec(2026, 11, 20, 22, 16);

	it('今日は時:分だけ（2桁にそろえる）', () => {
		expect(absoluteTime(sec(2026, 11, 20, 21, 48), now)).toBe('21:48');
		expect(absoluteTime(sec(2026, 11, 20, 9, 5), now)).toBe('09:05');
		expect(absoluteTime(sec(2026, 11, 20, 0, 0), now)).toBe('00:00');
	});

	it('今年のほかの日は 月/日 時:分', () => {
		expect(absoluteTime(sec(2026, 11, 19, 23, 59), now)).toBe('11/19 23:59');
		expect(absoluteTime(sec(2026, 1, 3, 7, 30), now)).toBe('1/3 07:30');
		// 先の日付（端末の時計のずれなど）も同じ形
		expect(absoluteTime(sec(2026, 11, 21, 0, 1), now)).toBe('11/21 00:01');
	});

	it('ほかの年は 年/月/日 時:分', () => {
		expect(absoluteTime(sec(2025, 11, 20, 22, 16), now)).toBe('2025/11/20 22:16');
		expect(absoluteTime(sec(2027, 1, 1, 0, 0), now)).toBe('2027/1/1 00:00');
	});
});
