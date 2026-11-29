<script lang="ts">
	// 長文記事（NIP-23 kind:30023）のカード。タップで全文を開く
	import { repost } from '../nostr/actions';
	import { articleMeta, naddrOf } from '../nostr/article';
	import { putAddressable, putEvent } from '../nostr/cache.svelte';
	import type { NostrEvent } from '../nostr/types';
	import { auth } from '../stores/auth.svelte';
	import { openQuote } from '../stores/composer.svelte';
	import { openView } from '../stores/nav.svelte';
	import { settings } from '../stores/settings.svelte';
	import { clock, errorText, fullTime, absoluteTime, toast } from '../stores/ui.svelte';
	import Avatar from './Avatar.svelte';
	import Icon from './Icon.svelte';
	import ReactionSummary from './ReactionSummary.svelte';
	import UserName from './UserName.svelte';
	import ZapButton from './ZapButton.svelte';
	import PopupMenu from './PopupMenu.svelte';
	import MenuItem from './MenuItem.svelte';
	import { showEventInfo } from '../stores/eventInfo.svelte';
	import BookmarkMenuItems from './BookmarkMenuItems.svelte';
	import { timelineSourceGetter } from '../stores/timelineSource';
	import { deleteEvents } from '../nostr/deletions.svelte';
	import { confirmAction } from '../stores/confirm.svelte';
	import { reactionKey, repostedByMe } from '../nostr/reactions.svelte';

	let {
		event,
		compact = false,
		relays = []
	}: { event: NostrEvent; compact?: boolean; relays?: string[] } = $props();

	const meta = $derived(articleMeta(event));
	// 自分がリポストした記事は、リポストのボタンに色を付ける
	const reposted = $derived(!!auth.pubkey && repostedByMe(reactionKey(event)));
	const repostLabel = $derived(reposted ? 'リポスト済み・引用' : 'リポスト・引用');
	$effect(() => putAddressable(event));
	// リポスト・引用などは、ボタンのそばに浮かせたメニュー（PopupMenu）で出す
	const uid = $props.id();
	let menuOpen = $state(false);
	let menuButton = $state<HTMLElement>();

	// 前後のタイムライン：このカードが出ているタイムライン（分からなければホーム）で出す
	const timelineSource = timelineSourceGetter();
	function openAround() {
		putEvent(event);
		openView({ type: 'around', id: event.id, at: event.created_at, source: $state.snapshot(timelineSource()) });
	}

	function open() {
		openView({ type: 'article', address: meta.address, relays });
	}

	async function doRepost() {
		menuOpen = false;
		try {
			await repost(event);
			toast('リポストしました');
		} catch (e) {
			toast(errorText(e), true);
		}
	}

	async function remove() {
		menuOpen = false;
		const ok = await confirmAction({
			title: 'この記事を削除しますか？',
			message: '削除要求（NIP-09）を送信します。リレーやほかのクライアントによっては残ることがあります。',
			okLabel: '削除する',
			danger: true
		});
		if (!ok) return;
		try {
			await deleteEvents([event]);
			toast('記事を削除しました');
		} catch (e) {
			toast(errorText(e), true);
		}
	}

	async function copyLink() {
		menuOpen = false;
		try {
			await navigator.clipboard.writeText(`nostr:${naddrOf(event)}`);
			toast('naddr をコピーしました');
		} catch {
			toast('コピーできませんでした', true);
		}
	}
</script>

<article class="card" class:compact>
	<header>
		<Avatar pubkey={event.pubkey} seenIn={event.id} size={compact ? 20 : 32} link />
		<UserName pubkey={event.pubkey} seenIn={event.id} full={!compact} />
		<time title={fullTime(meta.publishedAt)}>{absoluteTime(meta.publishedAt, clock.now)}</time>
	</header>
	<div
		class="body"
		role="link"
		tabindex="0"
		onclick={(e) => {
			e.stopPropagation();
			open();
		}}
		onkeydown={(e) => {
			if (e.key === 'Enter') open();
		}}
	>
		{#if meta.image && !settings.dataSaver}
			<img class="thumb" src={meta.image} alt="" loading="lazy" referrerpolicy="no-referrer" />
		{/if}
		<div class="text">
			<span class="label"><Icon name="article" size="1.1em" /> 長文記事</span>
			<strong class="title">{meta.title}</strong>
			{#if meta.summary}<p class="summary">{meta.summary}</p>{/if}
			{#if meta.topics.length > 0}
				<p class="topics">{meta.topics.map((t) => `#${t}`).join(' ')}</p>
			{/if}
		</div>
	</div>
	{#if !compact && auth.pubkey}
		<footer>
			<button
				bind:this={menuButton}
				type="button"
				class:reposted
				aria-label={repostLabel}
				title={repostLabel}
				aria-expanded={menuOpen}
				popovertarget="{uid}-menu"><Icon name="repost" /></button
			>
			<PopupMenu id="{uid}-menu" anchor={menuButton} bind:open={menuOpen} label="リポスト・引用">
				<MenuItem icon="repost" onclick={doRepost}>リポスト</MenuItem>
				<MenuItem icon="quote" onclick={() => openQuote(event)}>引用</MenuItem>
				<MenuItem icon="around" onclick={openAround}>前後のタイムラインを表示</MenuItem>
				<MenuItem icon="copy" onclick={copyLink}>naddr をコピー</MenuItem>
				<MenuItem icon="code" onclick={() => showEventInfo(event)}>JSON・リレー</MenuItem>
				<BookmarkMenuItems {event} />
				{#if event.pubkey === auth.pubkey}
					<MenuItem icon="trash" danger onclick={remove}>削除</MenuItem>
				{/if}
			</PopupMenu>
			<ZapButton {event} />
			<ReactionSummary {event} />
		</footer>
	{/if}
</article>

<style>
	.card {
		padding: 0.75rem 1rem;
		border-bottom: 1px solid var(--border);
	}
	.card.compact {
		margin: 0.4rem 0;
		padding: 0.5rem 0.65rem;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface-2);
		font-size: 0.92em;
		/* 引用は投稿の本文（pre-wrap）の中に置くので、タグの間の改行を空白として出さない */
		white-space: normal;
	}
	header {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		min-width: 0;
		margin-bottom: 0.4rem;
	}
	time {
		margin-left: auto;
		flex: none;
		color: var(--muted);
		font-size: 0.8rem;
	}
	.body {
		display: flex;
		gap: 0.7rem;
		cursor: pointer;
		border: 1px solid var(--border);
		border-radius: 12px;
		overflow: hidden;
		background: var(--surface);
	}
	.compact .body {
		border: none;
		background: none;
	}
	.thumb {
		width: 96px;
		min-height: 96px;
		object-fit: cover;
		flex: none;
		background: var(--surface-2);
	}
	.compact .thumb {
		width: 64px;
		min-height: 64px;
		border-radius: 8px;
	}
	.text {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		min-width: 0;
		padding: 0.6rem 0.7rem 0.6rem 0;
	}
	.body > .text:first-child {
		padding-left: 0.7rem;
	}
	.compact .text {
		padding: 0;
	}
	.label {
		font-size: 0.75rem;
		color: var(--accent);
		font-weight: 600;
	}
	.title {
		font-size: 1.02rem;
		line-height: 1.4;
		overflow-wrap: anywhere;
	}
	.summary,
	.topics {
		margin: 0;
		color: var(--muted);
		font-size: 0.85rem;
		overflow: hidden;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		line-clamp: 3;
		-webkit-line-clamp: 3;
	}
	.topics {
		color: var(--link);
		line-clamp: 1;
		-webkit-line-clamp: 1;
	}
	footer {
		display: flex;
		align-items: center;
		gap: 0.25rem;
		margin-top: 0.35rem;
		flex-wrap: wrap;
	}
	footer > button {
		display: inline-flex;
		align-items: center;
		font: inherit;
		background: none;
		border: 1px solid transparent;
		border-radius: 999px;
		padding: 0.15rem 0.55rem;
		min-height: 32px;
		cursor: pointer;
		color: var(--muted);
	}
	footer > button:hover {
		background: var(--surface-2);
	}
	/* 自分がリポストした記事 */
	footer > button.reposted {
		color: var(--accent);
		border-color: var(--accent);
	}
	/* メニューを開いているボタン（どのメニューが開いているか分かるように） */
	footer > button[aria-expanded='true'] {
		background: var(--surface-2);
		border-color: var(--border-strong);
		color: var(--text);
	}
</style>
