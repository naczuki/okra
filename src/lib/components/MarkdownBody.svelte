<script lang="ts">
	import { displayName, requestProfile } from '../nostr/cache.svelte';
	import { markdownToBlocks } from '../nostr/markdown';
	import { decodePointer } from '../nostr/nip19';
	import { sanitizeHtml } from '../nostr/sanitize';
	import { openView } from '../stores/nav.svelte';
	import { settings } from '../stores/settings.svelte';
	import NostrEmbed from './NostrEmbed.svelte';

	let { content }: { content: string } = $props();

	const blocks = $derived(
		markdownToBlocks(content, { dataSaver: settings.dataSaver }).map((b) =>
			b.type === 'html' ? { ...b, html: sanitizeHtml(b.html) } : b
		)
	);

	let root = $state<HTMLElement>();

	// nostr:npub のメンションを表示名にする
	$effect(() => {
		void blocks;
		if (!root) return;
		for (const a of root.querySelectorAll<HTMLAnchorElement>('a[data-pubkey]')) {
			const pk = a.dataset.pubkey;
			if (!pk || !/^[0-9a-f]{64}$/.test(pk)) continue;
			requestProfile(pk);
			a.textContent = `@${displayName(pk)}`;
		}
	});

	function onclick(e: MouseEvent) {
		const target = e.target as HTMLElement;
		// 通信量を抑えるモードの画像：タップで読み込む
		const placeholder = target.closest<HTMLButtonElement>('.md-image-placeholder');
		if (placeholder) {
			const src = placeholder.dataset.src ?? '';
			if (/^https?:/i.test(src)) {
				const img = document.createElement('img');
				img.src = src;
				img.alt = placeholder.dataset.alt ?? '';
				img.referrerPolicy = 'no-referrer';
				placeholder.replaceWith(img);
			}
			return;
		}
		// nostr: のリンクはアプリ内で開く
		const link = target.closest<HTMLAnchorElement>('a[data-nostr]');
		if (!link) return;
		const pointer = decodePointer(link.dataset.nostr ?? '');
		if (!pointer) return;
		if (pointer.type === 'profile') {
			e.preventDefault();
			openView({ type: 'profile', pubkey: pointer.pubkey });
		} else if (pointer.type === 'event') {
			e.preventDefault();
			openView({ type: 'thread', id: pointer.id, relays: pointer.relays });
		} else if (pointer.type === 'address' && pointer.kind === 30023) {
			e.preventDefault();
			openView({
				type: 'article',
				address: `${pointer.kind}:${pointer.pubkey}:${pointer.identifier}`,
				relays: pointer.relays
			});
		}
	}
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="markdown" bind:this={root} {onclick}>
	{#each blocks as b, i (i)}
		{#if b.type === 'html'}
			<div class="md-block">{@html b.html}</div>
		{:else}
			<NostrEmbed ref={b.ref} />
		{/if}
	{/each}
</div>

<style>
	.markdown {
		line-height: 1.8;
		overflow-wrap: anywhere;
		font-size: 1rem;
	}
	.markdown :global(h1),
	.markdown :global(h2),
	.markdown :global(h3),
	.markdown :global(h4) {
		line-height: 1.4;
		margin: 1.4em 0 0.5em;
	}
	.markdown :global(h1) {
		font-size: 1.4rem;
	}
	.markdown :global(h2) {
		font-size: 1.25rem;
		padding-bottom: 0.2em;
		border-bottom: 1px solid var(--border);
	}
	.markdown :global(h3) {
		font-size: 1.1rem;
	}
	.markdown :global(p) {
		margin: 0.8em 0;
	}
	.markdown :global(a) {
		color: var(--link);
	}
	.markdown :global(img) {
		display: block;
		max-width: 100%;
		height: auto;
		margin: 0.8em auto;
		border-radius: 8px;
	}
	.markdown :global(blockquote) {
		margin: 1em 0;
		padding: 0.2em 1em;
		border-left: 4px solid var(--border-strong);
		color: var(--muted);
	}
	.markdown :global(pre) {
		overflow-x: auto;
		padding: 0.8em 1em;
		border-radius: 8px;
		background: var(--surface-2);
		font-size: 0.85rem;
		line-height: 1.5;
	}
	.markdown :global(code) {
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 0.9em;
	}
	.markdown :global(:not(pre) > code) {
		padding: 0.1em 0.35em;
		border-radius: 4px;
		background: var(--surface-2);
	}
	.markdown :global(table) {
		display: block;
		overflow-x: auto;
		border-collapse: collapse;
		margin: 1em 0;
	}
	.markdown :global(th),
	.markdown :global(td) {
		border: 1px solid var(--border);
		padding: 0.35em 0.6em;
	}
	.markdown :global(hr) {
		border: none;
		border-top: 1px solid var(--border);
		margin: 1.5em 0;
	}
	.markdown :global(ul),
	.markdown :global(ol) {
		padding-left: 1.5em;
	}
	.markdown :global(.md-image-placeholder) {
		display: block;
		margin: 0.8em 0;
		padding: 0.5rem 0.75rem;
		border: 1px dashed var(--border-strong);
		border-radius: 10px;
		background: var(--surface-2);
		color: var(--text);
		font: inherit;
		cursor: pointer;
	}
</style>
