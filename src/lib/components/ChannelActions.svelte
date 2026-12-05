<script lang="ts">
	import Icon from './Icon.svelte';
	import EventMenu from './EventMenu.svelte';
	import MenuItem from './MenuItem.svelte';
	import { openView } from '../stores/nav.svelte';
	import { t } from '../i18n';
	import { channels } from '../nostr/channels.svelte';
	import { session, updatePinnedChannels, updatePublicChats } from '../nostr/session.svelte';
	import { confirmAction } from '../stores/confirm.svelte';
	import { errorText, toast } from '../stores/ui.svelte';

	// チャンネルの「一覧に追加／外す」（NIP-51 kind:10005）と「ピン留め」（NIP-78 kind:30078）
	let {
		id,
		relays = [],
		menuOnly = false
	}: {
		id: string;
		relays?: string[];
		/** 「その他」（⋯）だけ出す（ピン留めのタブ・ログインしていないとき。2026-12-05 にユーザーと決めた） */
		menuOnly?: boolean;
	} = $props();

	// チャンネルを作ったイベント（kind:40）。ID（nevent）と JSON を「その他」から
	const createEvent = $derived(channels.get(id)?.createEvent);
	const pinned = $derived(session.pinnedChannels.some((p) => p.id === id));
	const isCreator = $derived(!!createEvent && !!session.pubkey && createEvent.pubkey === session.pubkey);
	const joined = $derived(session.publicChats.includes(id));
	let busy = $state(false);

	const wssRelays = () =>
		[...new Set([...(channels.get(id)?.relays ?? []), ...relays])].filter((r) => r.startsWith('wss://'));

	async function run(fn: () => Promise<void>, done: string) {
		busy = true;
		try {
			await fn();
			toast(done);
		} catch (e) {
			toast(errorText(e), true);
		} finally {
			busy = false;
		}
	}

	function togglePin() {
		const unpin = pinned;
		return run(
			() =>
				updatePinnedChannels((cur) =>
					unpin
						? cur.filter((c) => c.id !== id)
						: cur.some((c) => c.id === id)
							? cur
							: [...cur, { id, relays: wssRelays() }]
				),
			unpin ? t.nav.toastUnpinned : t.nav.toastPinned
		);
	}

	async function toggleJoin() {
		if (joined) {
			const ok = await confirmAction({
				title: t.nav.confirmLeaveTitle,
				message: t.nav.confirmLeaveMessage,
				okLabel: t.nav.confirmLeaveOk
			});
			if (!ok) return;
			return run(() => updatePublicChats({ remove: id }), t.nav.toastLeft);
		}
		return run(() => updatePublicChats({ add: { id, relay: wssRelays()[0] } }), t.nav.toastJoined);
	}
</script>

<!-- 作ったユーザーにだけ「チャンネルを編集」（kind:41）。入口は「その他」の中（2026-12-02 にユーザーと決めた） -->
{#snippet editItem()}
	<MenuItem icon="pencil" onclick={() => openView({ type: 'channel-edit', id, relays })}>{t.channel.edit}</MenuItem>
{/snippet}

{#snippet more()}
	{#if createEvent}
		<EventMenu event={createEvent} title={t.nav.channelEvent} top={isCreator ? editItem : undefined} okraLink />
	{/if}
{/snippet}

{#if menuOnly}
	{@render more()}
{:else}
	<div class="actions">
		<button
			type="button"
			aria-pressed={joined}
			disabled={busy || !session.pubkey}
			title={joined ? t.nav.channelLeaveTip : t.nav.channelJoinTip}
			onclick={toggleJoin}
			>{#if !joined}<Icon name="plus" size="1.05em" />{/if}{joined ? t.nav.channelLeave : t.nav.channelJoin}</button
		>
		<button
			type="button"
			aria-pressed={pinned}
			disabled={busy || !session.pubkey}
			title={pinned ? t.nav.channelUnpinTip : t.nav.channelPinTip}
			onclick={togglePin}><Icon name="pin" size="1.05em" />{pinned ? t.nav.channelPinned : t.nav.channelPin}</button
		>
		{@render more()}
	</div>
{/if}

<style>
	.actions {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.35rem;
	}
	.actions > button {
		font: inherit;
		font-size: 0.8rem;
		padding: 0.2rem 0.65rem;
		min-height: 32px;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		white-space: nowrap;
	}
	.actions > button[aria-pressed='true'] {
		background: var(--accent-soft);
		border-color: var(--accent);
	}
	.actions > button:disabled {
		opacity: 0.5;
		cursor: default;
	}
</style>
