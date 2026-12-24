<script lang="ts">
	import { displayName, requestProfile } from '../nostr/cache.svelte';
	import { markdownToBlocks } from '../nostr/markdown';
	import { decodePointer } from '../nostr/nip19';
	import { sanitizeHtml } from '../nostr/sanitize';
	import { openView, viewOfAddress } from '../stores/nav.svelte';
	import { settings } from '../stores/settings.svelte';
	import NostrEmbed from './NostrEmbed.svelte';
	import { iconDataUrl } from './Icon.svelte';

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
			openView({ type: 'profile', pubkey: pointer.pubkey, relays: pointer.relays });
		} else if (pointer.type === 'event') {
			e.preventDefault();
			openView({ type: 'thread', id: pointer.id, relays: pointer.relays });
		} else if (pointer.type === 'address') {
			// 長文記事・アプリのリリースはアプリ内で開く。ほかの種類はリンク先（njump）のまま
			const view = viewOfAddress(`${pointer.kind}:${pointer.pubkey}:${pointer.identifier}`, pointer.relays);
			if (!view) return;
			e.preventDefault();
			openView(view);
		}
	}
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div
	class="markdown"
	bind:this={root}
	{onclick}
	style:--md-icon-note={iconDataUrl('note')}
	style:--md-icon-article={iconDataUrl('article')}
	style:--md-icon-link={iconDataUrl('link')}
	style:--md-icon-image={iconDataUrl('image')}
>
	{#each blocks as b, i (i)}
		{#if b.type === 'html'}
			<div class="md-block">{@html b.html}</div>
		{:else}
			<NostrEmbed ref={b.ref} />
		{/if}
	{/each}
</div>

<style>
	/* 見た目はまとめたーの長文記事（.md-body）に合わせる */
	.markdown {
		font-size: 1rem;
		line-height: 1.85;
		overflow-wrap: anywhere;
		word-break: break-word;
	}
	.markdown :global(h1),
	.markdown :global(h2),
	.markdown :global(h3),
	.markdown :global(h4) {
		font-weight: 800;
		line-height: 1.4;
		margin: 1.4em 0 0.5em;
	}
	.markdown :global(h1) {
		font-size: 1.375rem;
	}
	.markdown :global(h2) {
		font-size: 1.1875rem;
		border-left: 4px solid var(--accent);
		padding-left: 12px;
	}
	.markdown :global(h3) {
		font-size: 1.0625rem;
	}
	.markdown :global(p) {
		margin: 0.8em 0;
	}
	.markdown :global(strong) {
		font-weight: 700;
	}
	.markdown :global(em) {
		font-style: italic;
	}
	.markdown :global(a) {
		color: var(--link);
		text-decoration: underline;
		word-break: break-all;
	}
	/* 「NIP-01」「kind:1」の札（app.css の .spec-link）。下線はマウスを乗せたときだけ */
	.markdown :global(a.spec-link) {
		text-decoration: none;
		word-break: normal;
	}
	.markdown :global(a.spec-link:hover) {
		text-decoration: underline;
	}
	.markdown :global(img) {
		display: block;
		max-width: 100%;
		height: auto;
		margin: 8px 0;
		border-radius: var(--media-radius);
	}
	.markdown :global(blockquote) {
		margin: 12px 0;
		padding: 10px 16px;
		background: var(--accent-soft);
		border-left: 3px solid var(--accent);
		border-radius: 4px;
	}
	.markdown :global(blockquote > :first-child) {
		margin-top: 0;
	}
	.markdown :global(blockquote > :last-child) {
		margin-bottom: 0;
	}
	.markdown :global(pre) {
		overflow-x: auto;
		padding: 14px 16px;
		border: 1px solid var(--border);
		border-radius: var(--r-s);
		background: var(--bg);
		font-size: 0.8125rem;
		line-height: 1.5;
	}
	.markdown :global(code) {
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 0.9em;
	}
	.markdown :global(:not(pre) > code) {
		padding: 1px 5px;
		border: 1px solid var(--border);
		border-radius: 4px;
		background: var(--bg);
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
		margin: 24px 0;
	}
	.markdown :global(ul),
	.markdown :global(ol) {
		padding-left: 1.5em;
		margin: 0.6em 0;
	}
	.markdown :global(li) {
		margin: 0.25em 0;
	}
	/* 本文中の参照・画像の読み込みボタンのアイコン（絵文字ではなく SVG を mask で） */
	.markdown :global(.md-ref)::before,
	.markdown :global(.md-image-placeholder)::before {
		content: '';
		display: inline-block;
		width: 1.05em;
		height: 1.05em;
		margin-right: 0.25em;
		vertical-align: -0.18em;
		background-color: currentColor;
		mask: var(--md-icon) no-repeat center / contain;
	}
	.markdown :global(.md-ref-note) {
		--md-icon: var(--md-icon-note);
	}
	.markdown :global(.md-ref-article) {
		--md-icon: var(--md-icon-article);
	}
	.markdown :global(.md-ref-link) {
		--md-icon: var(--md-icon-link);
	}
	.markdown :global(.md-image-placeholder) {
		--md-icon: var(--md-icon-image);
		display: block;
		margin: 0.8em 0;
		padding: 0.5rem 0.75rem;
		border: 1px dashed var(--border-strong);
		border-radius: var(--media-radius);
		background: var(--surface-2);
		color: var(--text);
		font: inherit;
		cursor: pointer;
	}
</style>
