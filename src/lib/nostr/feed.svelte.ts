import { untrack } from 'svelte';
import { fetchEvents, streamEvents, subscribe, type LazyFilter, type Subscription } from './client';
import { addressOf, isAddressable } from './tags';
import type { NostrEvent } from './types';

/** 同じものとみなすキー：記事などアドレス指定のイベントは版が違っても同じ記事 */
function feedKey(event: NostrEvent): string {
	return isAddressable(event) ? addressOf(event) : event.id;
}

export interface FeedOptions {
	/** 問い合わせ先（未指定なら既定の読み込みリレー） */
	relays?: () => string[] | undefined;
	/** relays に加えて既定の読み込みリレーも使う */
	withDefault?: boolean;
	/** 取り込むかどうか */
	accept?: (event: NostrEvent) => boolean;
	pageSize?: number;
	/** 手元に残す件数の上限（既定 200）。超えたら遠い方から外す */
	maxItems?: number;
	/** 新着を購読しない（検索など） */
	noLive?: boolean;
}

/** タイムライン1本分。過去分の取得と新着の購読を持つ */
export class Feed {
	items = $state<NostrEvent[]>([]);
	loading = $state(false);
	exhausted = $state(false);
	started = $state(false);
	/** 古い方を読み込んだため、新しい方を外している（「最新に戻る」で戻す） */
	trimmedNewer = $state(false);
	/** 新しい方を外している間に届いた新着の数 */
	pendingNewer = $state(0);

	/** feedKey -> 取り込んだイベント */
	#ids = new Map<string, NostrEvent>();
	#sub?: Subscription;
	#makeFilters: () => LazyFilter[] | null;
	#opts: FeedOptions;
	#generation = 0;

	constructor(makeFilters: () => LazyFilter[] | null, opts: FeedOptions = {}) {
		this.#makeFilters = makeFilters;
		this.#opts = opts;
	}

	get #pageSize() {
		return this.#opts.pageSize ?? 40;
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
		const gen = ++this.#generation;
		const relays = this.#opts.relays?.();
		if (!this.#opts.noLive) {
			const since = Math.floor(Date.now() / 1000);
			this.#sub = subscribe(
				base.map((f) => ({ ...f, since })),
				(e) => this.add(e),
				{ relays, withDefault: this.#opts.withDefault }
			);
		}
		this.loading = true;
		// 届いた分から順に出す（全部のリレーの返事を待たない）
		const events = await streamEvents(
			base.map((f) => ({ ...f, limit: f.limit ?? this.#pageSize })),
			(batch) => {
				if (gen === this.#generation) this.addMany(batch);
			},
			{ relays, withDefault: this.#opts.withDefault }
		);
		if (gen !== this.#generation) return;
		this.loading = false;
		if (events.length === 0) this.exhausted = true;
	}

	loadMore(): Promise<void> {
		return untrack(() => this.#loadMore());
	}

	async #loadMore() {
		if (!this.started || this.loading || this.exhausted) return;
		const base = this.#makeFilters();
		if (!base) return;
		const oldest = this.items.at(-1)?.created_at;
		if (oldest === undefined) return;
		const gen = this.#generation;
		this.loading = true;
		const events = await fetchEvents(
			base.map((f) => ({ ...f, until: oldest - 1, limit: this.#pageSize })),
			{ relays: this.#opts.relays?.(), withDefault: this.#opts.withDefault }
		);
		if (gen !== this.#generation) return;
		const oldestBefore = this.items.at(-1);
		this.addMany(events, 'older');
		this.loading = false;
		if (this.items.at(-1) === oldestBefore) this.exhausted = true;
	}

	get #max() {
		return this.#opts.maxItems ?? 200;
	}

	/** 上限を超えた分を外す。older＝古い方を読んだので新しい方（先頭）を外す */
	#trim(direction: 'newer' | 'older') {
		const items = this.items;
		const over = items.length - this.#max;
		if (over <= 0) return;
		const removed = direction === 'older' ? items.splice(0, over) : items.splice(this.#max);
		for (const e of removed) this.#ids.delete(feedKey(e));
		if (direction === 'older') this.trimmedNewer = true;
		else this.exhausted = false;
	}

	stop() {
		untrack(() => this.#stop());
	}

	#stop() {
		this.#generation++;
		this.#sub?.close();
		this.#sub = undefined;
		this.#ids.clear();
		this.items = [];
		this.started = false;
		this.loading = false;
		this.exhausted = false;
		this.trimmedNewer = false;
		this.pendingNewer = 0;
	}

	restart() {
		this.stop();
		return this.start();
	}

	add(event: NostrEvent) {
		const key = feedKey(event);
		const existing = this.#ids.get(key);
		if (existing && existing.created_at >= event.created_at) return;
		if (this.#opts.accept && !this.#opts.accept(event)) return;
		if (this.trimmedNewer) {
			// 新しい方を外している間は差し込まず、数だけ数える（「最新に戻る」で読み直す）
			this.pendingNewer++;
			return;
		}
		const items = this.items;
		if (existing) {
			// 記事が書き直された：古い版を外す
			const at = items.indexOf(existing);
			if (at >= 0) items.splice(at, 1);
		}
		this.#ids.set(key, event);
		// 新しい順を保って挿入
		let i = 0;
		while (i < items.length && items[i].created_at > event.created_at) i++;
		items.splice(i, 0, event);
		this.#trim('newer');
	}

	/** まとめて取り込む。older は「もっと見る」で読んだ古い分 */
	addMany(events: NostrEvent[], direction: 'newer' | 'older' = 'newer') {
		const replaced = new Set<NostrEvent>();
		const fresh: NostrEvent[] = [];
		for (const e of events) {
			if (this.#opts.accept && !this.#opts.accept(e)) continue;
			const key = feedKey(e);
			const existing = this.#ids.get(key);
			if (existing && existing.created_at >= e.created_at) continue;
			if (existing) replaced.add(existing);
			this.#ids.set(key, e);
			fresh.push(e);
		}
		const kept = replaced.size ? this.items.filter((e) => !replaced.has(e)) : this.items;
		const unique = fresh.filter((e) => this.#ids.get(feedKey(e)) === e);
		this.items = [...kept, ...unique].sort((a, b) => b.created_at - a.created_at);
		this.#trim(direction);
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
