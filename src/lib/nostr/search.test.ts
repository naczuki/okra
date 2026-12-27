// 検索（NIP-50）の kind・期間の指定を、リレーを差し替えて確かめる
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NostrEvent } from './types';

const relay = vi.hoisted(() => ({
	filters: [] as Record<string, unknown>[],
	calls: [] as { filters: Record<string, unknown>[]; relays?: string[] }[],
	relays: undefined as string[] | undefined,
	events: [] as NostrEvent[],
	signal: undefined as AbortSignal | undefined,
	beforeBatch: undefined as (() => void) | undefined
}));

vi.mock('./client', () => ({
	MAX_SEARCH_FILTERS_PER_REQ: 6,
	streamEvents: async (
		filters: Record<string, unknown>[],
		onBatch: (events: NostrEvent[]) => void,
		opts: { relays?: string[]; signal?: AbortSignal }
	) => {
		relay.filters = filters;
		relay.calls.push({ filters, relays: opts.relays });
		relay.relays = opts.relays;
		relay.signal = opts.signal;
		relay.beforeBatch?.();
		onBatch(relay.events);
		return relay.events;
	}
}));

vi.mock('../stores/settings.svelte', () => ({
	settings: { searchRelays: ['wss://search.example'] }
}));

const { dateToUnix, parseKinds, quotedWord, refineResults, matchesTerm, parseTerm, searchAcceptor, searchFilters, searchNotes, searchRelayRouter, splitOr, todayInput, userPostFilters, kindOnlyFilters } = await import('./search');

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);

function ev(id: string, kind: number, created_at: number, pubkey = A, tags: string[][] = []): NostrEvent {
	return { id: id.padEnd(64, '0'), kind, created_at, pubkey, tags, content: '', sig: '' };
}

beforeEach(() => {
	relay.filters = [];
	relay.calls = [];
	relay.relays = undefined;
	relay.events = [];
	relay.signal = undefined;
	relay.beforeBatch = undefined;
});

describe('parseKinds', () => {
	it('数字だけを重複なしで取り出す', () => {
		expect(parseKinds('1, 40 41、1')).toEqual([1, 40, 41]);
	});
	it('範囲外や数字でないものは捨てる', () => {
		expect(parseKinds('65536 -1 abc 1.5 30023')).toEqual([30023]);
		expect(parseKinds('')).toEqual([]);
	});
});

describe('kindOnlyFilters', () => {
	it('全体なら authors なしで kind ごと（kind:0 も読む）', () => {
		expect(kindOnlyFilters([30078, 0, 30078], undefined, 100)).toEqual([
			{ kinds: [30078], since: 100 },
			{ kinds: [0], since: 100 }
		]);
	});
	it('範囲のユーザーで絞る。範囲が空なら読まない', () => {
		expect(kindOnlyFilters([1], [A], undefined, 200)).toEqual([{ kinds: [1], authors: [A], until: 200 }]);
		expect(kindOnlyFilters([1], [])).toEqual([]);
	});
});

describe('userPostFilters', () => {
	it('kind ごとに authors のフィルタを作り、期間を付ける（search は付けない）', () => {
		expect(userPostFilters([A, B], [1, 30023], 100, 200)).toEqual([
			{ kinds: [1], authors: [A, B], since: 100, until: 200 },
			{ kinds: [30023], authors: [A, B], since: 100, until: 200 }
		]);
	});
	it('プロフィール（kind:0）は読まない・期間が無ければ付けない', () => {
		expect(userPostFilters([A], [0, 1, 1])).toEqual([{ kinds: [1], authors: [A] }]);
		expect(userPostFilters([A], [0])).toEqual([]);
		expect(userPostFilters([], [1])).toEqual([]);
	});
});

describe('quotedWord', () => {
	it('" で囲んだ1語なら中身を返す（全角も）', () => {
		expect(quotedWord(' "npub1abc" ')).toBe('npub1abc');
		expect(quotedWord('“npub1abc”')).toBe('npub1abc');
		expect(quotedWord('＂npub1abc＂')).toBe('npub1abc');
	});
	it('囲んでいない・空白を含む・空なら undefined', () => {
		expect(quotedWord('npub1abc')).toBeUndefined();
		expect(quotedWord('"a b"')).toBeUndefined();
		expect(quotedWord('""')).toBeUndefined();
		expect(quotedWord('"abc')).toBeUndefined();
	});
});

describe('dateToUnix', () => {
	it('端末のタイムゾーンでのその日の始まりと終わり', () => {
		const start = dateToUnix('2026-11-20');
		const end = dateToUnix('2026-11-20', true);
		expect(start).toBe(new Date(2026, 10, 20).getTime() / 1000);
		expect(end).toBe(new Date(2026, 10, 21).getTime() / 1000 - 1);
	});
	it('時刻を指定すると、その分から・その分の終わりまで', () => {
		expect(dateToUnix('2026-11-20', false, '21:05')).toBe(new Date(2026, 10, 20, 21, 5).getTime() / 1000);
		expect(dateToUnix('2026-11-20', true, '21:05')).toBe(new Date(2026, 10, 20, 21, 5, 59).getTime() / 1000);
	});
	it('時刻だけなら今日の日付', () => {
		expect(dateToUnix('', false, '08:30', '2026-12-04')).toBe(new Date(2026, 11, 4, 8, 30).getTime() / 1000);
		expect(dateToUnix('', true, '', '2026-12-04')).toBeUndefined();
	});
	it('空や形が違うものは undefined', () => {
		expect(dateToUnix('')).toBeUndefined();
		expect(dateToUnix('2026-11-20', false, '9時')).toBeUndefined();
		expect(dateToUnix('2026/11/20')).toBeUndefined();
	});
	it('今日の日付を YYYY-MM-DD で返す', () => {
		expect(todayInput(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
	});
});

describe('refineResults', () => {
	it('kind・作者・期間で絞り直し、新しい順に並べる', () => {
		const events = [
			ev('1', 1, 100),
			ev('2', 42, 300),
			ev('3', 7, 200),
			ev('4', 1, 250, B),
			ev('5', 1, 50),
			ev('6', 1, 400)
		];
		const out = refineResults(events, { kinds: [1, 42], authors: [A], since: 100, until: 300 });
		expect(out.map((e) => e.id[0])).toEqual(['2', '1']);
	});
	it('長文記事は同じ記事の最新版だけ残す', () => {
		const d = [['d', 'post']];
		const events = [ev('1', 30023, 100, A, d), ev('2', 30023, 200, A, d), ev('3', 30023, 150, B, d)];
		const out = refineResults(events, { kinds: [30023] });
		expect(out.map((e) => e.id[0])).toEqual(['2', '3']);
	});
	it('プロフィール（kind:0）は同じ人の最新版だけ残す', () => {
		const events = [ev('1', 0, 100), ev('2', 0, 300), ev('3', 0, 200, B), ev('4', 1, 250)];
		const out = refineResults(events, { kinds: [0, 1] });
		expect(out.map((e) => e.id[0])).toEqual(['2', '4', '3']);
	});
});

describe('splitOr', () => {
	it('前後に空白のある大文字の OR で分ける（全角の空白も）', () => {
		expect(splitOr('なつき OR natsuki\u3000OR\u3000なっちゃん')).toEqual(['なつき', 'natsuki', 'なっちゃん']);
	});
	it('OR の左右の空白区切り（AND）はそのまま', () => {
		expect(splitOr('ラーメン 味噌 OR うどん')).toEqual(['ラーメン 味噌', 'うどん']);
	});
	it('小文字の or・言葉の中の OR・空の言葉・同じ言葉は分けない／除く', () => {
		expect(splitOr('a or b')).toEqual(['a or b']);
		expect(splitOr('ORANGE')).toEqual(['ORANGE']);
		expect(splitOr('a OR a')).toEqual(['a']);
	});
	it('中に OR がある（ ）はまとまりとして展開する', () => {
		expect(splitOr('ラーメン (味噌 OR 醤油)')).toEqual(['ラーメン 味噌', 'ラーメン 醤油']);
		expect(splitOr('（a OR b） (c OR d) OR e')).toEqual(['a c', 'a d', 'b c', 'b d', 'e']);
		expect(splitOr('x ((a OR b) y OR z)')).toEqual(['x a y', 'x b y', 'x z']);
	});
	it('AND（空白）だけのカッコも、まとまりとして外す', () => {
		expect(splitOr('(ラーメン 味噌) OR うどん')).toEqual(['ラーメン 味噌', 'うどん']);
		expect(splitOr('(a b) (c OR d)')).toEqual(['a b c', 'a b d']);
	});
	it('中に空白も OR も無いカッコ・対応のとれないカッコは文字のまま', () => {
		expect(splitOr('ラーメン (笑) OR うどん')).toEqual(['ラーメン (笑)', 'うどん']);
		expect(splitOr('a (b OR c')).toEqual(['a (b', 'c']);
	});
	it('組み合わせが多すぎたら undefined', () => {
		const five = '(a OR b) (c OR d) (e OR f) (g OR h) (i OR j)';
		expect(splitOr(five)).toBeUndefined();
		expect(splitOr('(a OR b) (c OR d) (e OR f) (g OR h)')).toHaveLength(16);
	});
});

describe('searchNotes', () => {
	it('OR でつないだ言葉は、言葉ごとにフィルタを分けて送り、結果をまとめる', async () => {
		relay.events = [ev('1', 1, 150), ev('2', 1, 160), ev('1', 1, 150)];
		const out = await searchNotes('なつき OR natsuki', undefined, { kinds: [1] });
		expect(relay.filters).toEqual([
			{ kinds: [1], search: 'なつき', limit: 50 },
			{ kinds: [1], search: 'natsuki', limit: 50 }
		]);
		expect(out.map((e) => e.id[0])).toEqual(['2', '1']);
	});
	it('中止済みなら、リレーに何も送らない', async () => {
		const ac = new AbortController();
		ac.abort();
		const out = await searchNotes('nostr', undefined, { signal: ac.signal });
		expect(out).toEqual([]);
		expect(relay.filters).toEqual([]);
	});
	it('中止の合図をリレーへの問い合わせに渡し、中止後に届いた分は知らせない', async () => {
		const ac = new AbortController();
		const onUpdate = vi.fn();
		relay.events = [ev('1', 1, 100)];
		relay.beforeBatch = () => ac.abort();
		await searchNotes('nostr', undefined, { onUpdate, signal: ac.signal });
		expect(relay.signal).toBe(ac.signal);
		expect(onUpdate).not.toHaveBeenCalled();
	});
	it('kind ごとにフィルタを分け、期間を付けて検索リレーに送る', async () => {
		relay.events = [ev('1', 1, 150), ev('2', 42, 160), ev('3', 1, 999)];
		const updates: string[][] = [];
		const out = await searchNotes(' nostr ', undefined, {
			kinds: [1, 42],
			since: 100,
			until: 200,
			onUpdate: (events) => updates.push(events.map((e) => e.id[0]))
		});
		expect(relay.relays).toEqual(['wss://search.example']);
		expect(relay.filters).toEqual([
			{ kinds: [1], search: 'nostr', limit: 100, since: 100, until: 200 },
			{ kinds: [42], search: 'nostr', limit: 100, since: 100, until: 200 }
		]);
		// リレーが期間で絞らなかったものは手元で外す
		expect(out.map((e) => e.id[0])).toEqual(['2', '1']);
		expect(updates).toEqual([['2', '1']]);
	});

	it('kind を指定しなければ kind:1 だけ・期間なし（これまでどおり）', async () => {
		await searchNotes('nostr', [A]);
		expect(relay.filters).toEqual([{ kinds: [1], search: 'nostr', limit: 100, authors: [A] }]);
	});

	it('authors が多いときは kind ごとに500人ずつ分ける', async () => {
		const authors = Array.from({ length: 501 }, (_, i) => i.toString(16).padStart(64, '0'));
		await searchNotes('nostr', authors, { kinds: [1, 1111] });
		expect(relay.filters.map((f) => [(f.kinds as number[])[0], (f.authors as string[]).length])).toEqual([
			[1, 500],
			[1, 1],
			[1111, 500],
			[1111, 1]
		]);
	});

	it('空の検索語では問い合わせない', async () => {
		expect(await searchNotes('  ')).toEqual([]);
		expect(relay.filters).toEqual([]);
	});
});

describe('searchFilters', () => {
	it('言葉×kind が6つまでなら kind ごとに分ける', () => {
		const f = searchFilters(['a', 'b'], [1, 42, 30023], { limit: 100 });
		expect(f).toHaveLength(6);
		expect(f.every((x) => x.kinds?.length === 1)).toBe(true);
		expect(f[0].limit).toBe(50);
	});
	it('多いときは言葉ごとに1つにまとめ、件数を割る', () => {
		const f = searchFilters(['a', 'b', 'c', 'd', 'e'], [1, 42, 1111, 30023], { limit: 100 });
		expect(f).toHaveLength(5);
		expect(f[0]).toEqual({ kinds: [1, 42, 1111, 30023], search: 'a', limit: 25 });
	});
	it('1語なら件数はそのまま', () => {
		expect(searchFilters(['a'], [1], { limit: 40, extra: { since: 5 } })).toEqual([
			{ since: 5, kinds: [1], search: 'a', limit: 40 }
		]);
	});
});

describe('to（そのユーザー宛て）', () => {
	const toB = (id: string, content: string, tags = [['p', B]]) => ({ ...ev(id, 1, 100, A, tags), content });

	it('検索リレーには言葉と #p、ふつうのリレーには #p だけで聞くものを足す（OR でも1つ）', () => {
		expect(searchFilters(['a', 'b'], [1], { limit: 100, to: B, toLimit: 300 })).toEqual([
			{ kinds: [1], '#p': [B], search: 'a', limit: 50 },
			{ kinds: [1], '#p': [B], search: 'b', limit: 50 },
			{ kinds: [1], '#p': [B], limit: 300 }
		]);
	});
	it('タグだけの言葉なら、#t と #p で聞く', () => {
		expect(searchFilters(['#okra'], [1], { limit: 40, to: B })).toEqual([{ '#p': [B], kinds: [1], '#t': ['okra'], limit: 40 }]);
	});
	it('searchNotes：宛てていないもの・言葉の無いものは手元で外し、受信箱リレーにも聞く', async () => {
		relay.events = [toB('1', 'カレー'), toB('2', 'うどん'), toB('3', 'カレー', []), toB('4', 'カレー', [['p', A]])];
		const out = await searchNotes('カレー', [A], { to: B, toRelays: async () => ['wss://inbox.example'] });
		expect(out.map((e) => e.id[0])).toEqual(['1']);
		expect(relay.calls.map((c) => c.relays)).toEqual([['wss://search.example'], ['wss://inbox.example']]);
		expect(relay.calls[1].filters).toEqual([{ '#p': [B], kinds: [1], limit: 300, authors: [A] }]);
	});
	it('検索ワードが無ければ、宛てているかだけを確かめる（保存したタブ）', () => {
		const ok = searchAcceptor([], B);
		expect(ok(toB('1', 'うどん'))).toBe(true);
		expect(ok(toB('2', 'うどん', []))).toBe(false);
	});
	it('検索ワード無しのフィルタにも #p が付く', () => {
		expect(userPostFilters([A], [1], undefined, undefined, B)).toEqual([{ kinds: [1], authors: [A], '#p': [B] }]);
		expect(kindOnlyFilters([1], undefined, undefined, undefined, B)).toEqual([{ kinds: [1], '#p': [B] }]);
	});
});

describe('タグ検索', () => {
	const tagged = (id: string, tags: string[], content = '', extra: string[][] = []) =>
		ev(id, 30023, 100, A, [...tags.map((x) => ['t', x]), ...extra]);

	it('言葉をタグとそれ以外に分ける', () => {
		expect(parseTerm('#matometr ラーメン ＃Nostr')).toEqual({ tags: ['matometr', 'Nostr'], words: ['ラーメン'] });
	});
	it('タグだけならタグで聞く（検索リレー用は作らない）', () => {
		expect(searchFilters(['#Matometr'], [30023], { limit: 40 })).toEqual([
			{ kinds: [30023], '#t': ['Matometr', 'matometr'], limit: 40 }
		]);
	});
	it('タグ＋言葉なら、タグで聞くものと、言葉とタグで検索リレーに聞くもの', () => {
		expect(searchFilters(['#matometr ラーメン'], [30023], { limit: 40 })).toEqual([
			{ kinds: [30023], '#t': ['matometr'], limit: 40 },
			{ kinds: [30023], '#t': ['matometr'], search: 'ラーメン', limit: 40 }
		]);
	});
	it('タグは全部、言葉は本文か題名に全部（大文字小文字は見ない）', () => {
		const e = { ...tagged('1', ['matometr', 'nostr']), content: '味噌ラーメン', tags: [['t', 'matometr'], ['t', 'Nostr'], ['title', 'Okra']] };
		expect(matchesTerm(e, parseTerm('#matometr #nostr'))).toBe(true);
		expect(matchesTerm(e, parseTerm('#matometr ラーメン okra'))).toBe(true);
		expect(matchesTerm(e, parseTerm('#matometr うどん'))).toBe(false);
		expect(matchesTerm(e, parseTerm('#matometr #zap'))).toBe(false);
	});
	it('タグの言葉に当てはまらないものは外す。タグの無い言葉の結果は検索リレーに任せる', () => {
		const ok = searchAcceptor(['#matometr ラーメン', 'okra']);
		expect(ok({ ...tagged('1', ['matometr']), content: 'ラーメン' })).toBe(true);
		expect(ok({ ...tagged('2', ['matometr']), content: 'うどん' })).toBe(false);
		expect(ok({ ...tagged('3', ['matometr']), content: 'okra の話' })).toBe(true);
		expect(ok({ ...tagged('4', []), content: 'オクラ' })).toBe(true);
		expect(searchAcceptor(['#matometr'])({ ...tagged('5', ['nostr']) })).toBe(false);
	});
	it('search 付きは検索リレーへ、タグだけはそれ以外へ', () => {
		const use = searchRelayRouter(['wss://search.example/']);
		expect(use('wss://search.example', { search: 'a' })).toBe(true);
		expect(use('wss://search.example', { '#t': ['a'] })).toBe(false);
		expect(use('wss://yabu.me', { '#t': ['a'] })).toBe(true);
		expect(use('wss://yabu.me', { search: 'a' })).toBe(false);
	});
	it('searchNotes：タグだけのフィルタはふつうの読み込みリレーに聞き、手元で絞る', async () => {
		relay.events = [
			{ ...tagged('1', ['matometr']), content: 'ラーメン' },
			{ ...tagged('2', ['matometr']), content: 'うどん' }
		];
		const out = await searchNotes('#matometr ラーメン', undefined, { kinds: [30023] });
		expect(relay.calls).toHaveLength(2);
		expect(relay.calls[0].relays).toEqual(['wss://search.example']);
		expect(relay.calls[1].relays).toBeUndefined();
		expect(relay.calls[1].filters).toEqual([{ kinds: [30023], '#t': ['matometr'], limit: 100 }]);
		expect(out.map((e) => e.id[0])).toEqual(['1']);
	});
});
