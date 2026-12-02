<script lang="ts">
	import { bridgeOrigin } from '../nostr/bridge';
	import type { NostrEvent } from '../nostr/types';
	import Icon from './Icon.svelte';
	import { t } from '../i18n';

	// ブリッジ経由の投稿（NIP-48 の proxy タグ）に、元の SNS とサーバーの印を出す。押すと元の投稿を新しいタブで開く
	let { event }: { event: NostrEvent } = $props();

	const origin = $derived(bridgeOrigin(event));
	const name = $derived(origin ? (origin.host ? `${origin.label}（${origin.host}）` : origin.label) : '');
</script>

{#snippet inner()}
	{#if origin}
		<span class="dot" aria-hidden="true"></span><span class="label">{origin.label}</span
		>{#if origin.host}<span class="sep" aria-hidden="true">·</span><span class="host">{origin.host}</span>{/if}
	{/if}
{/snippet}

{#if origin}
	{#if origin.url}
		<a
			class="bridge {origin.platform}"
			href={origin.url}
			target="_blank"
			rel="noopener noreferrer"
			title={t.note.bridgeOpen(name)}
			aria-label={t.note.bridgeOpenLabel(name)}
			onclick={(e) => e.stopPropagation()}
			onkeydown={(e) => e.stopPropagation()}
			>{@render inner()}<Icon name="external" size="0.9em" /></a
		>
	{:else}
		<span class="bridge {origin.platform}" title={t.note.bridgeFrom(name)}>{@render inner()}</span>
	{/if}
{/if}

<style>
	.bridge {
		/* 名前の行のすぐ下に、チャンネルの印と同じ大きさで出す。長いサーバー名だけ見た目で「…」にする */
		display: inline-flex;
		align-items: center;
		gap: 0.3em;
		max-width: 100%;
		min-width: 0;
		margin: 0.1rem 0 0.25rem;
		padding: 0.05rem 0.55rem;
		border: 1px solid var(--border);
		border-radius: 999px;
		background: var(--surface-2);
		color: var(--muted);
		font-size: 0.75rem;
		line-height: 1.5;
		text-decoration: none;
		white-space: nowrap;
		box-sizing: border-box;
		vertical-align: middle;
		--dot: var(--muted);
	}
	a.bridge:hover {
		color: var(--text);
		border-color: var(--border-strong);
	}
	a.bridge:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.label {
		flex: none;
		color: var(--text);
		font-weight: 500;
	}
	.sep {
		flex: none;
	}
	.host {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.bridge :global(svg) {
		flex: none;
	}
	/* SNS ごとの色の点（見分けやすいように。色は各 SNS のロゴの色に寄せた） */
	.dot {
		flex: none;
		width: 0.55em;
		height: 0.55em;
		border-radius: 50%;
		background: var(--dot);
	}
	.mastodon {
		--dot: #6364ff;
	}
	.misskey {
		--dot: #86b300;
	}
	.bluesky {
		--dot: #1185fe;
	}
	.pleroma {
		--dot: #fba457;
	}
</style>
