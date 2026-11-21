// ↑（一番上に戻る）のボタンを置く所（タブの並び・重ねた画面）と、その中のタイムライン（FeedList）をつなぐ。
// 古い方を読んで新しい方を外したタイムラインは、↑ で一番上に戻るときに読み直す（最新に戻る）
import { getContext, setContext, untrack } from 'svelte';
import type { Feed } from '../nostr/feed.svelte';

export class TopHost {
	#entries = $state.raw<{ feed: Feed; el: Element }[]>([]);
	/** スクロールする要素（重ねた画面の中身）。無ければページ自体 */
	readonly scroller: () => Element | null | undefined;

	constructor(scroller: () => Element | null | undefined = () => null) {
		this.scroller = scroller;
	}

	/** タイムラインを登録する（el はタイムラインの先頭の要素）。戻り値で外す。$effect の中から呼んでも依存関係にならない */
	register(feed: Feed, el: Element): () => void {
		const entry = { feed, el };
		untrack(() => (this.#entries = [...this.#entries, entry]));
		return () => untrack(() => (this.#entries = this.#entries.filter((e) => e !== entry)));
	}

	/** within（表示中のタブなど）の中にあるタイムライン。省略なら全部 */
	feeds(within?: Element | null): Feed[] {
		return this.#entries.filter((e) => !within || within.contains(e.el)).map((e) => e.feed);
	}
}

const KEY = Symbol('to-top');

export function setTopHost(host: TopHost) {
	setContext(KEY, host);
}

export function getTopHost(): TopHost | undefined {
	return getContext<TopHost | undefined>(KEY);
}

/**
 * 一番上に戻る（scroller が無ければページ自体）。新しい方を外しているタイムラインは読み直す
 * （読み直すときは中身が入れ替わるので、なめらかには動かさない）
 */
export function goTop(scroller: Element | null | undefined, feeds: Feed[]) {
	const trimmed = feeds.filter((f) => f.trimmedNewer);
	const smooth = trimmed.length === 0 && !matchMedia('(prefers-reduced-motion: reduce)').matches;
	const options: ScrollToOptions = { top: 0, behavior: smooth ? 'smooth' : 'instant' };
	if (scroller) scroller.scrollTo(options);
	else window.scrollTo(options);
	for (const f of trimmed) void f.restart();
}
