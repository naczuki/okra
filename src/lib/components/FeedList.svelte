<script lang="ts">
	import Icon from './Icon.svelte';
	import type { Snippet } from 'svelte';
	import type { NostrEvent } from '../nostr/types';
	import type { Feed } from '../nostr/feed.svelte';
	import { isMuted } from '../nostr/mutes.svelte';

	let {
		items,
		loading,
		exhausted,
		onmore,
		item,
		empty = 'まだ何もありません',
		feed,
		muteExcept
	}: {
		items: NostrEvent[];
		loading: boolean;
		exhausted: boolean;
		onmore: () => void;
		item: Snippet<[NostrEvent]>;
		empty?: string;
		/** 件数の上限で新しい方を外したときに「最新に戻る」を出す */
		feed?: Feed;
		/** この人はユーザーのミュートの対象にしない（その人のプロフィール画面） */
		muteExcept?: string;
	} = $props();

	// ミュートしているものは表示のときに隠す（解除するとすぐ戻る）
	const shownItems = $derived(items.filter((e) => !isMuted(e, muteExcept)));

	let top = $state<HTMLElement>();

	function backToLatest() {
		// 重ねて開いた画面（ViewFrame）の中ならその中を、タブならページ自体を先頭へ
		const frame = top?.closest('.body');
		if (frame) frame.scrollTo({ top: 0 });
		else window.scrollTo({ top: 0 });
		void feed?.restart();
	}

	let sentinel = $state<HTMLElement>();
	const PAGE = 60;
	let shown = $state(PAGE);
	const visible = $derived(shownItems.slice(0, shown));

	$effect(() => {
		if (!sentinel) return;
		const io = new IntersectionObserver(
			(entries) => {
				if (!entries.some((e) => e.isIntersecting)) return;
				if (shown < shownItems.length) shown += PAGE;
				else onmore();
			},
			{ rootMargin: '600px 0px' }
		);
		io.observe(sentinel);
		return () => io.disconnect();
	});
</script>

<div class="top" bind:this={top}></div>
{#if feed?.trimmedNewer}
	<button type="button" class="latest" onclick={backToLatest}>
		<Icon name="arrow-up" size="1.1em" /> 最新に戻る{feed.pendingNewer > 0 ? `（新着 ${feed.pendingNewer} 件）` : ''}
	</button>
{/if}

{#each visible as event (event.id)}
	{@render item(event)}
{/each}

<div class="foot" bind:this={sentinel}>
	{#if loading}
		<span>読み込み中…</span>
	{:else if shownItems.length === 0 && feed?.sparse && !exhausted}
		<!-- 手元で絞るタイムライン（メディアなど）は、読んだ範囲に無くても前にあるかもしれない -->
		<p class="none">読み込んだ範囲には見つかりませんでした</p>
		<button type="button" onclick={onmore}>さらに前を探す</button>
	{:else if shownItems.length === 0}
		<span>{empty}</span>
	{:else if exhausted && shown >= shownItems.length}
		<span>ここまで</span>
	{:else}
		<button type="button" onclick={() => (shown < shownItems.length ? (shown += PAGE) : onmore())}>もっと見る</button>
	{/if}
</div>

<style>
	.latest {
		position: sticky;
		/* タブではヘッダーとタブの見出しが上に固定されているので、その下に出す */
		top: calc(var(--tabs-offset, 0px) + 0.5rem);
		z-index: 5;
		display: block;
		margin: 0.5rem auto;
		font: inherit;
		font-size: 0.9rem;
		padding: 0.4rem 1rem;
		border-radius: 999px;
		border: none;
		background: var(--accent);
		color: var(--on-accent);
		box-shadow: 0 3px 10px rgb(0 0 0 / 0.2);
		cursor: pointer;
	}
	.foot {
		padding: 1.25rem 1rem 6rem;
		text-align: center;
		color: var(--muted);
		font-size: 0.9rem;
	}
	.none {
		margin: 0 0 0.75rem;
	}
	button {
		font: inherit;
		padding: 0.4rem 1rem;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
	}
</style>
