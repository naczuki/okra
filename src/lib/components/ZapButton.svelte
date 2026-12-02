<script lang="ts">
	// ⚡ zap のボタン。相手がライトニングアドレス（lud16・lud06）か zap タグを持っているときだけ出す
	import { profiles, requestProfile } from '../nostr/cache.svelte';
	import type { NostrEvent } from '../nostr/types';
	import { payUrlOf, zapSplits } from '../nostr/zap';
	import { auth } from '../stores/auth.svelte';
	import { openZapForEvent, openZapForUser } from '../stores/zap.svelte';
	import Icon from './Icon.svelte';
	import { t } from '../i18n';

	let {
		event,
		pubkey,
		variant = 'icon'
	}: {
		/** ザップする投稿（人へのザップなら pubkey を渡す） */
		event?: NostrEvent;
		pubkey?: string;
		/** icon＝ポストの下のボタン列、pill＝枠つき（どちらもアイコンだけ。稲妻で zap と分かるため） */
		variant?: 'icon' | 'pill';
	} = $props();

	const owner = $derived(event?.pubkey ?? pubkey ?? '');
	const hasSplits = $derived(!!event && zapSplits(event).length > 0);
	$effect(() => {
		if (owner) requestProfile(owner);
	});
	const canZap = $derived(
		!!auth.pubkey && !!owner && owner !== auth.pubkey && (hasSplits || !!payUrlOf(profiles.get(owner)))
	);

	function open(e: MouseEvent) {
		e.stopPropagation();
		if (event) openZapForEvent(event);
		else if (pubkey) openZapForUser(pubkey);
	}
</script>

{#if canZap}
	<button
		type="button"
		class={variant}
		aria-label={event ? t.zap.buttonNoteLabel : t.zap.buttonAccountLabel}
		title={event ? t.zap.buttonNoteLabel : t.zap.buttonAccountLabel}
		onclick={open}><Icon name="zap" size={variant === 'pill' ? '1.15em' : 18} /></button
	>
{/if}

<style>
	button {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		font: inherit;
		cursor: pointer;
		border-radius: 999px;
	}
	.icon {
		background: none;
		border: 1px solid transparent;
		padding: 0.15rem 0.55rem;
		min-height: 32px;
		color: var(--muted);
	}
	.icon:hover {
		background: var(--surface-2);
		color: var(--warn);
	}
	.pill {
		font-size: 0.85rem;
		padding: 0.3rem 0.75rem;
		min-height: 34px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
	}
	.pill:hover {
		background: var(--surface-2);
	}
</style>
