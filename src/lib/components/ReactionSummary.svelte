<script lang="ts">
	import { groupReactions, reactions, trackReactions } from '../nostr/reactions.svelte';
	import { session } from '../nostr/session.svelte';
	import type { NostrEvent } from '../nostr/types';
	import { openPicker } from '../stores/ui.svelte';
	import Avatar from './Avatar.svelte';
	import ReactionContent from './ReactionContent.svelte';
	import UserName from './UserName.svelte';
	import ReactionSummary from './ReactionSummary.svelte';

	let { event }: { event: NostrEvent } = $props();

	$effect(() => trackReactions(event.id));

	const list = $derived(reactions.get(event.id) ?? []);
	const groups = $derived(groupReactions(list));
	const mine = $derived(!!session.pubkey && list.some((e) => e.pubkey === session.pubkey));
	let expanded = $state(false);
</script>

<div class="summary">
	<button
		type="button"
		class="react"
		class:mine
		aria-label="リアクションする"
		onclick={(e) => {
			e.stopPropagation();
			openPicker(event);
		}}>☺︎＋</button
	>
	{#if list.length > 0}
		<button
			type="button"
			class="count"
			aria-expanded={expanded}
			onclick={(e) => {
				e.stopPropagation();
				expanded = !expanded;
			}}
		>
			{#each groups.slice(0, 3) as g (g.key)}<ReactionContent
					content={g.content}
					emojiUrl={g.emojiUrl}
				/>{/each}
			<span class="total">{list.length}</span>
		</button>
	{/if}
</div>

{#if expanded && list.length > 0}
	<!-- リアクションの内訳。各リアクション（kind:7）にもリアクションできる -->
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<div class="breakdown" onclick={(e) => e.stopPropagation()}>
		{#each groups as g (g.key)}
			<div class="group">
				<div class="group-head">
					<ReactionContent content={g.content} emojiUrl={g.emojiUrl} />
					<span class="n">{g.events.length}</span>
				</div>
				<ul>
					{#each g.events as r (r.id)}
						<li>
							<Avatar pubkey={r.pubkey} size={20} />
							<UserName pubkey={r.pubkey} />
							<span class="sub"><ReactionSummary event={r} /></span>
						</li>
					{/each}
				</ul>
			</div>
		{/each}
	</div>
{/if}

<style>
	.summary {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		min-width: 0;
	}
	button {
		font: inherit;
		color: var(--muted);
		background: none;
		border: 1px solid transparent;
		border-radius: 999px;
		padding: 0.15rem 0.5rem;
		cursor: pointer;
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
		min-height: 32px;
	}
	button:hover {
		background: var(--surface-2);
	}
	.react.mine {
		color: var(--accent);
	}
	.count {
		border-color: var(--border);
		color: var(--text);
		max-width: 14rem;
		overflow: hidden;
	}
	.total {
		font-variant-numeric: tabular-nums;
		font-weight: 600;
		margin-left: 0.15rem;
	}
	.breakdown {
		margin-top: 0.4rem;
		padding: 0.5rem;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface-2);
		display: grid;
		gap: 0.5rem;
		font-size: 0.9rem;
	}
	.group-head {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		font-weight: 600;
	}
	.n {
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	ul {
		list-style: none;
		margin: 0.25rem 0 0;
		padding: 0;
		display: grid;
		gap: 0.2rem;
	}
	li {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		min-width: 0;
	}
	.sub {
		margin-left: auto;
		flex: none;
		font-size: 0.85rem;
	}
</style>
