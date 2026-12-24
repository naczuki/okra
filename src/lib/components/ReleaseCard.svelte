<script lang="ts">
	// アプリのリリース（kind:30063）の引用カード。タップでリリースノートを開く
	import { addressCache, requestAddress } from '../nostr/cache.svelte';
	import { seenRelays } from '../nostr/client';
	import { plainExcerpt } from '../nostr/markdown';
	import { parseAddress } from '../nostr/article';
	import { isEncryptedContent, releaseInfo, releaseTitle } from '../nostr/release';
	import { addressOf } from '../nostr/tags';
	import type { NostrEvent } from '../nostr/types';
	import { openView } from '../stores/nav.svelte';
	import { absoluteTime, clock, fullTime } from '../stores/ui.svelte';
	import Avatar from './Avatar.svelte';
	import Icon from './Icon.svelte';
	import UserName from './UserName.svelte';
	import { t } from '../i18n';

	let { event, relays = [] }: { event: NostrEvent; relays?: string[] } = $props();

	const info = $derived(releaseInfo(event));
	const appParsed = $derived(info.appAddress ? parseAddress(info.appAddress) : undefined);
	$effect(() => {
		if (!appParsed) return;
		const hints = [...new Set([...relays, ...seenRelays(event.id)])];
		requestAddress(appParsed.kind, appParsed.pubkey, appParsed.identifier, hints);
	});
	const app = $derived(info.appAddress ? addressCache.get(info.appAddress) : undefined);
	const title = $derived(releaseTitle(event, app));
	// 本文が暗号文なら抜粋は出さない
	const excerpt = $derived(isEncryptedContent(event.content) ? '' : plainExcerpt(event.content));

	function open() {
		openView({ type: 'release', address: addressOf(event), relays });
	}
</script>

<article class="card">
	<header>
		<Avatar pubkey={event.pubkey} seenIn={event.id} size={20} link />
		<UserName pubkey={event.pubkey} seenIn={event.id} />
		<time title={fullTime(event.created_at)}>{absoluteTime(event.created_at, clock.now)}</time>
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
		<span class="label"><Icon name="article" size="1.1em" /> {t.note.release}</span>
		<strong class="title">{title}</strong>
		{#if excerpt}<p class="summary">{excerpt}</p>{/if}
	</div>
</article>

<style>
	.card {
		margin: 0.4rem 0;
		padding: 0.5rem 0.65rem;
		border: 1px solid var(--border);
		border-radius: var(--media-radius);
		background: var(--surface-2);
		font-size: 0.92em;
		/* 投稿の本文（pre-wrap）の中に置くので、タグの間の改行を空白として出さない */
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
		flex-direction: column;
		gap: 0.2rem;
		min-width: 0;
		cursor: pointer;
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
	.summary {
		margin: 0;
		color: var(--muted);
		font-size: 0.85rem;
		overflow: hidden;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		line-clamp: 3;
		-webkit-line-clamp: 3;
	}
</style>
