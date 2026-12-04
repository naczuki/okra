// 検索フィルタが多いとき、REQ を分ける（nostr.wine は1つの REQ に検索フィルタ6つまで）
import { describe, expect, it } from 'vitest';
import { MAX_SEARCH_FILTERS_PER_REQ, splitSearchFilters } from './client';

const s = (q: string, kind = 1) => ({ kinds: [kind], search: q });

describe('splitSearchFilters', () => {
	it('上限までは1つの REQ のまま', () => {
		const f = Array.from({ length: MAX_SEARCH_FILTERS_PER_REQ }, (_, i) => s(`w${i}`));
		expect(splitSearchFilters(f)).toEqual([f]);
		expect(splitSearchFilters({ kinds: [1] })).toEqual([[{ kinds: [1] }]]);
	});
	it('超えたら6つずつに分け、検索でないフィルタは1つ目に入れる', () => {
		const f = Array.from({ length: 20 }, (_, i) => s(`w${i}`));
		const groups = splitSearchFilters([{ kinds: [0] }, ...f]);
		expect(groups.map((g) => g.length)).toEqual([7, 6, 6, 2]);
		expect(groups[0][0]).toEqual({ kinds: [0] });
		expect(groups.flat().filter((x) => 'search' in x)).toEqual(f);
	});
});
