import { describe, expect, it } from 'vitest';
import { RESUME_MARGIN_SEC, resumableSince } from './client';

type LazySince = number | (() => number) | undefined;
const evalSince = (s: LazySince) => (typeof s === 'function' ? s() : s);

describe('新着の購読をつなぎ直したときの since', () => {
	const START = 1_000_000;

	it('まだ何も受け取っていなければ、始めた時刻のまま', () => {
		const [f] = resumableSince([{ kinds: [1], since: START }], () => 0, () => START + 3600);
		expect(evalSince(f.since)).toBe(START);
	});

	it('受け取ったあとは、最後に受け取った時刻の少し前から頼み直す', () => {
		let newest = 0;
		const [f] = resumableSince([{ kinds: [1], since: START }], () => newest, () => START + 3 * 3600);
		newest = START + 2 * 3600;
		expect(evalSince(f.since)).toBe(newest - RESUME_MARGIN_SEC);
	});

	it('始めた時刻より前にはしない', () => {
		const [f] = resumableSince([{ kinds: [1], since: START }], () => START + 10, () => START + 60);
		expect(evalSince(f.since)).toBe(START);
	});

	it('未来の時刻の投稿を受け取っても、今より先にはしない', () => {
		const now = START + 3600;
		const [f] = resumableSince([{ kinds: [1], since: START }], () => now + 86400, () => now);
		expect(evalSince(f.since)).toBe(now - RESUME_MARGIN_SEC);
	});

	it('since の無いフィルタ・関数の since はそのまま', () => {
		const lazy = () => 5;
		const filters = [{ kinds: [0] }, { kinds: [1], since: lazy }];
		const out = resumableSince(filters, () => START, () => START);
		expect(out[0]).toBe(filters[0]);
		expect(out[1]).toBe(filters[1]);
	});
});
