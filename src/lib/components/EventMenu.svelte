<script lang="ts">
	// 投稿以外のもの（リポスト・通知の行・チャンネル・記事など）の「その他」（⋯）：
	// ID（nevent／記事などは naddr）のコピーと、JSON・受け取ったリレーの表示。ほかの項目は children で足す
	import type { Snippet } from 'svelte';
	import { naddrOf } from '../nostr/article';
	import { neventOf } from '../nostr/nip19';
	import { isAddressable } from '../nostr/tags';
	import type { NostrEvent } from '../nostr/types';
	import { showEventInfo } from '../stores/eventInfo.svelte';
	import { copyOkraLink } from '../stores/okraLink';
	import { toast } from '../stores/ui.svelte';
	import Icon from './Icon.svelte';
	import MenuItem from './MenuItem.svelte';
	import MenuSection from './MenuSection.svelte';
	import PopupMenu from './PopupMenu.svelte';
	import { t } from '../i18n';

	let {
		event,
		title = '',
		size = 18,
		top,
		okraLink = false,
		children
	}: {
		event: NostrEvent;
		/** JSON のダイアログの見出し（無ければ kind から決める） */
		title?: string;
		/** ⋯ の大きさ */
		size?: number;
		/** ID のコピーより上に出す項目（チャンネルの「チャンネルを編集」など）。あると下と線で区切る */
		top?: Snippet;
		/** 「okra のリンクをコピー」も出す（チャンネルなど、okra で開ける画面があるもの） */
		okraLink?: boolean;
		children?: Snippet;
	} = $props();

	const uid = $props.id();
	let open = $state(false);
	let button = $state<HTMLElement>();
	const idType = $derived(isAddressable(event) ? 'naddr' : 'nevent');

	async function copyId() {
		try {
			await navigator.clipboard.writeText(`nostr:${idType === 'naddr' ? naddrOf(event) : neventOf(event)}`);
			toast(t.common.toastIdCopied(idType));
		} catch {
			toast(t.common.toastCopyFailed, true);
		}
	}
</script>

{#snippet base()}
	<MenuItem icon="copy" onclick={copyId}>{t.common.copyId(idType)}</MenuItem>
	{#if okraLink}
		<MenuItem icon="link" onclick={() => copyOkraLink(idType === 'naddr' ? naddrOf(event) : neventOf(event))}
			>{t.common.copyOkraLink}</MenuItem
		>
	{/if}
	<MenuItem icon="code" onclick={() => showEventInfo(event, title)}>{t.common.eventInfo}</MenuItem>
	{@render children?.()}
{/snippet}

<button
	bind:this={button}
	type="button"
	class="more"
	aria-label={t.common.more}
	title={t.common.more}
	aria-expanded={open}
	popovertarget="{uid}-more"
	onclick={(e) => e.stopPropagation()}><Icon name="more" {size} /></button
>
<PopupMenu id="{uid}-more" anchor={button} bind:open label={t.common.more}>
	{#if top}
		{@render top()}
		<MenuSection>{@render base()}</MenuSection>
	{:else}
		{@render base()}
	{/if}
</PopupMenu>

<style>
	.more {
		display: inline-grid;
		place-items: center;
		flex: none;
		font: inherit;
		min-width: 32px;
		min-height: 32px;
		padding: 0;
		border-radius: 999px;
		border: 1px solid transparent;
		background: none;
		color: var(--muted);
		cursor: pointer;
	}
	.more:hover {
		background: var(--surface-2);
	}
	.more[aria-expanded='true'] {
		background: var(--surface-2);
		border-color: var(--border-strong);
		color: var(--text);
	}
</style>
