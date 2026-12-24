<script lang="ts">
	import { tabHead } from '../components/tabHead';
	import { untrack } from 'svelte';
	import FeedList from '../components/FeedList.svelte';
	import FollowSetEditor from '../components/FollowSetEditor.svelte';
	import Icon from '../components/Icon.svelte';
	import Note from '../components/Note.svelte';
	import { Feed } from '../nostr/feed.svelte';
	import { listFilters } from '../nostr/feeds.svelte';
	import { followSetDecrypted, followSetError, followSetMembers } from '../nostr/followSets.svelte';
	import { session, setListPinned } from '../nostr/session.svelte';
	import { dTag, eventTitle } from '../nostr/tags';
	import type { NostrEvent } from '../nostr/types';
	import { provideTimelineSource } from '../stores/timelineSource';
	import { errorText, toast } from '../stores/ui.svelte';
	import { t } from '../i18n';

	// ピン留めしたリスト（1リスト1タブ）。選ぶ欄は出さず、このリストだけを出す
	let { set, active }: { set: NostrEvent; active: boolean } = $props();

	const d = $derived(dTag(set));
	const decrypted = $derived(followSetDecrypted(set));
	const error = $derived(followSetError(set));
	const decrypting = $derived(!decrypted && !error);

	const feed = new Feed(() => listFilters(d));

	// 非公開の人を復号できたら（リストが新しい版になったときも）読み直す
	let version = '';
	$effect(() => {
		if (!active || !session.ready) return;
		const v = `${set.id}:${decrypted ? 1 : 0}`;
		untrack(() => {
			if (v === version && feed.started) return;
			version = v;
			void feed.restart();
		});
	});
	$effect(() => () => feed.stop());

	// 「前後のタイムライン」も、このリストで出す
	provideTimelineSource(() => ({ type: 'list', d }));

	let editorOpen = $state(false);
	let busy = $state(false);
	async function unpin() {
		busy = true;
		try {
			await setListPinned(d, false);
			toast(t.lists.toastUnpinned);
		} catch (e) {
			toast(errorText(e), true);
		} finally {
			busy = false;
		}
	}
</script>

<FollowSetEditor bind:open={editorOpen} {set} />

<!-- ボタンの並びはリストのタブと同じ（ピン → 編集） -->
<div class="bar tab-head" {@attach tabHead}>
	<p class="head">
		<strong class="name" title={eventTitle(set)}>{eventTitle(set)}</strong>
		<span class="count">{decrypted ? t.lists.optionCount(followSetMembers(set).length) : t.lists.optionLoading}</span>
	</p>
	<button
		type="button"
		class="icon pinned"
		aria-label={t.lists.unpin}
		title={t.lists.unpin}
		disabled={busy}
		onclick={unpin}><Icon name="pin" size="1.05em" /></button
	>
	<button type="button" class="icon" aria-label={t.lists.edit} title={t.lists.edit} onclick={() => (editorOpen = true)}
		><Icon name="pencil" size="1.05em" /></button
	>
</div>
{#if decrypting}
	<p class="note">{t.lists.privateLoading}</p>
{:else if error}
	<p class="note">{t.lists.privateFailed(error)}</p>
{/if}
<FeedList
	{feed}
	items={feed.items}
	loading={feed.loading}
	exhausted={feed.exhausted}
	onmore={() => feed.loadMore()}
>
	{#snippet item(event: NostrEvent)}
		<Note {event} />
	{/snippet}
</FeedList>

<style>
	.bar {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.5rem 1rem;
		border-bottom: 1px solid var(--border);
	}
	.head {
		flex: 1;
		min-width: 0;
		margin: 0;
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
	}
	/* 長い名前は省略し、人数は残す */
	.name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.count {
		flex: none;
		color: var(--muted);
		font-size: 0.85rem;
	}
	.note {
		margin: 0;
		padding: 0.4rem 1rem;
		border-bottom: 1px solid var(--border);
		color: var(--muted);
		font-size: 0.8rem;
	}
	.icon {
		display: inline-grid;
		place-items: center;
		flex: none;
		width: 36px;
		height: 36px;
		border-radius: var(--r-s);
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
	}
	/* ピン留め中：塗りつぶし（読み上げでは「ピン留めを外す」の名前で分かる） */
	.icon.pinned {
		border-color: var(--accent);
		background: var(--accent);
		color: var(--on-accent);
	}
	.icon:disabled {
		opacity: 0.45;
		cursor: default;
	}
</style>
