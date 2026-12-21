<script lang="ts">
	// リアクション（kind:7）・リポスト（kind:6／16）そのものの 🔁 ボタンと、リポスト・引用のメニュー。
	// ふつうの投稿・引用カードの 🔁 と同じく、押すとメニューが開く。下の投稿のメニューと見分けられるよう、見出しを出す。
	// 枠つきの小さいボタンで、名前の行（ActivityActions）と「リアクション・リポスト一覧」の行（ReactionSummary）で使う
	import { reactionKey, repostedByMe } from '../nostr/reactions.svelte';
	import type { NostrEvent } from '../nostr/types';
	import { openQuote } from '../stores/composer.svelte';
	import { repostReaction, undoRepost } from '../stores/reactionRepost';
	import Icon from './Icon.svelte';
	import MenuItem from './MenuItem.svelte';
	import MenuSection from './MenuSection.svelte';
	import PopupMenu from './PopupMenu.svelte';
	import { t } from '../i18n';

	let { event }: { event: NostrEvent } = $props();

	const uid = $props.id();
	let menuOpen = $state(false);
	let button = $state<HTMLElement>();
	const isReaction = $derived(event.kind === 7);
	const reposted = $derived(repostedByMe(reactionKey(event)));
	const menuLabel = $derived(isReaction ? t.note.repostQuoteThisReaction : t.note.repostQuoteThisRepost);
	const label = $derived(reposted ? t.note.repostedLabel(menuLabel) : menuLabel);
</script>

<button
	bind:this={button}
	type="button"
	class="repost"
	class:reposted
	aria-label={label}
	title={label}
	aria-expanded={menuOpen}
	popovertarget="{uid}-repost"><Icon name="repost" size={15} /></button
>
<PopupMenu id="{uid}-repost" anchor={button} bind:open={menuOpen} label={menuLabel}>
	<!-- 下の投稿のメニューと見分けられるよう、見出しを出す（読み上げはメニューの名前で伝わる） -->
	<p class="menu-head" aria-hidden="true">{isReaction ? t.note.thisReactionHead : t.note.thisRepostHead}</p>
	<MenuItem
		icon="repost"
		onclick={() => {
			menuOpen = false;
			void repostReaction(event);
		}}>{t.note.repost}</MenuItem
	>
	<MenuItem
		icon="quote"
		onclick={() => {
			menuOpen = false;
			openQuote(event);
		}}>{t.note.quote}</MenuItem
	>
	{#if reposted}
		<MenuSection
			><MenuItem
				icon="undo"
				danger
				onclick={() => {
					menuOpen = false;
					void undoRepost(event);
				}}>{t.note.undoRepost}</MenuItem
			></MenuSection
		>
	{/if}
</PopupMenu>

<style>
	.repost {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: none;
		font: inherit;
		color: var(--muted);
		background: none;
		border: 1px solid var(--border);
		border-radius: 999px;
		min-width: 28px;
		min-height: 28px;
		padding: 0 0.4rem;
		cursor: pointer;
	}
	.repost:hover {
		background: var(--surface-2);
	}
	.repost:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.repost[aria-expanded='true'] {
		color: var(--text);
		background: var(--surface-2);
		border-color: var(--border-strong);
	}
	/* リポスト済み：色に加えて、枠を太くして形でも分かるようにする */
	.repost.reposted {
		color: var(--accent);
		border-color: var(--accent);
		box-shadow: inset 0 0 0 1px var(--accent);
	}
	.menu-head {
		margin: 0.2rem 1.1rem 0.15rem;
		font-size: 0.78rem;
		color: var(--muted);
	}
</style>
