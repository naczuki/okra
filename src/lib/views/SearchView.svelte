<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import Note from '../components/Note.svelte';
	import { searchNotes } from '../nostr/search';
	import { session } from '../nostr/session.svelte';
	import type { NostrEvent } from '../nostr/types';
	import { settings } from '../stores/settings.svelte';
	import { errorText } from '../stores/ui.svelte';
	import { isMuted } from '../nostr/mutes.svelte';
	import ViewFrame from './ViewFrame.svelte';

	let { query: initial = '' }: { query?: string } = $props();

	// 開いたときの値だけを初期値に使う
	const start = untrack(() => initial);
	let query = $state(start);
	let scope = $state<'follows' | 'all'>(start.startsWith('#') ? 'all' : 'follows');
	let results = $state<NostrEvent[]>([]);
	let searching = $state(false);
	let searched = $state(false);
	let error = $state('');

	async function run(e?: SubmitEvent) {
		e?.preventDefault();
		if (!query.trim()) return;
		searching = true;
		error = '';
		try {
			const authors =
				scope === 'follows' && session.pubkey
					? [...new Set([...session.follows, session.pubkey])]
					: undefined;
			results = await searchNotes(query, authors);
			searched = true;
		} catch (err) {
			error = errorText(err);
		} finally {
			searching = false;
		}
	}

	onMount(() => {
		if (start) void run();
	});
</script>

<ViewFrame title="検索">
	<div>
		<form class="form" onsubmit={run}>
			<input type="search" bind:value={query} placeholder="キーワード" aria-label="キーワード" enterkeyhint="search" />
			<button type="submit" disabled={searching}>検索</button>
		</form>
		<div class="scope" role="radiogroup" aria-label="検索する範囲">
			<label><input type="radio" bind:group={scope} value="follows" /> フォロー内</label>
			<label><input type="radio" bind:group={scope} value="all" /> 全体</label>
		</div>
		<p class="relays">検索リレー：{settings.searchRelays.join('、')}</p>

		{#if error}<p class="msg error">{error}</p>{/if}
		{#if searching}
			<p class="msg">検索中…</p>
		{:else if searched && results.length === 0}
			<p class="msg">見つかりませんでした</p>
		{/if}
		{#each results as event (event.id)}
			{#if !isMuted(event)}<Note {event} />{/if}
		{/each}
	</div>
</ViewFrame>

<style>
	.form {
		display: flex;
		gap: 0.5rem;
		padding: 0.75rem 1rem 0.25rem;
	}
	input[type='search'] {
		flex: 1;
		min-width: 0;
		font: inherit;
		padding: 0.5rem 0.75rem;
		border-radius: 10px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
	}
	button {
		font: inherit;
		padding: 0.5rem 1rem;
		border-radius: 10px;
		border: none;
		background: var(--accent);
		color: var(--on-accent);
		font-weight: 600;
		cursor: pointer;
	}
	.scope {
		display: flex;
		gap: 1rem;
		padding: 0.4rem 1rem;
		font-size: 0.9rem;
	}
	.relays {
		margin: 0;
		padding: 0 1rem 0.5rem;
		font-size: 0.75rem;
		color: var(--muted);
		border-bottom: 1px solid var(--border);
		overflow-wrap: anywhere;
	}
	.msg {
		padding: 1rem;
		margin: 0;
		color: var(--muted);
	}
	.error {
		color: var(--danger);
	}
</style>
