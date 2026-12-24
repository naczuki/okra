import { untrack } from 'svelte';
import { addEventSource } from './cache.svelte';
import { noteHashtagsSeen } from './hashtagTrend';
import {
	fetchByRelay,
	readRelays,
	relayReachable,
	RESUME_MARGIN_SEC,
	subscribe,
	type LazyFilter,
	type Subscription
} from './client';
import { Paging, type PageOutcome } from './paging';
import { relayKey } from './relays';
import { addressOf, isAddressable } from './tags';
import type { NostrEvent } from './types';

/** 同じものとみなすキー：記事などアドレス指定のイベントは版が違っても同じ記事 */
export function feedKey(event: NostrEvent): string {
	return isAddressable(event) ? addressOf(event) : event.id;
}

export interface FeedOptions {
	/** 問い合わせ先（未指定なら既定の読み込みリレー） */
	relays?: () => string[] | undefined;
	/** relays に加えて既定の読み込みリレーも使う */
	withDefault?: boolean;
	/** 取り込むかどうか */
	accept?: (event: NostrEvent) => boolean;
	/**
	 * そのリレーにそのフィルタを聞くか（未指定なら全部のリレーに全部聞く）。
	 * 検索リレーには search 付きだけ、ふつうのリレーにはタグだけのものを聞く、のように分けるとき
	 */
	filterRelay?: (relay: string, filter: LazyFilter) => boolean;
	pageSize?: number;
	/** 手元に残す件数の上限（既定 200）。超えたら遠い方から外す */
	maxItems?: number;
	/** 新着を購読しない（検索など） */
	noLive?: boolean;
	/**
	 * 「もっと見る」で遡らない画面（スレッドの返信・記事のコメント）。
	 * 抜けの無い範囲に絞らず、届いたものは全部出す
	 */
	noPaging?: boolean;
	/**
	 * accept で多くを外すタイムライン（プロフィールの「メディア」タブ）。
	 * 最初の読み込みでも、出せた件数が目安に届くまで続けて問い合わせる。
	 * 目安の件数は pageSize に関係なく、ふつうのタイムラインと同じ（pageSize は1回に読む量だけを変える）
	 */
	sparse?: boolean;
}

/** 1回の問い合わせでリレー×フィルタごとに求める件数（既定） */
export const PAGE_SIZE = 40;
/** 「もっと見る」1回で、新しく出せた件数が目安に届くまで続けて問い合わせる回数の上限 */
const MAX_ROUNDS = 4;
/** 「もっと見る」で新しい方を外すとき、読む前に出ていたものの下から何件を残すか（読んでいるあたり） */
const KEEP_READING = 40;

/** タイムライン1本分。過去分の取得と新着の購読を持つ */
export class Feed {
	/**
	 * 出すもの（新しい順）。変えるときはいつも新しい配列を入れる（$state.raw）。
	 * $state だとイベントの中のタグまで1つずつ見張りが付いて重いうえ、#ids に入れた元のイベントと同じものに
	 * ならず、書き直された記事の古い版が外れずに2つ並んでいた（2026-12-22）
	 */
	items = $state.raw<NostrEvent[]>([]);
	loading = $state(false);
	exhausted = $state(false);
	started = $state(false);
	/** 古い方を読み込んだため、新しい方を外している（↑ で一番上に戻るときに読み直す） */
	trimmedNewer = $state(false);

	/** feedKey -> 取り込んだイベント（表示中のものと、床より古いのでまだ出していないもの） */
	#ids = new Map<string, NostrEvent>();
	/** 床より古いので、まだ出していないもの（feedKey -> イベント）。床が下がったら出す */
	#held = new Map<string, NostrEvent>();
	/**
	 * 表示するのはこの時刻（含む）より新しいものだけ（ここより新しい分は、どのリレーの分も抜けなく揃っている）。
	 * undefined はまだ決まっていない（全部出す）
	 */
	#floor: number | undefined;
	#paging?: Paging;
	/** 一番上を見ていない画面（FeedList）。1つでもある間は、新着を差し込まずに取っておく */
	#holders = new Set<object>();
	/** 一番上を見ていない間に届いた新着（feedKey -> イベント）。全部の画面が一番上に戻ったら入れる */
	#waiting = new Map<string, NostrEvent>();
	/** 一番上に戻ったら読み直す（restartAtTop を呼んだとき、一番上を見ていなかった） */
	#restartPending = false;
	#sub?: Subscription;
	/** 新着の購読を休んでいる（pause） */
	#paused = false;
	/** 今読んでいる条件（新着の購読を再開するときに使う） */
	#base?: LazyFilter[];
	/** 休み始めた時刻（秒）。再開したら、ここからの分を聞く */
	#pausedAt?: number;
	/** 引用・通知などで ID 指定で出すとき、このタイムラインが持っているものを使えるようにしている間の、外す関数 */
	#unregister?: () => void;
	#makeFilters: () => LazyFilter[] | null;
	#opts: FeedOptions;
	#generation = 0;

	constructor(makeFilters: () => LazyFilter[] | null, opts: FeedOptions = {}) {
		this.#makeFilters = makeFilters;
		this.#opts = opts;
	}

	get #pageSize() {
		return this.#opts.pageSize ?? PAGE_SIZE;
	}

	/** 「もっと見る」1回で新しく出したい件数の目安 */
	get #target() {
		return (this.#opts.sparse ? PAGE_SIZE : this.#pageSize) / 2;
	}

	/** まばらなタイムライン（FeedOptions.sparse）か。何も出せていなくても「ここまで」でなければ続きがある */
	get sparse(): boolean {
		return !!this.#opts.sparse;
	}

	/** filterRelay があるとき：聞くフィルタが同じリレーをまとめて、まとまりごとに購読する */
	#subscribeSplit(filters: LazyFilter[], use: (relay: string, filter: LazyFilter) => boolean): Subscription {
		const groups = new Map<string, { relays: string[]; filters: LazyFilter[] }>();
		for (const relay of this.#relays()) {
			const picked = filters.filter((f) => use(relay, f));
			if (picked.length === 0) continue;
			const key = picked.map((f) => filters.indexOf(f)).join(',');
			const g = groups.get(key);
			if (g) g.relays.push(relay);
			else groups.set(key, { relays: [relay], filters: picked });
		}
		const subs = [...groups.values()].map((g) => subscribe(g.filters, (e) => this.add(e), { relays: g.relays }));
		return {
			update: () => {
				// 差し替えは使わない（条件が変わったら読み直す）
			},
			close: () => subs.forEach((s) => s.close())
		};
	}

	/** 問い合わせ先：relays の指定（withDefault なら既定の読み込みリレーも）。指定が無ければ既定の読み込みリレー */
	#relays(): string[] {
		const extra = this.#opts.relays?.() ?? [];
		if (extra.length === 0) return readRelays();
		return this.#opts.withDefault ? [...extra, ...readRelays()] : extra;
	}

	#visible(event: NostrEvent): boolean {
		return this.#opts.noPaging || this.#floor === undefined || event.created_at >= this.#floor;
	}

	/** $effect の中から呼んでも依存関係にならないよう untrack する */
	start(): Promise<void> {
		return untrack(() => this.#start());
	}

	async #start() {
		if (this.started) return;
		const base = this.#makeFilters();
		if (!base || base.length === 0) return;
		this.started = true;
		// 取り込んだ投稿は、引用・リポスト・通知の対象などで ID 指定で出すときにも使う（リレーに聞き直さない）
		this.#unregister ??= addEventSource((id) => this.#ids.get(id) ?? this.#waiting.get(id));
		const gen = ++this.#generation;
		const use = this.#opts.filterRelay;
		const paging = new Paging(base, this.#pageSize, use && ((relay, i) => use(relay, base[i])));
		this.#paging = paging;
		if (!this.#opts.noLive) {
			const since = Math.floor(Date.now() / 1000);
			this.#base = base;
			if (this.#paused) this.#pausedAt = since;
			else this.#listen(since);
		}
		this.loading = true;
		// 届いた分から順に出す（全部のリレーの返事を待たない）
		const first = await this.#round(gen, paging, true);
		if (gen !== this.#generation) return;
		// まばらなタイムラインは、1回目で目安に届かなければ「もっと見る」と同じく続けて問い合わせる
		if (this.#opts.sparse && first?.kind === 'floor' && this.items.length < this.#target) {
			if (!(await this.#fill(gen, paging, this.items.length, MAX_ROUNDS - 1))) return;
		}
		this.loading = false;
		this.#trim('newer');
	}

	/** since より新しいものを受け取り続ける */
	#listen(since: number) {
		if (!this.#base) return;
		const live = this.#base.map((f) => ({ ...f, since }));
		const use = this.#opts.filterRelay;
		this.#sub = use
			? this.#subscribeSplit(live, use)
			: subscribe(live, (e) => this.add(e), { relays: this.#opts.relays?.(), withDefault: this.#opts.withDefault });
	}

	/**
	 * 新着の購読を休む・再開する（ほかの画面の下に隠れている間。covered.svelte.ts）。出しているものはそのまま残す。
	 * 再開するときは休み始めた少し前から聞くので、休んでいる間の投稿も届く
	 */
	pause(on: boolean) {
		untrack(() => {
			if (on === this.#paused) return;
			this.#paused = on;
			if (!this.#base) return;
			if (on) {
				this.#sub?.close();
				this.#sub = undefined;
				this.#pausedAt = Math.floor(Date.now() / 1000);
			} else if (this.#pausedAt !== undefined) {
				this.#listen(this.#pausedAt - RESUME_MARGIN_SEC);
				this.#pausedAt = undefined;
			}
		});
	}

	/**
	 * 1回分を問い合わせて取り込み、床を決め直す。
	 * stream なら届いた分から表示する（そのつど、その時点で分かる床より古いものは隠す）。
	 * skip のリレーには聞かない。返事を終えなかったリレーは skip に足す（同じ「もっと見る」の中で何度も待たない）
	 */
	async #round(
		gen: number,
		paging: Paging,
		stream: boolean,
		skip = new Set<string>()
	): Promise<PageOutcome | undefined> {
		const queries = paging.plan(this.#relays(), (r) => relayReachable(r) && !skip.has(relayKey(r)));
		if (queries.length === 0) return undefined;
		const received = new Map<string, NostrEvent[]>();
		const replies = await fetchByRelay(queries, {
			onBatch: stream
				? (batch) => {
						if (gen !== this.#generation) return;
						for (const { relay, event } of batch) {
							const key = relayKey(relay);
							const list = received.get(key);
							if (list) list.push(event);
							else received.set(key, [event]);
						}
						const floor = paging.provisional(queries, received);
						if (floor !== undefined && (this.#floor === undefined || floor > this.#floor)) {
							this.#setFloor(floor);
						}
						this.#ingest(batch.map((b) => b.event));
					}
				: undefined
		});
		if (gen !== this.#generation) return undefined;
		for (const q of queries) {
			const key = relayKey(q.relay);
			if (!replies.get(key)?.finished) skip.add(key);
		}
		this.#ingest([...replies.values()].flatMap((r) => r.events));
		const outcome = paging.apply(queries, replies);
		if (outcome.kind === 'floor') {
			this.#setFloor(outcome.floor);
		} else if (outcome.kind === 'done') {
			this.#setFloor(-Infinity);
			this.exhausted = true;
		}
		return outcome;
	}

	loadMore(): Promise<void> {
		return untrack(() => this.#loadMore());
	}

	async #loadMore() {
		if (!this.started || this.loading || this.exhausted || this.#opts.noPaging) return;
		const paging = this.#paging;
		if (!paging) return;
		const gen = this.#generation;
		const had = this.items.length;
		this.loading = true;
		if (!(await this.#fill(gen, paging, 0, MAX_ROUNDS))) return;
		this.loading = false;
		// 一度に上限より多く読むこともある（遅いリレーを待っていた分がまとめて出るなど）。そのまま上限まで外すと、
		// 読んでいる投稿（読む前の下の端のあたり）まで無くなって現在地を見失うので、そこは残す（次に読んだときに外す）
		this.#trim('older', Math.max(0, had - Math.min(KEEP_READING, Math.floor(this.#max / 5))));
	}

	/**
	 * 新しく出せた件数（shown から数える）が目安に届くまで、rounds 回まで続けて問い合わせる。
	 * 床を決めているリレーにだけ続きを聞くので、1回で進む幅が小さいことがあるため。
	 * 途中で読み直し・停止されたら false
	 */
	async #fill(gen: number, paging: Paging, shown: number, rounds: number): Promise<boolean> {
		const skip = new Set<string>();
		for (let round = 0; round < rounds; round++) {
			const before = this.items.length;
			const outcome = await this.#round(gen, paging, false, skip);
			if (gen !== this.#generation) return false;
			shown += this.items.length - before;
			if (outcome?.kind !== 'floor' || shown >= this.#target) break;
		}
		return true;
	}

	get #max() {
		return this.#opts.maxItems ?? 200;
	}

	/** 床を変える。床より古くなったものは隠し、床より新しくなった（届いていたが隠していた）ものを出す */
	#setFloor(floor: number) {
		if (this.#opts.noPaging || floor === this.#floor) return;
		this.#floor = floor;
		const show: NostrEvent[] = [];
		for (const [key, e] of this.#held) {
			if (!this.#visible(e)) continue;
			show.push(e);
			this.#held.delete(key);
		}
		const keep: NostrEvent[] = [];
		for (const e of this.items) {
			if (this.#visible(e)) keep.push(e);
			else this.#held.set(feedKey(e), e);
		}
		if (show.length === 0 && keep.length === this.items.length) return;
		this.items = [...keep, ...show].sort((a, b) => b.created_at - a.created_at);
	}

	/** 上限を超えた分を外す。older＝古い方を読んだので新しい方（先頭）を外す（most 件まで） */
	#trim(direction: 'newer' | 'older', most = Infinity) {
		const over = Math.min(this.items.length - this.#max, most);
		if (over <= 0) return;
		const items = [...this.items];
		const removed = direction === 'older' ? items.splice(0, over) : items.splice(this.#max);
		this.items = items;
		for (const e of removed) this.#ids.delete(feedKey(e));
		if (direction === 'older') {
			this.trimmedNewer = true;
			this.#waiting.clear();
			return;
		}
		this.exhausted = false;
		// 古い方を外したので、残した一番古いところから遡り直す。床より古くて持っていた分は、間がつながらなくなるので捨てる
		const last = items.at(-1);
		if (last && this.#paging && !this.#opts.noPaging) {
			for (const key of this.#held.keys()) this.#ids.delete(key);
			this.#held.clear();
			this.#floor = last.created_at;
			this.#paging.restartFrom(last.created_at);
		}
	}

	stop() {
		untrack(() => this.#stop());
	}

	#stop() {
		this.#generation++;
		this.#restartPending = false;
		this.#sub?.close();
		this.#sub = undefined;
		this.#base = undefined;
		this.#pausedAt = undefined;
		this.#unregister?.();
		this.#unregister = undefined;
		this.#ids.clear();
		this.#held.clear();
		this.#floor = undefined;
		this.#paging = undefined;
		// 一番上を見ていない画面（#holders）はそのまま。読み直したあとの新着も、一番上に戻るまで取っておく
		this.#waiting.clear();
		this.items = [];
		this.started = false;
		this.loading = false;
		this.exhausted = false;
		this.trimmedNewer = false;
	}

	restart() {
		this.stop();
		return this.start();
	}

	/**
	 * 条件・問い合わせ先が変わったときに読み直す。一番上を見ているなら今すぐ、見ていなければ
	 * 一番上に戻ったときに読み直す（読み直すと中身が入れ替わって、見ている投稿が動くため）。
	 * 読み込んでいなければ何もしない（次に start したときに新しい条件で読む）
	 */
	restartAtTop() {
		untrack(() => {
			if (!this.started) return;
			if (this.#holders.size === 0) void this.restart();
			else this.#restartPending = true;
		});
	}

	/**
	 * holder（タイムラインを出している画面）が一番上を見ていない間は on にする。
	 * どれか1つでも一番上を見ていない間は、新着を上に差し込まずに取っておく（見ている投稿が動かないように）。
	 * 全部が一番上に戻ったら、取っておいた新着を入れる
	 */
	hold(holder: object, on: boolean) {
		untrack(() => {
			if (on) {
				this.#holders.add(holder);
				return;
			}
			if (!this.#holders.delete(holder) || this.#holders.size > 0) return;
			if (this.#restartPending) {
				// 取っておいた新着は、読み直しで取り直す
				void this.restart();
				return;
			}
			const waiting = [...this.#waiting.values()];
			this.#waiting.clear();
			for (const e of waiting) this.add(e);
		});
	}

	add(event: NostrEvent) {
		const key = feedKey(event);
		const existing = this.#ids.get(key);
		if (existing && existing.created_at >= event.created_at) return;
		if (this.#opts.accept && !this.#opts.accept(event)) return;
		// 投稿欄の # の候補（TL で直近によく見るハッシュタグ）に数える
		noteHashtagsSeen(event);
		// 新しい方を外している間は差し込まない（↑ で一番上に戻るときに読み直す）
		if (this.trimmedNewer) return;
		if (this.#holders.size > 0) {
			// 一番上に戻ったら読み直すことが決まっていれば、取っておかない（読み直しで取り直す）
			if (this.#restartPending) return;
			// 一番上を見ていない間は取っておく（同じものは新しい版だけ）
			const waiting = this.#waiting.get(key);
			if (!waiting || waiting.created_at < event.created_at) this.#waiting.set(key, event);
			// 取っておく数にも上限を付ける。実況中に下を読んだまま何時間も置くと、上限なしでは溜まり続けて
			// メモリを使い、戻ったときに全部を1件ずつ差し込んで固まる（2026-12-15）。
			// 上限を超えたら捨てて、一番上に戻ったときに読み直す（表示の上限を超えた分は、どのみち出せない）
			if (this.#waiting.size > this.#max) {
				this.#waiting.clear();
				this.#restartPending = true;
			}
			return;
		}
		// 床より古いもの（つなぎ直したときに送り直されたものなど）は、遡ったときに読む
		if (!this.#visible(event)) return;
		const items = [...this.items];
		if (existing) {
			// 記事が書き直された：古い版を外す
			const at = items.indexOf(existing);
			if (at >= 0) items.splice(at, 1);
			this.#held.delete(key);
		}
		this.#ids.set(key, event);
		// 新しい順を保って挿入
		let i = 0;
		while (i < items.length && items[i].created_at > event.created_at) i++;
		items.splice(i, 0, event);
		this.items = items;
		this.#trim('newer');
	}

	/** まとめて取り込む。older は「もっと見る」で読んだ古い分 */
	addMany(events: NostrEvent[], direction: 'newer' | 'older' = 'newer') {
		this.#ingest(events);
		this.#trim(direction);
	}

	/** まとめて取り込む（上限で外すのは呼ぶ側）。床より古いものはまだ出さずに持っておく */
	#ingest(events: NostrEvent[]) {
		const replaced = new Set<NostrEvent>();
		const shown: NostrEvent[] = [];
		for (const e of events) {
			if (this.#opts.accept && !this.#opts.accept(e)) continue;
			noteHashtagsSeen(e);
			const key = feedKey(e);
			const existing = this.#ids.get(key);
			if (existing && existing.created_at >= e.created_at) continue;
			if (existing) {
				replaced.add(existing);
				this.#held.delete(key);
			}
			this.#ids.set(key, e);
			if (this.#visible(e)) shown.push(e);
			else this.#held.set(key, e);
		}
		if (replaced.size === 0 && shown.length === 0) return;
		const kept = replaced.size ? this.items.filter((e) => !replaced.has(e)) : this.items;
		const unique = shown.filter((e) => this.#ids.get(feedKey(e)) === e);
		this.items = [...kept, ...unique].sort((a, b) => b.created_at - a.created_at);
	}
}

/** authors が多いときにフィルタを分割する */
export function chunkAuthors(authors: string[], base: LazyFilter, size = 300): LazyFilter[] {
	const out: LazyFilter[] = [];
	for (let i = 0; i < authors.length; i += size) {
		out.push({ ...base, authors: authors.slice(i, i + size) });
	}
	return out;
}
