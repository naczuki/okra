// 前後のタイムライン：ある投稿の時刻の前後を、そのタイムライン（ホーム・グローバル・リストなど）の条件で読む。
//
// 古い方は、ふつうのタイムラインと同じく until をその時刻にして遡る（Feed）。
// 新しい方は、リレーが「新しい順に limit 件」しか返さないので、時刻の幅（窓）を区切って
// その中を新しい方から読み切り（Paging）、窓を新しい方へずらしていく。
// 窓の幅は、古い方の最初の1ページが何秒分だったかから決め、読めた件数に合わせて広げ・狭める。
// 窓の中が多すぎるときは、窓を狭めて読み直す（一番狭い窓でも多いときは、件数にかまわず読み切る）。
import { untrack } from 'svelte';
import { fetchByRelay, readRelays, relayReachable, type LazyFilter } from './client';
import { channels } from './channels.svelte';
import { Feed, feedKey } from './feed.svelte';
import {
	channelFilters,
	globalFilters,
	homeFilters,
	isChannelPost,
	listFilters,
	profileFilters,
	userHomeFilters
} from './feeds.svelte';
import { followsOf } from './followlist';
import { followListOf } from './follows.svelte';
import { Paging, type PageOutcome } from './paging';
import { relayKey } from './relays';
import type { NostrEvent } from './types';
import type { TimelineSource } from '../stores/timelineSource';

/** タイムラインの条件：フィルタ（since・until・limit なし）と問い合わせ先 */
export interface TimelineSpec {
	filters: LazyFilter[];
	/** 問い合わせ先（空・未指定なら既定の読み込みリレー） */
	relays?: string[];
	/** relays に加えて既定の読み込みリレーも使う */
	withDefault?: boolean;
	/** 取り込むかどうか（リレーが絞りきれないもの） */
	accept?: (event: NostrEvent) => boolean;
}

/** タブ・画面と同じ条件。作れない（ログインしていない・リストが無い）ときは null */
export function timelineSpec(source: TimelineSource): TimelineSpec | null {
	switch (source.type) {
		case 'home': {
			const filters = homeFilters();
			return filters ? { filters } : null;
		}
		case 'global':
			return { filters: globalFilters(), relays: source.relays };
		case 'list': {
			const filters = listFilters(source.d);
			return filters ? { filters } : null;
		}
		case 'profile':
			return { filters: profileFilters(source.pubkey), relays: source.relays, withDefault: true };
		case 'userHome':
			return {
				filters: userHomeFilters(source.pubkey, followsOf(followListOf(source.pubkey))),
				relays: source.relays
			};
		case 'channel': {
			const id = source.id;
			const relays = [...new Set([...(channels.get(id)?.relays ?? []), ...source.relays])];
			return { filters: channelFilters(id), relays, withDefault: true, accept: (e) => isChannelPost(e, id) };
		}
	}
}

function relaysOf(spec: TimelineSpec): string[] {
	const extra = spec.relays ?? [];
	if (extra.length === 0) return readRelays();
	return spec.withDefault ? [...extra, ...readRelays()] : extra;
}

/** 1回の問い合わせでリレー×フィルタごとに求める件数 */
export const PAGE = 40;
/** 1つの窓を読み切るまでに問い合わせる回数の上限 */
const MAX_ROUNDS = 6;
/** 「新しい方を読む」1回で進める窓の数の上限 */
const MAX_WINDOWS = 8;
/** 「新しい方を読む」1回で、この件数に届くまで窓を進める */
const TARGET = 20;
export const MIN_SPAN = 60;
export const MAX_SPAN = 30 * 86_400;
/** 古い方からは幅を決められないとき（投稿が少ない）の窓の幅 */
export const DEFAULT_SPAN = 6 * 3600;
/** 窓の中がこれより多ければ、読み切る前にやめて窓を狭める */
const WINDOW_CAP = PAGE * 5;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** 最初の窓の幅：古い方の新しい PAGE 件が何秒分だったか（少なすぎて決められなければ DEFAULT_SPAN） */
export function estimateSpan(at: number, older: NostrEvent[]): number {
	const times = older
		.map((e) => e.created_at)
		.filter((t) => t <= at)
		.sort((a, b) => b - a);
	const n = Math.min(times.length, PAGE);
	if (n < 10) return DEFAULT_SPAN;
	return clamp(at - times[n - 1], MIN_SPAN, MAX_SPAN);
}

/** 次の窓の幅：少なければ広げ、多ければ狭める */
export function nextSpan(span: number, added: number): number {
	if (added < TARGET / 2) return Math.min(MAX_SPAN, span * 2);
	if (added > PAGE * 1.5) return Math.max(MIN_SPAN, Math.floor(span / 2));
	return span;
}

export type WindowResult =
	/** 窓の中を全部読み切った */
	| { kind: 'complete'; events: NostrEvent[] }
	/** 読み切れなかった。floor（含む）より新しい分は揃っている */
	| { kind: 'partial'; events: NostrEvent[]; floor: number }
	/** どのリレーからも返事が無かった */
	| { kind: 'failed'; events: NostrEvent[] };

/**
 * since〜until（until が無ければ今まで）の窓の中を、新しい方から何回か問い合わせて読む。
 * 返事を終えなかったリレーは、それ以降はあきらめる（読めた分は使う）
 */
async function readWindow(spec: TimelineSpec, since: number, until?: number): Promise<WindowResult> {
	const base = spec.filters.map((f) => (until === undefined ? { ...f, since } : { ...f, since, until }));
	const paging = new Paging(base, PAGE);
	const relays = relaysOf(spec);
	const skip = new Set<string>();
	const events: NostrEvent[] = [];
	let outcome: PageOutcome = { kind: 'none' };
	for (let round = 0; round < MAX_ROUNDS; round++) {
		const targets = relays.filter((r) => relayReachable(r) && !skip.has(relayKey(r)));
		const queries = paging.plan(targets);
		if (queries.length === 0) {
			// 聞く先が残っていない：あきらめたリレーを外して決め直す
			outcome = paging.apply([], new Map());
			break;
		}
		const replies = await fetchByRelay(queries, { timeout: 8_000 });
		for (const q of queries) {
			const key = relayKey(q.relay);
			if (!replies.get(key)?.finished) skip.add(key);
		}
		for (const r of replies.values()) events.push(...r.events);
		outcome = paging.apply(queries, replies);
		if (outcome.kind === 'done') break;
	}
	if (outcome.kind === 'done') return { kind: 'complete', events };
	if (outcome.kind === 'floor') return { kind: 'partial', events, floor: outcome.floor };
	return { kind: 'failed', events };
}

export type RangeResult =
	| { kind: 'complete'; events: NostrEvent[] }
	/** cap より多かったので途中でやめた */
	| { kind: 'too-many' }
	| { kind: 'failed' };

/**
 * since〜until（until が無ければ今まで）を抜けなく読む。
 * 1回で読み切れなければ、揃った新しい方はそのまま持っておき、残りの古い方を読み直す
 */
export async function readRange(
	spec: TimelineSpec,
	since: number,
	until: number | undefined,
	cap = Infinity
): Promise<RangeResult> {
	const found = new Map<string, NostrEvent>();
	let hi = until;
	for (;;) {
		const res = await readWindow(spec, since, hi);
		for (const e of res.events) found.set(e.id, e);
		if (res.kind === 'complete') return { kind: 'complete', events: [...found.values()] };
		if (res.kind === 'failed') return { kind: 'failed' };
		if (found.size > cap) return { kind: 'too-many' };
		// floor の秒は、同じ秒の続きがあるかもしれないので読み直す。進まないときは1秒先へ
		let next = res.floor;
		if (hi !== undefined && next >= hi) next = hi - 1;
		if (next < since) return { kind: 'complete', events: [...found.values()] };
		hi = next;
	}
}

/** 前後のタイムライン1本分 */
export class AroundTimeline {
	readonly at: number;
	/** 古い方（at を含む）。ふつうのタイムラインと同じく遡る */
	readonly older: Feed;
	/** 新しい方（at より後）。新しい順 */
	newer = $state<NostrEvent[]>([]);
	newerLoading = $state(false);
	/** 今まで読み切った（これより新しいものは、読んだ時点では無かった） */
	newerDone = $state(false);
	/** リレーから返事が無かった */
	newerFailed = $state(false);

	#spec: TimelineSpec;
	/** 新しい方をこの時刻（含む）まで読んである */
	#covered: number;
	#span = DEFAULT_SPAN;
	#generation = 0;

	constructor(spec: TimelineSpec, at: number) {
		this.#spec = spec;
		this.at = at;
		this.#covered = at;
		this.older = new Feed(() => spec.filters.map((f) => ({ ...f, until: at })), {
			relays: () => spec.relays,
			withDefault: spec.withDefault,
			accept: spec.accept,
			noLive: true,
			maxItems: 1000
		});
	}

	/** 古い方を読んでから（その間隔で窓の幅を決めて）、新しい方を読む */
	start(): Promise<void> {
		return untrack(() => this.#start());
	}

	async #start() {
		const gen = this.#generation;
		await this.older.start();
		if (gen !== this.#generation) return;
		this.#span = estimateSpan(this.at, this.older.items);
		await this.#loadNewer();
	}

	stop() {
		this.#generation++;
		this.older.stop();
	}

	loadNewer(): Promise<void> {
		return untrack(() => this.#loadNewer());
	}

	async #loadNewer() {
		if (this.newerLoading) return;
		const gen = this.#generation;
		this.newerLoading = true;
		this.newerFailed = false;
		this.newerDone = false;
		let added = 0;
		try {
			for (let w = 0; w < MAX_WINDOWS && added < TARGET; w++) {
				const now = Math.floor(Date.now() / 1000);
				if (this.#covered >= now) {
					this.newerDone = true;
					break;
				}
				const since = this.#covered + 1;
				const until = this.#covered + this.#span;
				const toNow = until >= now;
				// 一番狭い窓では、多くても読み切る
				const cap = this.#span > MIN_SPAN ? WINDOW_CAP : Infinity;
				const res = await readRange(this.#spec, since, toNow ? undefined : until, cap);
				if (gen !== this.#generation) return;
				if (res.kind === 'failed') {
					this.newerFailed = true;
					break;
				}
				if (res.kind === 'too-many') {
					// 多すぎる：窓を狭めて読み直す
					this.#span = Math.max(MIN_SPAN, Math.floor(this.#span / 4));
					continue;
				}
				const n = this.#add(res.events);
				added += n;
				this.#covered = toNow ? now : until;
				if (toNow) {
					this.newerDone = true;
					break;
				}
				this.#span = nextSpan(this.#span, n);
			}
		} finally {
			if (gen === this.#generation) this.newerLoading = false;
		}
	}

	/** 新しい方に取り込む。増えた件数を返す（記事は同じ記事の最新版だけ残す） */
	#add(events: NostrEvent[]): number {
		const byKey = new Map(this.newer.map((e) => [feedKey(e), e]));
		const before = byKey.size;
		let changed = false;
		for (const e of events) {
			if (e.created_at <= this.at) continue;
			if (this.#spec.accept && !this.#spec.accept(e)) continue;
			const key = feedKey(e);
			const prev = byKey.get(key);
			if (prev && prev.created_at >= e.created_at) continue;
			byKey.set(key, e);
			changed = true;
		}
		if (changed) this.newer = [...byKey.values()].sort((a, b) => b.created_at - a.created_at);
		return byKey.size - before;
	}
}
