<script lang="ts">
	// プロフィールの「その他」の「リストに追加」：自分のリスト（NIP-51 フォローセット kind:30000）を並べ、
	// 入っているものに印を付ける。押すと足す・外す（その場で保存する）
	import {
		followSetDecrypted,
		followSetEdit,
		followSetMembers,
		hasPrivateItems,
		decryptFollowSets,
		setInFollowSet
	} from '../nostr/followSets.svelte';
	import { session } from '../nostr/session.svelte';
	import { dTag, eventTitle } from '../nostr/tags';
	import type { NostrEvent } from '../nostr/types';
	import { errorText, toast } from '../stores/ui.svelte';
	import Icon from './Icon.svelte';
	import Sheet from './Sheet.svelte';

	let { open = $bindable(false), pubkey, name }: { open?: boolean; pubkey: string; name: string } = $props();

	const sets = $derived(session.followSets.toSorted((a, b) => eventTitle(a).localeCompare(eventTitle(b), 'ja')));

	async function toggle(set: NostrEvent) {
		const include = !followSetMembers(set).includes(pubkey);
		try {
			const saved = await setInFollowSet(set, pubkey, include);
			// 手元のリストを保存した版に置き換える（リストタブにもすぐ出る）
			const d = dTag(saved);
			session.followSets = [...session.followSets.filter((s) => dTag(s) !== d), saved];
			if (session.pubkey) decryptFollowSets(session.pubkey, session.followSets);
			toast(`「${eventTitle(saved)}」${include ? 'に追加しました' : 'から外しました'}`);
		} catch (err) {
			toast(errorText(err), true);
		}
	}
</script>

<Sheet bind:open title="{name} をリストに追加">
	{#if sets.length === 0}
		<p class="note">リスト（NIP-51 kind:30000）がありません。</p>
	{:else}
		<ul>
			{#each sets as set (dTag(set))}
				{@const inList = followSetMembers(set).includes(pubkey)}
				<!-- 非公開の人を読めていないリストは、入っているか分からないので押せない -->
				{@const unknown = hasPrivateItems(set) && !followSetDecrypted(set)}
				<li>
					<button
						type="button"
						class="row"
						aria-pressed={inList}
						disabled={followSetEdit.busy || unknown}
						title={unknown ? '非公開の人を読めていないため変更できません' : undefined}
						onclick={() => toggle(set)}
					>
						<span class="box" class:on={inList}>{#if inList}<Icon name="check" size="0.9em" />{/if}</span>
						<span class="title">{eventTitle(set)}</span>
						{#if hasPrivateItems(set)}<Icon name="lock" size="0.95em" />{/if}
						<span class="count">{followSetMembers(set).length}</span>
					</button>
				</li>
			{/each}
		</ul>
		<p class="note">新しく入れる人は公開で足します（外すときは公開・非公開の両方から外します）。</p>
	{/if}
</Sheet>

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.3rem;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 0.55rem;
		width: 100%;
		min-height: 42px;
		font: inherit;
		font-size: 0.9rem;
		text-align: left;
		padding: 0.4rem 0.65rem;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
	}
	.row:hover:not(:disabled) {
		background: var(--surface-2);
	}
	.row:disabled {
		opacity: 0.5;
		cursor: default;
	}
	.box {
		display: inline-grid;
		place-items: center;
		flex: none;
		width: 1.2rem;
		height: 1.2rem;
		border-radius: 5px;
		border: 1.5px solid var(--border-strong);
		color: var(--on-accent);
	}
	.box.on {
		background: var(--accent);
		border-color: var(--accent);
	}
	.title {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.count {
		flex: none;
		font-size: 0.78rem;
		color: var(--muted);
	}
	.note {
		margin: 0.6rem 0 0;
		color: var(--muted);
		font-size: 0.8rem;
	}
</style>
