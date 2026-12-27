import { MAX_SEARCH_FILTERS_PER_REQ, streamEvents, type LazyFilter } from './client';
import { chunkAuthors } from './feed.svelte';
import { relayKey } from './relays';
import { addressOf, isAddressable } from './tags';
import type { NostrEvent } from './types';
import { settings } from '../stores/settings.svelte';
import { t } from '../i18n';

/** 検索画面で選べる kind（プロフィールは人の行、ほかは Note で表示する） */
export const SEARCH_KINDS = [
	{ kind: 1, label: t.search.kindNote },
	{ kind: 42, label: t.search.kindChannel },
	{ kind: 1111, label: t.search.kindComment },
	{ kind: 30023, label: t.search.kindArticle },
	{ kind: 0, label: t.search.kindProfile }
] as const;

/** 置き換え可能イベント（NIP-01。kind:0・3・10000〜19999）：同じ人の同じ kind は最新版だけが有効 */
function isReplaceable(kind: number): boolean {
	return kind === 0 || kind === 3 || (kind >= 10000 && kind < 20000);
}

/** 同じものとみなすキー：記事などは同じアドレス、プロフィールなどは同じ人の同じ kind を1つにまとめる */
function resultKey(e: NostrEvent): string {
	if (isAddressable(e)) return addressOf(e);
	if (isReplaceable(e.kind)) return `${e.kind}:${e.pubkey}`;
	return e.id;
}

export interface SearchOptions {
	/** 探す kind（既定は kind:1 だけ） */
	kinds?: number[];
	/** この時刻（UNIX 秒）以降 */
	since?: number;
	/** この時刻（UNIX 秒）以前 */
	until?: number;
	/** このユーザー（公開鍵）宛て（p タグに入っているもの）だけ */
	to?: string;
	/** to のユーザーの受信箱リレー（ふつうの読み込みリレーに足して聞く。調べ終わるのを待たずに検索リレーへは聞き始める） */
	toRelays?: () => Promise<string[]>;
	/** 届いた分から順に知らせる（全リレーの返事を待たずに表示するため） */
	onUpdate?: (events: NostrEvent[]) => void;
	/** 中止したら、リレーへの購読を閉じて終える（条件を変えて検索し直すとき） */
	signal?: AbortSignal;
}

/** ユーザー to 宛て（返信・メンションなど、p タグに入っている）か。to が無ければ何でも通す */
export function isAddressedTo(e: NostrEvent, to: string | undefined): boolean {
	return !to || e.tags.some((x) => x[0] === 'p' && x[1] === to);
}

/**
 * キーワード無しでユーザーだけを指定したときに、その人たちの投稿を新しい順に読むフィルタ
 * （NIP-50 の search は使わず、ふだんのタイムラインと同じく authors で読む）。
 * kind ごとにフィルタを分ける（多い kind:1 だけで上限に達しないように）。
 * プロフィール（kind:0）は結果の上にカードで出すので、ここでは読まない
 */
export function userPostFilters(
	authors: string[],
	kinds: number[],
	since?: number,
	until?: number,
	to?: string
): LazyFilter[] {
	if (authors.length === 0) return [];
	return [...new Set(kinds)]
		.filter((k) => k !== 0)
		.map((kind) => {
			const f: LazyFilter = { kinds: [kind], authors: [...authors] };
			if (to) f['#p'] = [to];
			if (since !== undefined) f.since = since;
			if (until !== undefined) f.until = until;
			return f;
		});
}

/**
 * 検索ワードもユーザーも無く、種類だけを選んだときに、その種類を新しい順に読むフィルタ（2026-12-09 にユーザーと決めた）。
 * 検索リレーはキーワード無しを断る（search.nos.today は「search filter is required」）ので、ふつうの読み込みリレーに聞く。
 * authors が undefined なら全体。to があれば、そのユーザー宛てのものだけ。kind ごとにフィルタを分ける（多い kind だけで上限に達しないように）
 */
export function kindOnlyFilters(
	kinds: number[],
	authors: string[] | undefined,
	since?: number,
	until?: number,
	to?: string
): LazyFilter[] {
	if (authors && authors.length === 0) return [];
	return [...new Set(kinds)].map((kind) => {
		const f: LazyFilter = { kinds: [kind] };
		if (authors) f.authors = [...authors];
		if (to) f['#p'] = [to];
		if (since !== undefined) f.since = since;
		if (until !== undefined) f.until = until;
		return f;
	});
}

/**
 * 検索欄全体が "…" で囲まれた1語なら、その中身（ID として開かずに文字として探すため）。
 * 「"npub1…"」のように npub などを本文から探したいとき用。全角の “…”・＂…＂ も同じ
 */
export function quotedWord(text: string): string | undefined {
	const m = /^["“”＂]([^\s"“”＂]+)["“”＂]$/.exec(text.trim());
	return m ? m[1] : undefined;
}

/** OR で分けた言葉がこれより多くなる検索はしない（言葉ごとに検索リレーに聞くので） */
export const MAX_OR_TERMS = 16;

const OPEN = new Set(['(', '（']);
const CLOSE = new Set([')', '）']);
const SPACE = /[\s\u3000]/;
const OR_RE = /[\s\u3000]OR[\s\u3000]/;

/** カッコの対応がとれているか（とれていなければ、カッコはただの文字として扱う） */
function balanced(text: string): boolean {
	let depth = 0;
	for (const c of text) {
		if (OPEN.has(c)) depth++;
		else if (CLOSE.has(c) && --depth < 0) return false;
	}
	return depth === 0;
}

/** i にある開きカッコに対応する閉じカッコの位置 */
function closeOf(text: string, i: number): number {
	let depth = 0;
	for (let j = i; j < text.length; j++) {
		if (OPEN.has(text[j])) depth++;
		else if (CLOSE.has(text[j]) && --depth === 0) return j;
	}
	return text.length - 1;
}

/** カッコの外にある「 OR 」で分ける */
function splitTopOr(text: string, parens: boolean): string[] {
	const out: string[] = [];
	let depth = 0;
	let last = 0;
	for (let i = 0; i < text.length; i++) {
		const c = text[i];
		if (parens && OPEN.has(c)) depth++;
		else if (parens && CLOSE.has(c)) depth--;
		else if (depth === 0 && SPACE.test(c) && text.startsWith('OR', i + 1) && SPACE.test(text[i + 3] ?? '')) {
			out.push(text.slice(last, i));
			last = i + 4;
			i += 3;
		}
	}
	out.push(text.slice(last));
	return out;
}

/** OR を含む式を、OR の無い言葉の並び（AND の組）に展開する。多すぎたら undefined */
function expand(text: string, parens: boolean): string[] | undefined {
	const out: string[] = [];
	for (const part of splitTopOr(text, parens)) {
		let combos = [''];
		let i = 0;
		let literal = '';
		while (i < part.length) {
			const c = part[i];
			if (parens && OPEN.has(c)) {
				const j = closeOf(part, i);
				const inner = part.slice(i + 1, j);
				// 中に空白（AND）か OR があるカッコだけを、まとまりとして扱う（「(笑)」などは文字のまま）
				if (OR_RE.test(inner) || SPACE.test(inner)) {
					const sub = expand(inner, parens);
					if (!sub) return undefined;
					const head = literal;
					literal = '';
					combos = combos.flatMap((a) => sub.map((b) => `${a} ${head} ${b} `));
					if (combos.length > MAX_OR_TERMS) return undefined;
				} else {
					literal += part.slice(i, j + 1);
				}
				i = j + 1;
				continue;
			}
			literal += c;
			i++;
		}
		for (const a of combos) out.push(`${a} ${literal}`);
		if (out.length > MAX_OR_TERMS * 4) return undefined;
	}
	return out;
}

/**
 * 検索の言葉を OR で分ける（検索リレーは OR に対応していないので、言葉ごとに別々に聞いてまとめる）。
 * OR は半角の大文字で、前後に空白（全角も）があるときだけ。空白区切りは AND で、OR より先にまとまる。
 * 中に OR がある（ ）はまとまりとして展開する（「ラーメン (味噌 OR 醤油)」→「ラーメン 味噌」「ラーメン 醤油」）。
 * 展開した言葉が MAX_OR_TERMS より多ければ undefined。2026-12-04 にユーザーと決めた（エゴサのタブ用）
 */
export function splitOr(query: string): string[] | undefined {
	const terms = expand(query, balanced(query));
	if (!terms) return undefined;
	const out = [...new Set(terms.map((s) => s.replace(/[\s\u3000]+/g, ' ').trim()).filter(Boolean))];
	return out.length > MAX_OR_TERMS ? undefined : out;
}

/** 「1, 40 41」のような入力を kind の配列にする（0〜65535 の整数だけ） */
export function parseKinds(text: string): number[] {
	return [
		...new Set(
			text
				.split(/[\s,、，]+/)
				.filter((s) => /^\d{1,5}$/.test(s))
				.map(Number)
				.filter((n) => n <= 65535)
		)
	];
}

/**
 * 日付入力（YYYY-MM-DD）と時刻入力（HH:MM）を、端末のタイムゾーンでの UNIX 秒にする。
 * 時刻が空なら、開始は 0:00、end を true にすると終了の 23:59 として扱う。
 * end のときはその分の終わり（59 秒）まで含める。日付が空で時刻だけあるときは today の日付にする
 */
export function dateToUnix(value: string, end = false, time = '', today = todayInput()): number | undefined {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || (time ? today : ''));
	if (!m) return undefined;
	const [y, mo, d] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
	let [h, mi] = end ? [23, 59] : [0, 0];
	if (time) {
		const t = /^(\d{2}):(\d{2})/.exec(time);
		if (!t) return undefined;
		[h, mi] = [Number(t[1]), Number(t[2])];
	}
	const date = new Date(y, mo, d, h, mi, end ? 59 : 0);
	if (Number.isNaN(date.getTime())) return undefined;
	return Math.floor(date.getTime() / 1000);
}

/** 端末のタイムゾーンでの今日の日付（YYYY-MM-DD、日付入力の max 用） */
export function todayInput(now = new Date()): string {
	const p = (n: number) => String(n).padStart(2, '0');
	return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/** 検索結果を条件で絞り直し、記事・プロフィールなどは最新版だけ残して新しい順に並べる */
export function refineResults(
	events: NostrEvent[],
	cond: { kinds: number[]; authors?: string[]; since?: number; until?: number; to?: string }
): NostrEvent[] {
	const kinds = new Set(cond.kinds);
	const allowed = cond.authors ? new Set(cond.authors) : null;
	const latest = new Map<string, NostrEvent>();
	for (const e of events) {
		if (!kinds.has(e.kind)) continue;
		if (allowed && !allowed.has(e.pubkey)) continue;
		if (!isAddressedTo(e, cond.to)) continue;
		if (cond.since !== undefined && e.created_at < cond.since) continue;
		if (cond.until !== undefined && e.created_at > cond.until) continue;
		const key = resultKey(e);
		const prev = latest.get(key);
		if (!prev || prev.created_at < e.created_at) latest.set(key, e);
	}
	return [...latest.values()].sort((a, b) => b.created_at - a.created_at);
}

/** 検索の言葉1つ（空白で区切った AND の組）を、タグ（#…・＃…）とそれ以外の言葉に分ける */
export function parseTerm(term: string): { tags: string[]; words: string[] } {
	const tags: string[] = [];
	const words: string[] = [];
	for (const w of term.split(/[\s\u3000]+/).filter(Boolean)) {
		const m = /^[#＃](.+)$/.exec(w);
		if (m) tags.push(m[1]);
		else words.push(w);
	}
	return { tags: [...new Set(tags)], words };
}

function norm(s: string): string {
	return s.normalize('NFKC').toLowerCase();
}

/** t タグで聞く値（入れたままのものと小文字。t タグは小文字で付けることになっている（NIP-24）） */
function tagValues(tag: string): string[] {
	return [...new Set([tag, tag.toLowerCase()])];
}

/** タグを含む言葉に、イベントが当てはまるか（タグは全部付いていて、言葉は本文・題名・要約に全部入っている） */
export function matchesTerm(e: NostrEvent, term: { tags: string[]; words: string[] }): boolean {
	const has = new Set(e.tags.filter((x) => x[0] === 't' && x[1]).map((x) => norm(x[1])));
	if (!term.tags.every((tag) => has.has(norm(tag)))) return false;
	if (term.words.length === 0) return true;
	const text = norm(
		[e.content, ...e.tags.filter((x) => (x[0] === 'title' || x[0] === 'summary') && x[1]).map((x) => x[1])].join('\n')
	);
	return term.words.every((w) => text.includes(norm(w)));
}

/**
 * 検索の結果として出してよいか（2026-12-04 にユーザーと決めたタグ検索）。
 * タグを含む言葉は、ふつうのリレーにタグ（#t）だけで聞いて手元で絞るので、ここで確かめる。
 * タグの無い言葉の結果は、文字の一致を検索リレーに任せる（タグで聞いた分の取りこぼしだけ外す）
 * to（そのユーザー宛て）があるときは、ふつうのリレーに #p だけでも聞く（searchFilters）ので、どの言葉も手元で確かめる
 */
export function searchAcceptor(terms: string[], to?: string): (e: NostrEvent) => boolean {
	const parsed = terms.map(parseTerm);
	if (to) return (e) => isAddressedTo(e, to) && (parsed.length === 0 || parsed.some((p) => matchesTerm(e, p)));
	const tagged = parsed.filter((p) => p.tags.length > 0);
	const plain = parsed.filter((p) => p.tags.length === 0);
	if (tagged.length === 0) return () => true;
	const queried = new Set(tagged.map((p) => norm(p.tags[0])));
	return (e) => {
		if (tagged.some((p) => matchesTerm(e, p))) return true;
		if (plain.length === 0) return false;
		const fromTag = e.tags.some((x) => x[0] === 't' && x[1] && queried.has(norm(x[1])));
		return !fromTag || plain.some((p) => matchesTerm(e, p));
	};
}

/** to で検索するとき、ふつうのリレーに #p だけで聞く件数（言葉は手元で絞るので、多めに取る） */
const TO_LIMIT = 300;

/** 言葉にタグを含むものがあるか */
export function hasTagTerm(terms: string[]): boolean {
	return terms.some((q) => parseTerm(q).tags.length > 0);
}

/**
 * どのリレーにどのフィルタを聞くか：search 付きは検索リレーだけ、タグだけのもの（search 無し）は検索リレー以外
 * （検索リレーは search の無いフィルタを断る。search.nos.today は「search filter is required」）
 */
export function searchRelayRouter(searchRelays: string[]): (relay: string, f: LazyFilter) => boolean {
	const set = new Set(searchRelays.map(relayKey));
	return (relay, f) => (f.search !== undefined) === set.has(relayKey(relay));
}

/**
 * 検索で送るフィルタを作る（ふつうの検索と保存したタブで共通）。
 * 言葉×kind が少なければ kind ごとに分ける（1つにまとめると、多い kind:1 だけで上限に達するため）。
 * 多いとき（OR・kind を増やしたとき）は言葉ごとに1つにまとめて、1回の REQ に収める（リレーの負荷を抑える。
 * nostr.wine は1つの REQ に検索フィルタ6つまで）。件数（limit）も言葉の数で割って、全体を元の1語のときと同じくらいにする。
 * タグ（#…）を含む言葉は、最初のタグで聞く search 無しのフィルタ（ふつうのリレー用）にし、ほかの言葉もあれば
 * その言葉とタグで聞く検索リレー用のフィルタも足す（残りのタグ・言葉は searchAcceptor で手元で絞る）
 * to（そのユーザー宛て）があれば全部に #p を付け、ふつうのリレーに #p だけで聞くフィルタも足す（言葉は searchAcceptor で手元で絞る）。
 * nostr.wine は search と #p を一緒に送ると #p を無視するため（search.nos.today は両方で絞る。2026-12-27 に試した）
 */
export function searchFilters(
	terms: string[],
	kinds: number[],
	opts: { limit: number; authors?: string[]; to?: string; /** #p だけで聞くフィルタの件数（既定は limit） */ toLimit?: number; extra?: Partial<LazyFilter> }
): LazyFilter[] {
	const extra: Partial<LazyFilter> = opts.to ? { ...opts.extra, '#p': [opts.to] } : { ...opts.extra };
	const perKind = terms.length * kinds.length <= MAX_SEARCH_FILTERS_PER_REQ;
	const limit = terms.length > 1 ? Math.max(Math.floor(opts.limit / 4), Math.floor(opts.limit / terms.length)) : opts.limit;
	const out: LazyFilter[] = [];
	const push = (base: LazyFilter) => out.push(...(opts.authors ? chunkAuthors(opts.authors, base, 500) : [base]));
	for (const q of terms) {
		const { tags, words } = parseTerm(q);
		for (const k of perKind ? kinds.map((k) => [k]) : [kinds]) {
			if (tags.length === 0) {
				push({ ...extra, kinds: k, search: q, limit });
				continue;
			}
			const t = tagValues(tags[0]);
			push({ ...extra, kinds: k, '#t': t, limit });
			if (words.length) push({ ...extra, kinds: k, '#t': t, search: words.join(' '), limit });
		}
	}
	// タグだけの言葉なら上の #t のフィルタで足りる
	if (opts.to && terms.some((q) => parseTerm(q).tags.length === 0)) {
		for (const k of kinds) push({ ...extra, kinds: [k], limit: opts.toLimit ?? opts.limit });
	}
	return out;
}

/**
 * NIP-50 検索。authors を渡すとその人たちの投稿だけから探す
 * （フォロー内検索＝フォロー一覧、個人ページ内検索＝その人1人）。
 * フィルタの作り方は searchFilters。タグだけのフィルタはふつうの読み込みリレーに聞く。
 * リレーが authors・kind・期間で絞らなかった場合に備えて、手元でも絞り直す。
 */
export async function searchNotes(
	query: string,
	authors?: string[],
	opts: SearchOptions = {}
): Promise<NostrEvent[]> {
	const terms = splitOr(query);
	if (!terms) throw new Error(t.search.errorTooManyOr(MAX_OR_TERMS));
	if (terms.length === 0) return [];
	const kinds = opts.kinds?.length ? [...new Set(opts.kinds)] : [1];
	const cond = { kinds, authors, since: opts.since, until: opts.until, to: opts.to };
	const extra: Partial<LazyFilter> = {};
	if (opts.since !== undefined) extra.since = opts.since;
	if (opts.until !== undefined) extra.until = opts.until;
	const filters = searchFilters(terms, kinds, { limit: 100, authors, to: opts.to, toLimit: TO_LIMIT, extra });
	if (filters.length === 0) return [];
	if (opts.signal?.aborted) return [];
	const accept = searchAcceptor(terms, opts.to);
	const refine = (list: NostrEvent[]) => refineResults(list.filter(accept), cond);
	const received: NostrEvent[] = [];
	const onBatch = (batch: NostrEvent[]) => {
		if (!opts.onUpdate || opts.signal?.aborted) return;
		received.push(...batch);
		opts.onUpdate(refine(received));
	};
	const bySearch = filters.filter((f) => f.search !== undefined);
	const byTag = filters.filter((f) => f.search === undefined);
	const askReadRelays = async () => {
		const extraRelays = opts.to && opts.toRelays ? await opts.toRelays() : [];
		if (opts.signal?.aborted) return [];
		const where = extraRelays.length ? { relays: extraRelays, withDefault: true } : {};
		return streamEvents(byTag, onBatch, { ...where, timeout: 12_000, signal: opts.signal });
	};
	const results = await Promise.all([
		bySearch.length
			? streamEvents(bySearch, onBatch, { relays: settings.searchRelays, timeout: 12_000, signal: opts.signal })
			: [],
		// タグだけ・to だけ：ふつうの読み込みリレーに聞く
		byTag.length ? askReadRelays() : []
	]);
	return refine(results.flat());
}
