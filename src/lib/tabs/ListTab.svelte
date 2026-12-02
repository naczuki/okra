<script lang="ts">
	import FeedList from '../components/FeedList.svelte';
	import FollowSetEditor from '../components/FollowSetEditor.svelte';
	import Icon from '../components/Icon.svelte';
	import Note from '../components/Note.svelte';
	import { listFeed, selectList } from '../nostr/feeds.svelte';
	import {
		followSetDecrypted,
		followSetError,
		followSetMembers,
		followSetMode
	} from '../nostr/followSets.svelte';
	import { session } from '../nostr/session.svelte';
	import { dTag, eventTitle } from '../nostr/tags';
	import type { NostrEvent } from '../nostr/types';
	import { settings } from '../stores/settings.svelte';
	import { provideTimelineSource } from '../stores/timelineSource';
	import { t } from '../i18n';

	let { active }: { active: boolean } = $props();

	// 復号してみて誰も入っていなかった名前の無いリスト（昔のクライアントが残したものなど）は出さない。
	// 名前のあるものは、空でも出す（作ったばかりのリスト）
	const lists = $derived(
		session.followSets
			.filter((e) => !followSetDecrypted(e) || followSetMembers(e).length > 0 || e.tags.some((t) => t[0] === 'title'))
			.sort((a, b) => eventTitle(a).localeCompare(eventTitle(b), 'ja'))
	);
	const selected = $derived(
		lists.find((e) => dTag(e) === settings.selectedList) ?? lists[0]
	);
	const decrypting = $derived(!!selected && !followSetDecrypted(selected) && !followSetError(selected));
	const error = $derived(selected ? followSetError(selected) : undefined);
	const selectedMode = $derived(selected ? followSetMode(selected) : 'public');

	let editorOpen = $state(false);
	/** シートで編集するリスト（新しく作るときは undefined） */
	let editing = $state<NostrEvent | undefined>();
	function openEditor(set: NostrEvent | undefined) {
		editing = set;
		editorOpen = true;
	}
	// 保存してリストが新しい版になったら、シートも新しい版を見る
	const editingNow = $derived(editing && session.followSets.find((e) => dTag(e) === dTag(editing!)));

	// 非公開の人を復号できたら（リストが新しい版になったときも）読み直す
	$effect(() => {
		if (active && session.ready && selected)
			selectList(dTag(selected), `${selected.id}:${followSetDecrypted(selected) ? 1 : 0}`);
	});

	/**
	 * 選ぶ欄の文言。非公開のリストには「非公開」、公開と非公開が混ざったリストには「非公開あり」と添える
	 * （人数は公開と非公開を合わせたもの）。option の中には文字しか書けないので、印のアイコンは選んでいるリストの横に出す
	 */
	function label(l: NostrEvent): string {
		const count = followSetDecrypted(l) ? t.lists.optionCount(followSetMembers(l).length) : t.lists.optionLoading;
		const mode = followSetMode(l);
		return t.lists.option(eventTitle(l), count, mode === 'private' ? t.lists.optionPrivate : mode === 'mixed' ? t.lists.optionMixed : '');
	}

	// 「前後のタイムライン」も、表示しているリストで出す
	provideTimelineSource(() => ({ type: 'list', d: selected ? dTag(selected) : settings.selectedList }));
</script>

<FollowSetEditor bind:open={editorOpen} set={editingNow} />

{#if session.ready && lists.length === 0}
	<div class="empty">
		<p>{t.lists.empty}</p>
		<button type="button" class="create" onclick={() => openEditor(undefined)}><Icon name="plus" size="1em" />{t.lists.create}</button>
	</div>
{:else}
	<div class="picker">
		<div class="row">
		<label>
			{#if selected && selectedMode !== 'public'}
				<!-- 見た目だけの印（読み上げでは、選んでいる項目の「非公開あり」で分かる。選ぶ欄の名前に混ぜない） -->
				<span class="lock"><Icon name="lock" size="1.1em" /></span>
			{/if}
			<span class="visually-hidden">{t.lists.pick}</span>
			<select
				value={selected ? dTag(selected) : ''}
				onchange={(e) => (settings.selectedList = e.currentTarget.value)}
			>
				{#each lists as l (dTag(l))}
					<option value={dTag(l)}>{label(l)}</option>
				{/each}
			</select>
		</label>
			<button
				type="button"
				class="icon"
				aria-label={t.lists.edit}
				title={t.lists.edit}
				disabled={!selected}
				onclick={() => openEditor(selected)}><Icon name="pencil" size="1.05em" /></button
			>
			<button type="button" class="icon" aria-label={t.lists.new} title={t.lists.new} onclick={() => openEditor(undefined)}
				><Icon name="plus" size="1.05em" /></button
			>
		</div>
		{#if decrypting}
			<p class="note">{t.lists.privateLoading}</p>
		{:else if error}
			<p class="note">{t.lists.privateFailed(error)}</p>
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
	.row {
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}
	label {
		flex: 1;
		min-width: 0;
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
	.icon {
		display: inline-grid;
		place-items: center;
		flex: none;
		width: 36px;
		height: 36px;
		border-radius: 8px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
	}
	.icon:disabled {
		opacity: 0.45;
		cursor: default;
	}
	.empty {
		display: grid;
		justify-items: center;
		gap: 0.75rem;
		padding: 2.5rem 1rem;
		color: var(--muted);
		font-size: 0.9rem;
	}
	.empty p {
		margin: 0;
	}
	.create {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		font: inherit;
		font-size: 0.9rem;
		padding: 0.4rem 1.1rem;
		min-height: 38px;
		border-radius: 999px;
		border: 1px solid var(--accent);
		background: var(--accent);
		color: var(--on-accent);
		cursor: pointer;
	}
</style>
