<script lang="ts">
	import { untrack } from 'svelte';
	import FeedList from '../components/FeedList.svelte';
	import Icon from '../components/Icon.svelte';
	import Note from '../components/Note.svelte';
	import ProfileResult from '../components/ProfileResult.svelte';
	import { authorWriteRelays } from '../nostr/cache.svelte';
	import { Feed, PAGE_SIZE } from '../nostr/feed.svelte';
	import { followSetDecrypted, followSetError, followSetMembers } from '../nostr/followSets.svelte';
	import type { LazyFilter } from '../nostr/client';
	import { planOf, type SavedSearch } from '../nostr/savedSearch';
	import { savedSearchSummary } from '../nostr/savedSearchSummary';
	import { savedSearches } from '../nostr/savedSearches.svelte';
	import {
		hasTagTerm,
		MAX_OR_TERMS,
		searchAcceptor,
		searchFilters,
		searchRelayRouter,
		splitOr,
		userPostFilters
	} from '../nostr/search';
	import { ownDataRelays, session } from '../nostr/session.svelte';
	import { dTag } from '../nostr/tags';
	import type { NostrEvent } from '../nostr/types';
	import { openView } from '../stores/nav.svelte';
	import { settings } from '../stores/settings.svelte';
	import { errorText, toast } from '../stores/ui.svelte';
	import { t } from '../i18n';

	// 検索を保存したタブ（1つ1タブ）。検索欄は出さず、その条件の結果だけを新しい順に出す。新しい投稿は上に流れる
	let { saved, active }: { saved: SavedSearch; active: boolean } = $props();

	const plan = $derived(planOf(saved));
	const kinds = $derived(saved.kinds.length ? saved.kinds : [1]);

	// ---- 範囲が「リスト」のときのリスト ----
	const listSet = $derived(
		plan?.keyword && plan.authors.length === 0 && saved.scope === 'list'
			? session.followSets.find((e) => dTag(e) === saved.list)
			: undefined
	);
	const usesList = $derived(!!plan?.keyword && plan.authors.length === 0 && saved.scope === 'list');
	const listReady = $derived(!!listSet && (followSetDecrypted(listSet) || !!followSetError(listSet)));

	/** キーワードで探すときの、絞るユーザー（undefined なら全体） */
	function searchAuthors(): string[] | undefined {
		if (!plan) return undefined;
		if (plan.authors.length) return plan.authors;
		if (saved.scope === 'list') return listSet ? followSetMembers(listSet) : [];
		if (saved.scope === 'follows' && session.pubkey) return [...new Set([...session.follows, session.pubkey])];
		return undefined;
	}

	/** 取り込むユーザー（リレーが authors で絞らなかったときに手元で絞る） */
	let allowed: Set<string> | undefined;
	/** ユーザーだけを指定したときに読むリレー（その人たちの書き込みリレー） */
	let userRelays: string[] = [];

	function makeFilters(): LazyFilter[] | null {
		if (!plan) return null;
		if (plan.users.length) {
			allowed = new Set(plan.users);
			return userPostFilters(plan.users, kinds);
		}
		const authors = searchAuthors();
		if (authors && authors.length === 0) return null;
		allowed = authors ? new Set(authors) : undefined;
		// OR でつないだ言葉は、言葉ごとに聞く（検索リレーは OR に対応していない）。件数は言葉の数で割る
		return searchFilters(splitOr(plan.keyword) ?? [], kinds, { limit: PAGE_SIZE, authors });
	}

	// タグ（#…）を含む言葉は、ふつうの読み込みリレーにタグで聞いて手元で絞る（検索リレーはタグだけでは聞けない）
	const terms = untrack(() => {
		const p = planOf(saved);
		return p && !p.users.length ? (splitOr(p.keyword) ?? []) : [];
	});
	const tagged = hasTagTerm(terms);
	const acceptTerm = searchAcceptor(terms);

	const feed = new Feed(makeFilters, {
		// キーワードは検索リレー（NIP-50）に、ユーザーだけならその人たちのリレー＋ふだんの読み込みリレーに聞く
		relays: () => (plan?.users.length ? userRelays : settings.searchRelays),
		withDefault: untrack(() => !!planOf(saved)?.users.length) || tagged,
		filterRelay: tagged ? (relay, f) => searchRelayRouter(settings.searchRelays)(relay, f) : undefined,
		sparse: tagged,
		accept: (e) => kinds.includes(e.kind) && (!allowed || allowed.has(e.pubkey)) && acceptTerm(e)
	});

	/** 読み直す合図（フォロー・リストの中身が変わったら読み直す） */
	const version = $derived(
		[
			saved.query,
			saved.from,
			saved.scope,
			saved.list,
			kinds.join(','),
			saved.scope === 'follows' && !plan?.users.length && !plan?.authors.length ? session.followsVersion : '',
			listSet ? `${listSet.id}:${listReady ? 1 : 0}` : ''
		].join('|')
	);
	let loaded = '';
	$effect(() => {
		if (!active || !session.ready) return;
		const v = version;
		if (usesList && !listReady) return;
		untrack(() => {
			if (v === loaded && feed.started) return;
			loaded = v;
			void restart();
		});
	});
	$effect(() => () => feed.stop());

	async function restart() {
		if (plan?.users.length) {
			const writes = await authorWriteRelays(plan.users);
			userRelays = [...new Set([...plan.hints, ...plan.users.flatMap((pk) => writes.get(pk) ?? [])])];
		}
		await feed.restart();
	}

	const summary = $derived(savedSearchSummary(saved));

	// ---- 名前を変える ----
	let renaming = $state(false);
	let nameInput = $state('');
	let nameEl = $state<HTMLInputElement>();
	let renameButton = $state<HTMLButtonElement>();
	let busy = $state(false);

	function startRename() {
		nameInput = saved.name;
		renaming = true;
		requestAnimationFrame(() => {
			nameEl?.focus();
			nameEl?.select();
		});
	}

	function endRename() {
		renaming = false;
		requestAnimationFrame(() => renameButton?.focus());
	}

	async function rename(e: SubmitEvent) {
		e.preventDefault();
		const name = nameInput.trim();
		if (!name || name === saved.name) return endRename();
		busy = true;
		try {
			await savedSearches.rename(saved.id, name, ownDataRelays());
			toast(t.search.toastTabRenamed);
			endRename();
		} catch (err) {
			toast(errorText(err), true);
		} finally {
			busy = false;
		}
	}

	async function remove() {
		busy = true;
		try {
			await savedSearches.remove(saved.id, ownDataRelays());
			toast(t.search.toastTabRemoved);
		} catch (err) {
			toast(errorText(err), true);
		} finally {
			busy = false;
		}
	}
</script>

<div class="bar">
	{#if renaming}
		<form class="rename" onsubmit={rename}>
			<input
				type="text"
				bind:this={nameEl}
				bind:value={nameInput}
				aria-label={t.search.tabRenameLabel}
				enterkeyhint="done"
				onkeydown={(e) => {
					if (e.key === 'Escape') {
						e.preventDefault();
						endRename();
					}
				}}
			/>
			<button type="submit" class="text" disabled={busy || !nameInput.trim()}>{t.common.save}</button>
			<button type="button" class="text ghost" onclick={endRename}>{t.common.cancel}</button>
		</form>
	{:else}
		<p class="head">
			<strong class="name" title={saved.name}>{saved.name}</strong>
			<small class="summary" title={summary}>{summary}</small>
		</p>
		<button
			type="button"
			class="icon"
			bind:this={renameButton}
			aria-label={t.search.tabRename}
			title={t.search.tabRename}
			onclick={startRename}><Icon name="pencil" size="1.05em" /></button
		>
		<button
			type="button"
			class="icon"
			aria-label={t.search.tabOpenInSearch}
			title={t.search.tabOpenInSearchTip}
			onclick={() => openView({ type: 'search', saved: saved.id })}><Icon name="search" size="1.05em" /></button
		>
		<!-- 保存中：塗りつぶし（読み上げでは「タブから外す」の名前で分かる） -->
		<button
			type="button"
			class="icon pinned"
			aria-label={t.search.tabRemove}
			title={t.search.tabRemove}
			disabled={busy}
			onclick={remove}><Icon name="pin" size="1.05em" /></button
		>
	{/if}
</div>
{#if !plan}
	<p class="note">{t.search.tabEmpty}</p>
{:else if plan.keyword && !splitOr(plan.keyword)}
	<p class="note">{t.search.tabTooManyOr(MAX_OR_TERMS)}</p>
{:else if usesList && !listSet}
	<p class="note">{session.ready ? t.search.tabListMissing : t.search.tabListLoading}</p>
{:else if usesList && !listReady}
	<p class="note">{t.search.tabListLoading}</p>
{:else}
	<FeedList
		{feed}
		items={feed.items}
		loading={feed.loading || !feed.started}
		exhausted={feed.exhausted}
		onmore={() => feed.loadMore()}
		muteExcept={plan.users.length === 1 ? plan.users[0] : undefined}
	>
		{#snippet item(event: NostrEvent)}
			{#if event.kind === 0}
				<ProfileResult {event} />
			{:else}
				<Note {event} />
			{/if}
		{/snippet}
	</FeedList>
{/if}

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
		display: grid;
	}
	/* 長い名前・条件は省略する（全部は title で） */
	.name,
	.summary {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.summary {
		color: var(--muted);
		font-size: 0.8rem;
	}
	.note {
		margin: 0;
		padding: 0.6rem 1rem;
		color: var(--muted);
		font-size: 0.85rem;
	}
	.rename {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}
	.rename input {
		flex: 1;
		min-width: 0;
		font: inherit;
		font-size: 1rem;
		padding: 0.35rem 0.6rem;
		border-radius: 8px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
	}
	.text {
		flex: none;
		font: inherit;
		font-size: 0.85rem;
		padding: 0.4rem 0.75rem;
		min-height: 36px;
		border-radius: 8px;
		border: 1px solid var(--accent);
		background: var(--accent);
		color: var(--on-accent);
		font-weight: 600;
		cursor: pointer;
	}
	.text.ghost {
		background: var(--surface);
		color: var(--text);
		border-color: var(--border-strong);
		font-weight: normal;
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
	.icon.pinned {
		border-color: var(--accent);
		background: var(--accent);
		color: var(--on-accent);
	}
	.icon:disabled,
	.text:disabled {
		opacity: 0.45;
		cursor: default;
	}
</style>
