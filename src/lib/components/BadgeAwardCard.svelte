<script lang="ts">
	// 自分に贈られたバッジ（NIP-58 kind:8）の通知の中身：バッジの絵・名前・説明と「受け取る」。
	// 受け取る＝自分のプロフィールバッジ（kind:10008）の最後に足す。受け取ったものは「受取り済み」
	import {
		awardInfo,
		ensureMyBadges,
		isBadgeShownByMe,
		mergeAwards,
		myBadges,
		refOfAward,
		requestAwardDefinition,
		setBadgeShown
	} from '../nostr/badges.svelte';
	import type { NostrEvent } from '../nostr/types';
	import { errorText, toast } from '../stores/ui.svelte';
	import BadgeImage from './BadgeImage.svelte';
	import Icon from './Icon.svelte';
	import { t } from '../i18n';

	let { award, me }: { award: NostrEvent; me: string } = $props();

	$effect(() => {
		requestAwardDefinition(award);
		void ensureMyBadges(me).then(() => mergeAwards([award]));
	});
	const info = $derived(awardInfo(award));
	const received = $derived(isBadgeShownByMe(award.id));

	async function receive() {
		const ref = refOfAward(award);
		if (!ref) return;
		try {
			await setBadgeShown(ref, true);
			toast(t.note.toastBadgeShown);
		} catch (err) {
			toast(errorText(err), true);
		}
	}
</script>

{#if info !== null}
	<div class="card">
		<BadgeImage src={info?.thumb} />
		<div class="text">
			<b>{info ? info.name : t.common.loading}</b>
			{#if info?.description}<small>{info.description}</small>{/if}
		</div>
	</div>
	<div class="actions">
		{#if received}
			<span class="done"><Icon name="check" size="1em" />{t.note.badgeReceived}</span>
		{:else}
			<button
				type="button"
				class="receive"
				disabled={!myBadges.loaded || myBadges.busy || !info}
				onclick={receive}>{t.note.badgeReceive}</button
			>
		{/if}
	</div>
{/if}

<style>
	.card {
		display: flex;
		gap: 0.6rem;
		align-items: center;
		margin-top: 0.4rem;
		padding: 0.45rem 0.6rem;
		border: 1px solid var(--border);
		border-radius: var(--media-radius);
		background: var(--surface);
	}
	.text {
		flex: 1;
		min-width: 0;
		display: grid;
		gap: 0.1rem;
	}
	.text b {
		overflow-wrap: anywhere;
	}
	.text small {
		color: var(--muted);
		font-size: 0.78rem;
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}
	.actions {
		margin-top: 0.4rem;
		display: flex;
		align-items: center;
	}
	.receive {
		font: inherit;
		font-size: 0.82rem;
		padding: 0.2rem 0.9rem;
		min-height: 32px;
		border-radius: 999px;
		border: 1px solid var(--accent);
		background: var(--accent);
		color: var(--on-accent);
		cursor: pointer;
	}
	.receive:disabled {
		opacity: 0.5;
		cursor: default;
	}
	.done {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		font-size: 0.8rem;
		color: var(--muted);
	}
</style>
