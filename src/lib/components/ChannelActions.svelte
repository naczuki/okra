<script lang="ts">
	import Icon from './Icon.svelte';
	import EventMenu from './EventMenu.svelte';
	import { channels } from '../nostr/channels.svelte';
	import { session, updatePinnedChannels, updatePublicChats } from '../nostr/session.svelte';
	import { confirmAction } from '../stores/confirm.svelte';
	import { errorText, toast } from '../stores/ui.svelte';

	// チャンネルの「一覧に追加／外す」（NIP-51 kind:10005）と「ピン留め」（NIP-78 kind:30078）
	let { id, relays = [] }: { id: string; relays?: string[] } = $props();

	// チャンネルを作ったイベント（kind:40）。ID（nevent）と JSON を「その他」から
	const createEvent = $derived(channels.get(id)?.createEvent);
	const pinned = $derived(session.pinnedChannels.some((p) => p.id === id));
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
			unpin ? 'ピン留めを外しました' : 'ピン留めしました（タブに出ます）'
		);
	}

	async function toggleJoin() {
		if (joined) {
			const ok = await confirmAction({
				title: 'チャンネル一覧から外しますか？',
				message: '公開チャットリスト（kind:10005）から外します。ピン留めはそのままです。',
				okLabel: '外す'
			});
			if (!ok) return;
			return run(() => updatePublicChats({ remove: id }), '一覧から外しました');
		}
		return run(() => updatePublicChats({ add: { id, relay: wssRelays()[0] } }), '一覧に追加しました');
	}
</script>

<div class="actions">
	<button
		type="button"
		aria-pressed={joined}
		disabled={busy || !session.pubkey}
		title={joined ? '公開チャットリスト（kind:10005）から外す' : '公開チャットリスト（kind:10005）に追加'}
		onclick={toggleJoin}
		>{#if !joined}<Icon name="plus" size="1.05em" />{/if}{joined ? '一覧から外す' : '一覧に追加'}</button
	>
	<button
		type="button"
		aria-pressed={pinned}
		disabled={busy || !session.pubkey}
		title={pinned ? 'ピン留めを外す' : 'ピン留めしてタブに出す'}
		onclick={togglePin}><Icon name="pin" size="1.05em" />{pinned ? 'ピン留め中' : 'ピン留め'}</button
	>
	{#if createEvent}
		<span class="more"><EventMenu event={createEvent} title="チャンネル（kind:40）" /></span>
	{/if}
</div>

<style>
	.actions {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.35rem;
	}
	.more {
		display: contents;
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
