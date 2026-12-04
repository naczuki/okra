<script lang="ts">
	// 引用カード（EmbeddedNote）の名前の行に出す、引用先の投稿へのボタン：リポスト・引用のメニューと、
	// リアクション（1タップでデフォルト・＋で選ぶ）。見た目は外側の投稿のボタンと同じ（ふだんは枠なし・済みで緑の枠）にして、
	// 外側とは置き場所（カードの名前の行）と大きさで分ける。読み上げ名は「引用先〜」で始める
	import { repost } from '../nostr/actions';
	import { reactionKey, repostedByMe } from '../nostr/reactions.svelte';
	import type { NostrEvent } from '../nostr/types';
	import { openQuote } from '../stores/composer.svelte';
	import { errorText, toast } from '../stores/ui.svelte';
	import Icon from './Icon.svelte';
	import MenuItem from './MenuItem.svelte';
	import MenuSection from './MenuSection.svelte';
	import { undoRepost } from '../stores/reactionRepost';
	import PopupMenu from './PopupMenu.svelte';
	import ReactionSummary from './ReactionSummary.svelte';
	import { t } from '../i18n';

	let { event }: { event: NostrEvent } = $props();

	const uid = $props.id();
	let menuOpen = $state(false);
	let repostButton = $state<HTMLElement>();
	const reposted = $derived(repostedByMe(reactionKey(event)));
	const label = $derived(reposted ? t.embed.quotedRepostQuoteDone : t.embed.quotedRepostQuote);

	async function doRepost() {
		menuOpen = false;
		try {
			await repost(event);
			toast(t.embed.toastQuotedReposted);
		} catch (e) {
			toast(errorText(e), true);
		}
	}
</script>

<span class="actions">
	<button
		bind:this={repostButton}
		type="button"
		class="repost"
		class:reposted
		aria-label={label}
		title={label}
		aria-expanded={menuOpen}
		popovertarget="{uid}-repost"><Icon name="repost" size={15} /></button
	>
	<PopupMenu id="{uid}-repost" anchor={repostButton} bind:open={menuOpen} label={t.embed.quotedRepostQuote}>
		<!-- 外側の投稿のメニューと見分けられるよう、見出しを出す（読み上げはメニューの名前で伝わる） -->
		<p class="menu-head" aria-hidden="true">{t.embed.quotedMenuHead}</p>
		<MenuItem icon="repost" onclick={doRepost}>{t.note.repost}</MenuItem>
		<MenuItem
			icon="quote"
			onclick={() => {
				menuOpen = false;
				openQuote(event);
			}}>{t.note.quote}</MenuItem
		>
		{#if reposted}
			<MenuSection><MenuItem icon="undo" danger onclick={() => undoRepost(event)}>{t.note.undoRepost}</MenuItem></MenuSection>
		{/if}
	</PopupMenu>
	<ReactionSummary {event} quoted />
</span>

<style>
	.actions {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		flex: none;
	}
	.repost {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 28px;
		min-height: 28px;
		padding: 0 0.35rem;
		font: inherit;
		color: var(--muted);
		background: none;
		border: 1px solid transparent;
		border-radius: 999px;
		cursor: pointer;
	}
	.repost:hover {
		background: var(--surface-2);
	}
	.repost:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	/* リポスト済み：外側の投稿と同じく、色に加えて枠が付く */
	.repost.reposted {
		color: var(--accent);
		border-color: var(--accent);
	}
	.menu-head {
		margin: 0.2rem 1.1rem 0.15rem;
		font-size: 0.78rem;
		color: var(--muted);
	}
	.repost[aria-expanded='true'] {
		color: var(--text);
		background: var(--surface-2);
		border-color: var(--border-strong);
	}
</style>
