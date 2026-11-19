import { untrack } from 'svelte';
import { fetchEvents, subscribe, type LazyFilter, type Subscription } from './client';
import type { NostrEvent } from './types';

export interface FeedOptions {
	/** 問い合わせ先（未指定なら既定の読み込みリレー） */
	relays?: () => string[] | undefined;
	/** relays に加えて既定の読み込みリレーも使う */
	withDefault?: boolean;
	/** 取り込むかどうか */
	accept?: (event: NostrEvent) => boolean;
	pageSize?: number;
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

	#ids = new Set<string>();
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
		const events = await fetchEvents(
			base.map((f) => ({ ...f, limit: f.limit ?? this.#pageSize })),
			{ relays, withDefault: this.#opts.withDefault }
		);
		if (gen !== this.#generation) return;
		this.addMany(events);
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
		const before = this.items.length;
		this.addMany(events);
		this.loading = false;
		if (this.items.length === before) this.exhausted = true;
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
	}

	restart() {
		this.stop();
		return this.start();
	}

	add(event: NostrEvent) {
		if (this.#ids.has(event.id)) return;
		if (this.#opts.accept && !this.#opts.accept(event)) return;
		this.#ids.add(event.id);
		const items = this.items;
		// 新しい順を保って挿入
		let i = 0;
		while (i < items.length && items[i].created_at > event.created_at) i++;
		items.splice(i, 0, event);
		const max = this.#opts.maxItems ?? 1500;
		if (items.length > max) {
			for (const e of items.splice(max)) this.#ids.delete(e.id);
		}
	}

	addMany(events: NostrEvent[]) {
		const fresh = events.filter(
			(e) => !this.#ids.has(e.id) && (!this.#opts.accept || this.#opts.accept(e))
		);
		for (const e of fresh) this.#ids.add(e.id);
		this.items = [...this.items, ...fresh].sort((a, b) => b.created_at - a.created_at);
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
