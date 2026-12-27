<script lang="ts" module>
	/** 上書き保存で条件が変わると、タブは作り直される。作り直したあと鉛筆にフォーカスを戻すタブ */
	let refocus: string | undefined;
</script>

<script lang="ts">
	import { tabHead } from '../components/tabHead';
	import { onMount, untrack } from 'svelte';
	import FeedList from '../components/FeedList.svelte';
	import UserPicker from '../components/UserPicker.svelte';
	import Icon from '../components/Icon.svelte';
	import Note from '../components/Note.svelte';
	import ProfileResult from '../components/ProfileResult.svelte';
	import { authorWriteRelays, inboxRelays } from '../nostr/cache.svelte';
	import { Feed, PAGE_SIZE } from '../nostr/feed.svelte';
	import { displayName } from '../nostr/cache.svelte';
	import {
		followSetDecrypted,
		followSetError,
		followSetLabel,
		followSetMembers,
		listedFollowSets
	} from '../nostr/followSets.svelte';
	import type { LazyFilter } from '../nostr/client';
	import { conditionKey, planOf, type SavedSearch } from '../nostr/savedSearch';
	import { savedSearchSummary } from '../nostr/savedSearchSummary';
	import { savedSearches } from '../nostr/savedSearches.svelte';
	import {
		hasTagTerm,
		isAddressedTo,
		MAX_OR_TERMS,
		parseKinds,
		SEARCH_KINDS,
		searchAcceptor,
		searchFilters,
		searchRelayRouter,
		splitOr,
		userPostFilters,
		kindOnlyFilters
	} from '../nostr/search';
	import { ownDataRelays, session } from '../nostr/session.svelte';
	import { dTag } from '../nostr/tags';
	import type { NostrEvent } from '../nostr/types';
	import { settings } from '../stores/settings.svelte';
	import { errorText, toast } from '../stores/ui.svelte';
	import { t } from '../i18n';

	// 検索を保存したタブ（1つ1タブ）。検索欄は出さず、その条件の結果だけを新しい順に出す。新しい投稿は上に流れる
	let { saved, active }: { saved: SavedSearch; active: boolean } = $props();

	const plan = $derived(planOf(saved));
	const kinds = $derived(saved.kinds.length ? saved.kinds : [1]);
	/** 範囲（フォロー内・リスト・全体）で絞る検索か（検索ワードだけ、または種類だけ。ユーザーを指定していない） */
	const scoped = $derived(!!plan && plan.authors.length === 0 && plan.users.length === 0);
	/** 検索ワードもユーザーも無く、種類だけで読む（検索リレーではなく、ふだんの読み込みリレーに聞く） */
	const kindOnly = untrack(() => {
		const p = planOf(saved);
		return !!p && !p.keyword && p.users.length === 0;
	});

	// ---- 範囲が「リスト」のときのリスト ----
	const listSet = $derived(
		scoped && saved.scope === 'list'
			? session.followSets.find((e) => dTag(e) === saved.list)
			: undefined
	);
	const usesList = $derived(scoped && saved.scope === 'list');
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
	/** to のユーザーの受信箱リレー */
	let inbox: string[] = [];
	/** ユーザーだけを指定したときに読むリレー（その人たちの書き込みリレー） */
	let userRelays: string[] = [];

	function makeFilters(): LazyFilter[] | null {
		if (!plan) return null;
		if (plan.users.length) {
			allowed = new Set(plan.users);
			return userPostFilters(plan.users, kinds, undefined, undefined, saved.to);
		}
		const authors = searchAuthors();
		if (authors && authors.length === 0) return null;
		allowed = authors ? new Set(authors) : undefined;
		if (kindOnly) return kindOnlyFilters(kinds, authors, undefined, undefined, saved.to);
		// OR でつないだ言葉は、言葉ごとに聞く（検索リレーは OR に対応していない）。件数は言葉の数で割る
		return searchFilters(splitOr(plan.keyword) ?? [], kinds, { limit: PAGE_SIZE, authors, to: saved.to });
	}

	// タグ（#…）を含む言葉は、ふつうの読み込みリレーにタグで聞いて手元で絞る（検索リレーはタグだけでは聞けない）
	const terms = untrack(() => {
		const p = planOf(saved);
		return p && p.keyword && !p.users.length ? (splitOr(p.keyword) ?? []) : [];
	});
	// to（そのユーザー宛て）も同じく、ふつうの読み込みリレーに #p で聞いて手元で絞る
	const to = untrack(() => saved.to);
	const tagged = hasTagTerm(terms) || (terms.length > 0 && !!to);
	const acceptTerm = searchAcceptor(terms, to);

	const feed = new Feed(makeFilters, {
		// キーワードは検索リレー（NIP-50）に、ユーザーだけならその人たちのリレー＋ふだんの読み込みリレーに聞く
		// 種類だけなら、ふだんの読み込みリレーだけに聞く
		relays: () => [...(kindOnly ? [] : plan?.users.length ? userRelays : settings.searchRelays), ...inbox],
		withDefault: untrack(() => !!planOf(saved)?.users.length) || tagged || kindOnly,
		filterRelay: tagged ? (relay, f) => searchRelayRouter(settings.searchRelays)(relay, f) : undefined,
		sparse: tagged,
		accept: (e) => kinds.includes(e.kind) && (!allowed || allowed.has(e.pubkey)) && isAddressedTo(e, to) && acceptTerm(e)
	});

	/** 読み直す合図（フォロー・リストの中身が変わったら読み直す） */
	const version = $derived(
		[
			saved.query,
			saved.from,
			saved.to ?? '',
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
		if (to) inbox = await inboxRelays([to]);
		if (plan?.users.length) {
			const writes = await authorWriteRelays(plan.users);
			userRelays = [...new Set([...plan.hints, ...plan.users.flatMap((pk) => writes.get(pk) ?? [])])];
		}
		await feed.restart();
	}

	const summary = $derived(savedSearchSummary(saved));

	// ---- 名前と条件を変える（2026-12-04 にユーザーと決めた。鉛筆で開く） ----
	let editing = $state(false);
	let nameInput = $state('');
	let queryInput = $state('');
	let fromInput = $state('');
	let toInput = $state('');
	let scopeInput = $state<SavedSearch['scope']>('follows');
	let listInput = $state('');
	let kindsInput = $state<number[]>([]);
	let otherKindsInput = $state('');
	let nameEl = $state<HTMLInputElement>();
	let editButton = $state<HTMLButtonElement>();
	let busy = $state(false);
	const lists = $derived(session.pubkey ? listedFollowSets(session.followSets) : []);

	onMount(() => {
		if (refocus !== saved.id) return;
		refocus = undefined;
		requestAnimationFrame(() => editButton?.focus());
	});

	function startEdit() {
		nameInput = saved.name;
		queryInput = saved.query;
		fromInput = saved.from;
		toInput = saved.to ?? '';
		scopeInput = saved.scope === 'list' && lists.length === 0 ? 'follows' : saved.scope;
		listInput = saved.list || (lists[0] ? dTag(lists[0]) : '');
		kindsInput = saved.kinds.filter((k) => SEARCH_KINDS.some((x) => x.kind === k));
		otherKindsInput = saved.kinds.filter((k) => !SEARCH_KINDS.some((x) => x.kind === k)).join(' ');
		editing = true;
		requestAnimationFrame(() => {
			nameEl?.focus();
			nameEl?.select();
		});
	}

	function endEdit() {
		editing = false;
		requestAnimationFrame(() => editButton?.focus());
	}

	/** 欄の中身を、保存する形にしたもの */
	const draft = $derived.by((): Omit<SavedSearch, 'id'> => {
		const scope = scopeInput === 'list' && !listInput ? 'follows' : scopeInput;
		return {
			name: nameInput.trim() || queryInput.trim() || saved.name,
			query: queryInput,
			mentions: saved.mentions,
			from: fromInput,
			to: toInput || undefined,
			scope,
			list: scope === 'list' ? listInput : '',
			kinds: [...new Set([...kindsInput, ...parseKinds(otherKindsInput)])]
		};
	});
	/** 畳んだ「絞り込み」の見出しに出す今の中身 */
	const filterSummary = $derived(
		[
			...(fromInput ? [t.search.summaryFrom(displayName(fromInput))] : []),
			...(toInput ? [t.search.summaryTo(displayName(toInput))] : []),
			[
				...SEARCH_KINDS.filter((k) => kindsInput.includes(k.kind)).map((k) => k.label),
				...parseKinds(otherKindsInput)
					.filter((k) => !SEARCH_KINDS.some((x) => x.kind === k))
					.map((k) => `kind:${k}`)
			].join('・') || t.search.summaryNoKind
		].join('／')
	);
	/** 条件（名前以外）を変えた */
	const changed = $derived(conditionKey({ ...draft, id: '' }) !== conditionKey(saved));
	/** 保存できる条件か（ID だけの検索でなく、種類が1つ以上） */
	const valid = $derived(!!planOf(draft) && draft.kinds.length > 0);

	/** 上書き保存：このタブを今の名前と条件にする */
	async function overwrite(e: SubmitEvent) {
		e.preventDefault();
		if (busy || !valid) return;
		const renamed = draft.name !== saved.name;
		if (!changed && !renamed) return endEdit();
		busy = true;
		try {
			if (!changed) {
				await savedSearches.rename(saved.id, draft.name, ownDataRelays());
				toast(t.search.toastTabRenamed);
				endEdit();
				return;
			}
			// 条件が変わるとタブは作り直されるので、作り直したあと鉛筆にフォーカスを戻す
			refocus = saved.id;
			const updated = await savedSearches.update(saved.id, draft, ownDataRelays());
			if (!updated) refocus = undefined;
			toast(updated ? t.search.toastUpdatedTab : t.search.toastSameTab);
			if (updated) editing = false;
		} catch (err) {
			refocus = undefined;
			toast(errorText(err), true);
		} finally {
			busy = false;
		}
	}

	/** 新規保存：このタブはそのままで、今の条件のタブを一番後ろに足す */
	async function saveAsNew() {
		if (busy || !valid || !changed) return;
		busy = true;
		try {
			// 名前を変えていなければ、元のタブと同じ名前にならないよう検索ワードを名前にする
			const name = draft.name === saved.name ? draft.query.trim() || draft.name : draft.name;
			const added = await savedSearches.add({ ...draft, name }, ownDataRelays());
			toast(added ? t.search.toastSavedTab : t.search.toastSameTab);
			if (added) endEdit();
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

<!-- ボタンの並びはリストのタブと同じ（ピン → 編集） -->
<div class="bar tab-head" {@attach tabHead}>
	<p class="head">
		<strong class="name" title={saved.name}>{saved.name}</strong>
		<small class="summary" title={summary}>{summary}</small>
	</p>
	<!-- 保存中：塗りつぶし（読み上げでは「タブから外す」の名前で分かる） -->
	<button
		type="button"
		class="icon pinned"
		aria-label={t.search.tabRemove}
		title={t.search.tabRemove}
		disabled={busy}
		onclick={remove}><Icon name="pin" size="1.05em" /></button
	>
	<button
		type="button"
		class="icon"
		class:on={editing}
		bind:this={editButton}
		aria-label={t.search.tabEdit}
		title={t.search.tabEdit}
		aria-expanded={editing}
		aria-controls="saved-search-edit-{saved.id}"
		onclick={() => (editing ? endEdit() : startEdit())}><Icon name="pencil" size="1.05em" /></button
	>
</div>
{#if editing}
	<!-- Esc で閉じる（中の欄のキー入力がここまで上がってくるのを受けるだけ） -->
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<form
		id="saved-search-edit-{saved.id}"
		class="edit"
		onsubmit={overwrite}
		onkeydown={(e) => {
			if (e.key === 'Escape') {
				e.preventDefault();
				endEdit();
			}
		}}
	>
		<label class="field">
			<span>{t.search.tabRenameLabel}</span>
			<input type="text" bind:this={nameEl} bind:value={nameInput} enterkeyhint="done" />
		</label>
		<label class="field">
			<span>{t.search.tabEditQuery}</span>
			<input type="text" bind:value={queryInput} autocomplete="off" enterkeyhint="done" />
			<small class="hint">{t.search.orHint}</small>
		</label>
		<fieldset class="field">
			<legend>{t.search.scope}</legend>
			<div class="choices">
				<label><input type="radio" bind:group={scopeInput} value="follows" /> {t.search.scopeFollows}</label>
				{#if lists.length > 0}
					<label><input type="radio" bind:group={scopeInput} value="list" /> {t.search.scopeList}</label>
				{/if}
				<label><input type="radio" bind:group={scopeInput} value="all" /> {t.search.scopeAll}</label>
			</div>
			{#if scopeInput === 'list' && lists.length > 0}
				<select aria-label={t.search.listLabel} bind:value={listInput}>
					{#each lists as l (dTag(l))}
						<option value={dTag(l)}>{followSetLabel(l)}</option>
					{/each}
				</select>
			{/if}
		</fieldset>
		<!-- 検索画面と同じく、from・to・種類は「絞り込み」に畳む（初めは閉じる） -->
		<details class="disclosure filters">
			<summary><span>{t.search.filters}</span><span class="filters-summary">{filterSummary}</span></summary>
			<div class="field">
				<span>from</span>
				<UserPicker bind:value={fromInput} label={t.search.fromLabel} />
			</div>
			<div class="field">
				<span>to</span>
				<UserPicker bind:value={toInput} label={t.search.toLabel} />
			</div>
			<fieldset class="field">
				<legend>{t.search.kinds}</legend>
				<div class="choices">
					{#each SEARCH_KINDS as k (k.kind)}
						<label><input type="checkbox" bind:group={kindsInput} value={k.kind} /> {k.label}</label>
					{/each}
				</div>
				<label class="other">
					<span>{t.search.otherKinds}</span>
					<input
						type="text"
						bind:value={otherKindsInput}
						placeholder={t.search.otherKindsPlaceholder}
						inputmode="numeric"
						autocomplete="off"
					/>
				</label>
			</fieldset>
		</details>
		{#if !valid}<p class="hint">{t.search.tabEditInvalid}</p>{/if}
		<div class="actions">
			<button type="submit" class="text" disabled={busy || !valid}>{t.search.overwriteSave}</button>
			{#if changed}
				<button type="button" class="text ghost" disabled={busy || !valid} onclick={saveAsNew}>{t.search.newSave}</button>
			{/if}
			<button type="button" class="text ghost" onclick={endEdit}>{t.common.cancel}</button>
		</div>
	</form>
{/if}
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
	.edit {
		display: grid;
		gap: 0.7rem;
		padding: 0.75rem 1rem;
		border-bottom: 1px solid var(--border);
		background: var(--surface-2);
	}
	.field {
		display: grid;
		gap: 0.25rem;
		margin: 0;
		padding: 0;
		border: 0;
		min-width: 0;
		font-size: 0.85rem;
	}
	.field legend {
		padding: 0;
		margin-bottom: 0.25rem;
	}
	.edit input[type='text'],
	.edit select {
		min-width: 0;
		font: inherit;
		font-size: 1rem;
		padding: 0.35rem 0.6rem;
		border-radius: var(--r-s);
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
	}
	.edit select {
		width: fit-content;
		max-width: 100%;
	}
	.choices {
		display: flex;
		flex-wrap: wrap;
		gap: 0.2rem 1rem;
	}
	.choices label {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		min-height: 32px;
	}
	.filters {
		display: grid;
		gap: 0.7rem;
		font-size: 0.85rem;
	}
	/* details の中身には gap が効かないので、欄の間はここで空ける */
	.filters > .field + .field {
		margin-top: 0.7rem;
	}
	.filters > summary {
		min-height: 32px;
		min-width: 0;
	}
	.filters-summary {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--muted);
		font-size: 0.8rem;
	}
	.other {
		display: grid;
		gap: 0.2rem;
		margin-top: 0.3rem;
	}
	.hint {
		margin: 0;
		color: var(--muted);
		font-size: 0.78rem;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}
	.text {
		flex: none;
		font: inherit;
		font-size: 0.85rem;
		padding: 0.4rem 0.75rem;
		min-height: 36px;
		border-radius: var(--r-s);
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
		border-radius: var(--r-s);
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
	}
	/* 欄を開いているあいだの鉛筆：枠を濃く（aria-expanded でも伝える） */
	.icon.on {
		border-color: var(--accent);
		background: var(--accent-soft);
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
