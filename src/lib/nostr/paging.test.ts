import { describe, expect, it } from 'vitest';
import { Paging, type PageReply } from './paging';
import type { NostrEvent } from './types';

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);
let n = 0;
function note(created_at: number, pubkey = A, kind = 1): NostrEvent {
	n++;
	return { id: n.toString(16).padStart(64, '0'), pubkey, created_at, kind, tags: [], content: '', sig: '' };
}
const range = (from: number, to: number, pubkey = A) =>
	Array.from({ length: to - from + 1 }, (_, i) => note(to - i, pubkey));
const replies = (entries: [string, PageReply][]) => new Map(entries);

describe('Paging：リレーごとの続きの位置', () => {
	it('最初は全部のリレーに新しい方から聞き、上限まで返したリレーの limit 件目を床にする', () => {
		const p = new Paging([{ kinds: [1] }], 3);
		const q = p.plan(['wss://dense', 'wss://sparse']);
		expect(q.map((x) => [x.relay, x.filters[0].limit, x.filters[0].until])).toEqual([
			['wss://dense', 3, undefined],
			['wss://sparse', 3, undefined]
		]);
		const out = p.apply(
			q,
			replies([
				['wss://dense', { finished: true, events: range(98, 100) }],
				['wss://sparse', { finished: true, events: [note(100), note(50), note(10)] }]
			])
		);
		// 多く持つリレーは 98 まで、少ないリレーは 10 まで。抜けが無いのは 98 から
		expect(out).toEqual({ kind: 'floor', floor: 98 });
	});

	it('次は床を決めているリレーにだけ、その続きを聞く', () => {
		const p = new Paging([{ kinds: [1] }], 3);
		const q1 = p.plan(['wss://dense', 'wss://sparse']);
		p.apply(
			q1,
			replies([
				['wss://dense', { finished: true, events: range(98, 100) }],
				['wss://sparse', { finished: true, events: [note(100), note(50), note(10)] }]
			])
		);
		const q2 = p.plan(['wss://dense', 'wss://sparse']);
		expect(q2.map((x) => [x.relay, x.filters[0].until])).toEqual([['wss://dense', 98]]);
		const out = p.apply(q2, replies([['wss://dense', { finished: true, events: range(96, 98) }]]));
		expect(out).toEqual({ kind: 'floor', floor: 96 });
	});

	it('全部のリレーが上限より少なく返したら取り切った', () => {
		const p = new Paging([{ kinds: [1] }], 3);
		const q = p.plan(['wss://r1', 'wss://r2']);
		const out = p.apply(
			q,
			replies([
				['wss://r1', { finished: true, events: [note(5)] }],
				['wss://r2', { finished: true, events: [] }]
			])
		);
		expect(out).toEqual({ kind: 'done' });
		expect(p.plan(['wss://r1', 'wss://r2'])).toEqual([]);
	});

	it('返事の無いリレーは床を止めない。つながったら今の床から加わる', () => {
		const p = new Paging([{ kinds: [1] }], 3);
		const q1 = p.plan(['wss://r1', 'wss://down']);
		const out = p.apply(q1, replies([['wss://r1', { finished: true, events: range(98, 100) }]]));
		expect(out).toEqual({ kind: 'floor', floor: 98 });
		const q2 = p.plan(['wss://r1', 'wss://down']);
		expect(q2.map((x) => [x.relay, x.filters[0].until])).toEqual([
			['wss://r1', 98],
			['wss://down', 98]
		]);
	});

	it('返事の無いリレーがあるうちは「取り切った」にしない', () => {
		const p = new Paging([{ kinds: [1] }], 3);
		const q = p.plan(['wss://r1', 'wss://down']);
		const out = p.apply(q, replies([['wss://r1', { finished: true, events: [note(5)] }]]));
		expect(out).toEqual({ kind: 'none' });
	});

	it('どのリレーからも返事が無ければ none', () => {
		const p = new Paging([{ kinds: [1] }], 3);
		const q = p.plan(['wss://r1']);
		expect(p.apply(q, new Map())).toEqual({ kind: 'none' });
		expect(p.floor).toBeUndefined();
	});

	it('途中で切れたリレーしか続きの位置が無ければ、届いた一番古いところまでを揃ったとみなす', () => {
		const p = new Paging([{ kinds: [1] }], 10);
		const q = p.plan(['wss://r1', 'wss://slow']);
		const out = p.apply(
			q,
			replies([
				['wss://r1', { finished: true, events: [note(10)] }],
				['wss://slow', { finished: false, events: [note(100), note(90)] }]
			])
		);
		expect(out).toEqual({ kind: 'floor', floor: 90 });
	});

	it('途中で切れたリレーは、ほかに揃ったリレーがあれば床を止めない（自分の続きの位置からは聞く）', () => {
		const p = new Paging([{ kinds: [1] }], 3);
		const q1 = p.plan(['wss://r1', 'wss://slow']);
		p.apply(
			q1,
			replies([
				['wss://r1', { finished: true, events: range(98, 100) }],
				['wss://slow', { finished: true, events: range(98, 100) }]
			])
		);
		const q2 = p.plan(['wss://r1', 'wss://slow']);
		const out = p.apply(
			q2,
			replies([
				['wss://r1', { finished: true, events: range(96, 98) }],
				// 98 の次の 97 だけ届いて時間切れ。前は 97 が床になって1件ずつしか進まなかった
				['wss://slow', { finished: false, events: [note(98), note(97)] }]
			])
		);
		expect(out).toEqual({ kind: 'floor', floor: 96 });
		const q3 = p.plan(['wss://r1', 'wss://slow']);
		expect(q3.map((x) => [x.relay, x.filters[0].until])).toEqual([
			['wss://r1', 96],
			['wss://slow', 97]
		]);
	});

	it('何も届かないまま時間切れになるのが続いたリレーには、もう聞かない。「取り切った」も止めない', () => {
		const p = new Paging([{ kinds: [1] }], 3);
		const relays = ['wss://r1', 'wss://stall'];
		p.apply(p.plan(relays), replies([['wss://r1', { finished: true, events: range(98, 100) }]]));
		// 1回目はまだ聞く
		const q2 = p.plan(relays);
		expect(q2.map((x) => x.relay)).toEqual(['wss://r1', 'wss://stall']);
		const out = p.apply(q2, replies([['wss://r1', { finished: true, events: [note(97)] }]]));
		expect(out).toEqual({ kind: 'done' });
		expect(p.plan(relays)).toEqual([]);
	});

	it('届いた分があっても、返事を終えないまま時間切れになるのが続いたリレーには、もう聞かない', () => {
		const p = new Paging([{ kinds: [1] }], 3);
		const relays = ['wss://r1', 'wss://slow'];
		p.apply(
			p.plan(relays),
			replies([
				['wss://r1', { finished: true, events: range(98, 100) }],
				['wss://slow', { finished: true, events: range(98, 100) }]
			])
		);
		for (let i = 0; i < 2; i++) {
			const q = p.plan(relays);
			expect(q.map((x) => x.relay)).toEqual(['wss://r1', 'wss://slow']);
			p.apply(
				q,
				replies([
					['wss://r1', { finished: true, events: range(96 - 2 * i, 98 - 2 * i) }],
					['wss://slow', { finished: false, events: [note(97 - 2 * i)] }]
				])
			);
		}
		expect(p.plan(relays).map((x) => x.relay)).toEqual(['wss://r1']);
	});

	it('返事を終えたら、時間切れの回数は数え直す', () => {
		const p = new Paging([{ kinds: [1] }], 3);
		const relays = ['wss://r1', 'wss://slow'];
		p.apply(p.plan(relays), replies([['wss://r1', { finished: true, events: range(98, 100) }]]));
		p.apply(
			p.plan(relays),
			replies([
				['wss://r1', { finished: true, events: range(96, 98) }],
				['wss://slow', { finished: true, events: range(96, 98) }]
			])
		);
		p.apply(p.plan(relays), replies([['wss://r1', { finished: true, events: range(94, 96) }]]));
		// 時間切れは（返事を終えたあと）まだ1回なので、また聞く
		expect(p.plan(relays).map((x) => x.relay)).toEqual(['wss://r1', 'wss://slow']);
	});

	it('ほかのリレーを取り切ったあとに途中で切れたリレーが残っても、床を上げない', () => {
		const p = new Paging([{ kinds: [1] }], 3);
		const relays = ['wss://r1', 'wss://slow'];
		p.apply(
			p.plan(relays),
			replies([
				['wss://r1', { finished: true, events: range(48, 50) }],
				['wss://slow', { finished: false, events: range(49, 50) }]
			])
		);
		expect(p.floor).toBe(48);
		// r1 は取り切った（slow は同じ「もっと見る」の中で時間切れになったので聞かない）。
		// slow の続きの位置（49）は今の床より新しいが、床は 48 のまま
		const q2 = p.plan(relays, (r) => r !== 'wss://slow');
		const out = p.apply(q2, replies([['wss://r1', { finished: true, events: [note(47)] }]]));
		expect(out).toEqual({ kind: 'floor', floor: 48 });
		// slow をあきらめたら取り切った
		const q = p.plan(relays);
		expect(q.map((x) => [x.relay, x.filters[0].until])).toEqual([['wss://slow', 49]]);
		expect(p.apply(q, new Map())).toEqual({ kind: 'done' });
	});

	it('全部のリレーをあきらめていたら、もう一度全部に聞く（つながらなかっただけかもしれない）', () => {
		const p = new Paging([{ kinds: [1] }], 3);
		const relays = ['wss://r1', 'wss://r2'];
		p.apply(p.plan(relays), new Map());
		p.apply(p.plan(relays), new Map());
		const q = p.plan(relays);
		expect(q.map((x) => [x.relay, x.filters[0].until])).toEqual([
			['wss://r1', undefined],
			['wss://r2', undefined]
		]);
		expect(p.apply(q, replies([['wss://r1', { finished: true, events: range(98, 100) }]]))).toEqual({
			kind: 'floor',
			floor: 98
		});
	});

	it('同じ秒に上限以上あって進めないときは1秒先へ進める', () => {
		const p = new Paging([{ kinds: [1] }], 3);
		const q1 = p.plan(['wss://r1']);
		p.apply(q1, replies([['wss://r1', { finished: true, events: [note(60), note(50), note(50)] }]]));
		expect(p.floor).toBe(50);
		const q2 = p.plan(['wss://r1']);
		expect(q2[0].filters[0].until).toBe(50);
		const out = p.apply(q2, replies([['wss://r1', { finished: true, events: [note(50), note(50), note(50)] }]]));
		expect(out).toEqual({ kind: 'floor', floor: 49 });
	});

	it('フィルタ（authors の分割）ごとに続きの位置を持つ', () => {
		const p = new Paging(
			[
				{ kinds: [1], authors: [A] },
				{ kinds: [1], authors: [B] }
			],
			3
		);
		const q1 = p.plan(['wss://r1']);
		expect(q1[0].indices).toEqual([0, 1]);
		// A はよく書く（直近だけで3件）、B はたまに書く
		const out = p.apply(
			q1,
			replies([['wss://r1', { finished: true, events: [...range(98, 100, A), note(70, B), note(40, B), note(10, B)] }]])
		);
		expect(out).toEqual({ kind: 'floor', floor: 98 });
		const q2 = p.plan(['wss://r1']);
		expect(q2[0].indices).toEqual([0]);
		expect(q2[0].filters[0].until).toBe(98);
	});

	it('別のフィルタの分が混ざっても、limit 件目で床を決める', () => {
		// kind:1111 は #p と #P の両方のフィルタに合うことがある（通知）
		const p = new Paging([{ kinds: [1, 1111] }, { kinds: [1111] }], 2);
		const q = p.plan(['wss://r1']);
		const comment = (t: number) => note(t, A, 1111);
		// フィルタ0の上位2件は 100・99。フィルタ1の分（1111）が古いところで混ざる
		const out = p.apply(
			q,
			replies([['wss://r1', { finished: true, events: [note(100), note(99), comment(20), comment(10)] }]])
		);
		// フィルタ0の limit 件目＝99（一番古い 10 ではない）
		expect(out).toEqual({ kind: 'floor', floor: 99 });
	});

	it('途中経過の床は、上限まで返したものだけで決まり、届くにつれて上がる', () => {
		const p = new Paging([{ kinds: [1] }], 3);
		const q = p.plan(['wss://dense', 'wss://sparse']);
		const received = new Map<string, NostrEvent[]>();
		received.set('wss://sparse', [note(100), note(50), note(10)]);
		expect(p.provisional(q, received)).toBe(10);
		received.set('wss://dense', range(98, 100));
		expect(p.provisional(q, received)).toBe(98);
	});

	it('古い方を外したら、そこから全部のリレーで読み直す', () => {
		const p = new Paging([{ kinds: [1] }], 3);
		const q1 = p.plan(['wss://r1', 'wss://r2']);
		p.apply(
			q1,
			replies([
				['wss://r1', { finished: true, events: range(98, 100) }],
				['wss://r2', { finished: true, events: [note(1)] }]
			])
		);
		p.restartFrom(120);
		const q2 = p.plan(['wss://r1', 'wss://r2']);
		expect(q2.map((x) => [x.relay, x.filters[0].until])).toEqual([
			['wss://r1', 120],
			['wss://r2', 120]
		]);
	});

	it('リレーの URL の書き方の違い（大文字・末尾の /）は同じリレーとみなす', () => {
		const p = new Paging([{ kinds: [1] }], 3);
		const q = p.plan(['wss://Relay.example/', 'wss://relay.example']);
		expect(q).toHaveLength(1);
		const out = p.apply(q, replies([['wss://relay.example', { finished: true, events: range(98, 100) }]]));
		expect(out).toEqual({ kind: 'floor', floor: 98 });
	});
});

describe('Paging：リレーごとに聞くフィルタを分ける', () => {
	it('聞かないフィルタは送らず、床にも「取り切った」にも関わらない', () => {
		const p = new Paging([{ kinds: [1], search: 'a' }, { kinds: [1], '#t': ['a'] }], 3, (relay, i) =>
			relay === 'wss://search' ? i === 0 : i === 1
		);
		const q = p.plan(['wss://search', 'wss://normal']);
		expect(q.map((x) => [x.relay, x.indices])).toEqual([
			['wss://search', [0]],
			['wss://normal', [1]]
		]);
		const out = p.apply(
			q,
			replies([
				['wss://search', { finished: true, events: [note(100)] }],
				['wss://normal', { finished: true, events: [note(90)] }]
			])
		);
		expect(out).toEqual({ kind: 'done' });
	});
});
