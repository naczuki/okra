<script lang="ts">
	// 投稿に貼られたライブ配信（NIP-53 kind:30311）の引用カード。題名・配信している人・状態（配信中／終了／予定）。
	// 配信を見る画面はアプリに無いので、カード全体が njump へのリンク（新しいタブ）
	import * as nip19 from 'nostr-tools/nip19';
	import type { NostrEvent } from '../nostr/types';
	import { displayName } from '../nostr/cache.svelte';
	import { dTag, eventTitle, isSafeUrl } from '../nostr/tags';
	import { settings } from '../stores/settings.svelte';
	import Avatar from './Avatar.svelte';
	import Icon from './Icon.svelte';
	import { t } from '../i18n';

	let { event, relays = [] }: { event: NostrEvent; relays?: string[] } = $props();

	const title = $derived(eventTitle(event));
	const status = $derived(event.tags.find((x) => x[0] === 'status')?.[1]);
	const statusText = $derived(
		status === 'live' ? t.embed.liveNow : status === 'ended' ? t.embed.liveEnded : status === 'planned' ? t.embed.livePlanned : ''
	);
	/** 配信している人：役割が Host の p タグ。無ければイベントを出した人 */
	const host = $derived(
		event.tags.find((x) => x[0] === 'p' && /^[0-9a-f]{64}$/.test(x[1] ?? '') && x[3]?.toLowerCase() === 'host')?.[1] ??
			event.pubkey
	);
	const image = $derived.by(() => {
		const url = event.tags.find((x) => x[0] === 'image')?.[1];
		return isSafeUrl(url) && !settings.dataSaver ? url : undefined;
	});
	const href = $derived(
		`https://njump.me/${nip19.naddrEncode({ kind: event.kind, pubkey: event.pubkey, identifier: dTag(event), relays: relays.slice(0, 2) })}`
	);
</script>

<a
	class="embed"
	{href}
	target="_blank"
	rel="noopener noreferrer"
	aria-label={t.embed.liveOpenLabel(title, statusText)}
	onclick={(e) => e.stopPropagation()}
>
	{#if image}
		<img class="thumb" src={image} alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" />
	{/if}
	<span class="main">
		<span class="kind"
			><Icon name="video" size="1.1em" /> {t.embed.kindLive}{#if statusText}<span
					class="status"
					class:live={status === 'live'}>{statusText}</span
				>{/if}</span
		>
		<span class="title">{title}</span>
		<span class="host"
			><Avatar pubkey={host} size={18} /> {displayName(host)}・{t.embed.liveOpenNjump}
			<Icon name="external" size="1em" /></span
		>
	</span>
</a>

<style>
	.embed {
		display: flex;
		gap: 0.65rem;
		align-items: flex-start;
		margin: 0.4rem 0;
		padding: 0.5rem 0.65rem;
		border: 1px solid var(--border);
		border-radius: var(--media-radius);
		background: var(--surface-2);
		color: var(--text);
		text-decoration: none;
		white-space: normal;
		font-size: 0.92em;
	}
	.embed:hover {
		border-color: var(--border-strong);
	}
	.embed:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.thumb {
		flex: none;
		width: 5em;
		aspect-ratio: 16 / 9;
		max-width: 30%;
		border-radius: var(--media-radius);
		object-fit: cover;
		background: var(--surface);
	}
	.main {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.kind {
		display: block;
		font-size: 0.78em;
		color: var(--muted);
	}
	/* 状態は字で出す（色だけに頼らない）。配信中は赤い点も付ける */
	.status {
		display: inline-flex;
		align-items: center;
		gap: 0.3em;
		margin-left: 0.4em;
		padding: 0 0.5em;
		border: 1px solid var(--border-strong);
		border-radius: 999px;
		font-weight: 700;
	}
	.status.live {
		border-color: var(--danger);
		color: var(--danger);
	}
	.status.live::before {
		content: '';
		width: 0.55em;
		height: 0.55em;
		border-radius: 50%;
		background: currentColor;
	}
	.title {
		font-weight: 700;
		font-size: 1.05em;
		line-height: 1.35;
		overflow-wrap: anywhere;
	}
	.host {
		display: flex;
		align-items: center;
		gap: 0.3em;
		color: var(--muted);
		font-size: 0.85em;
		min-width: 0;
	}
</style>
