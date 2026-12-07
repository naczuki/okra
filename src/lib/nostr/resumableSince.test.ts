import { describe, expect, it } from 'vitest';
import { RESUME_MARGIN_SEC, ResumePoint, resumableSince } from './client';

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

describe('切れたリレーがあるときの頼み直しの基準（ResumePoint）', () => {
	it('どこも切れていなければ、受け取ったいちばん新しい時刻', () => {
		const r = new ResumePoint();
		r.saw(100);
		r.saw(90);
		expect(r.base()).toBe(100);
	});

	it('先につなぎ直したリレーが新着を届けても、遅れてつなぎ直すリレーは切れたときから頼む', () => {
		const r = new ResumePoint();
		r.saw(100);
		// 画面を消して、2つとも切れる
		r.drop('a');
		r.drop('b');
		// a が先につながり、新着が届く
		r.saw(5000);
		r.settle('a');
		// b がつなぎ直すときは、切れたときの 100 から
		expect(r.base()).toBe(100);
		r.settle('b');
		expect(r.base()).toBe(5000);
	});

	it('切れたままつなぎ直しを繰り返しても、最初に切れたときのまま', () => {
		const r = new ResumePoint();
		r.saw(100);
		r.drop('a');
		r.saw(200);
		r.drop('a');
		expect(r.base()).toBe(100);
	});

	it('resumableSince と組み合わせると、遅れたリレーの since が切れたときの5分前になる', () => {
		const START = 1_000;
		const r = new ResumePoint();
		r.saw(START + 3600);
		r.drop('b');
		r.saw(START + 7200);
		const [f] = resumableSince([{ kinds: [1], since: START }], () => r.base(), () => START + 7200);
		expect(evalSince(f.since)).toBe(START + 3600 - RESUME_MARGIN_SEC);
	});
});
