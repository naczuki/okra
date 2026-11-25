<script lang="ts">
	import FeedList from '../components/FeedList.svelte';
	import Icon from '../components/Icon.svelte';
	import Note from '../components/Note.svelte';
	import { listFeed, selectList } from '../nostr/feeds.svelte';
	import {
		followSetDecrypted,
		followSetError,
		followSetMembers,
		hasPrivateMembers
	} from '../nostr/followSets.svelte';
	import { session } from '../nostr/session.svelte';
	import { dTag, eventTitle } from '../nostr/tags';
	import type { NostrEvent } from '../nostr/types';
	import { settings } from '../stores/settings.svelte';
	import { provideTimelineSource } from '../stores/timelineSource';

	let { active }: { active: boolean } = $props();

	// 復号してみて誰も入っていなかったリスト（非公開の項目に人がいないもの）は出さない
	const lists = $derived(
		session.followSets
			.filter((e) => !followSetDecrypted(e) || followSetMembers(e).length > 0)
			.sort((a, b) => eventTitle(a).localeCompare(eventTitle(b), 'ja'))
	);
	const selected = $derived(
		lists.find((e) => dTag(e) === settings.selectedList) ?? lists[0]
	);
	const decrypting = $derived(!!selected && !followSetDecrypted(selected) && !followSetError(selected));
	const error = $derived(selected ? followSetError(selected) : undefined);

	// 非公開の人を復号できたら（リストが新しい版になったときも）読み直す
	$effect(() => {
		if (active && session.ready && selected)
			selectList(dTag(selected), `${selected.id}:${followSetDecrypted(selected) ? 1 : 0}`);
	});

	/**
	 * 選ぶ欄の文言。非公開の人が入っているリストには「非公開あり」と添える（人数は公開と非公開を合わせたもの。
	 * 非公開の人数は出さない）。option の中には文字しか書けないので、印のアイコンは選んでいるリストの横に出す
	 */
	function label(l: NostrEvent): string {
		const count = followSetDecrypted(l) ? `${followSetMembers(l).length}人` : '読み込み中';
		return `${eventTitle(l)}（${count}${hasPrivateMembers(l) ? '・非公開あり' : ''}）`;
	}

	// 「前後のタイムライン」も、表示しているリストで出す
	provideTimelineSource(() => ({ type: 'list', d: selected ? dTag(selected) : settings.selectedList }));
</script>

{#if session.ready && lists.length === 0}
	<p class="hint">フォローセット（NIP-51 kind:30000）が見つかりませんでした。</p>
{:else}
	<div class="picker">
		<label>
			{#if selected && hasPrivateMembers(selected)}
				<span class="lock" title="非公開の人を含むリスト"><Icon name="lock" size="1.1em" /><span class="visually-hidden">非公開の人を含むリスト</span></span>
			{/if}
			<span class="visually-hidden">表示するリスト</span>
			<select
				value={selected ? dTag(selected) : ''}
				onchange={(e) => (settings.selectedList = e.currentTarget.value)}
			>
				{#each lists as l (dTag(l))}
					<option value={dTag(l)}>{label(l)}</option>
				{/each}
			</select>
		</label>
		{#if decrypting}
			<p class="note">非公開の人を読み込んでいます（読み込めるまでは公開の人だけを出します）</p>
		{:else if error}
			<p class="note">非公開の人を読み込めなかったので、公開の人だけを出しています（{error}）</p>
		{/if}
	</div>
	<FeedList
		feed={listFeed}
		items={listFeed.items}
		loading={listFeed.loading}
		exhausted={listFeed.exhausted}
		onmore={() => listFeed.loadMore()}
	>
		{#snippet item(event: NostrEvent)}
			<Note {event} />
		{/snippet}
	</FeedList>
{/if}

<style>
	.picker {
		padding: 0.5rem 1rem;
		border-bottom: 1px solid var(--border);
	}
	label {
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}
	.lock {
		display: inline-grid;
		place-items: center;
		flex: none;
		color: var(--muted);
	}
	select {
		flex: 1;
		min-width: 0;
		width: 100%;
		font: inherit;
		padding: 0.4rem 0.5rem;
		border-radius: 8px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
	}
	.note {
		margin: 0.4rem 0 0;
		color: var(--muted);
		font-size: 0.8rem;
	}
	.hint {
		margin: 0;
		padding: 1rem;
		color: var(--muted);
		font-size: 0.9rem;
	}
</style>
