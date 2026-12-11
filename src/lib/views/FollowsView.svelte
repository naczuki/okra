<script lang="ts">
	// その人のフォロー一覧（NIP-02 kind:3）。入口はプロフィールの名前の段の「248 フォロー」（2026-12-04 にユーザーと決めた、1A）。
	// 自分の一覧は「編集」で外す・戻すを選び、「保存」でまとめて1回で保存する（リストの編集と同じ使い方、2B）。
	// ほかのユーザーの一覧は、行の右に自分の「フォロー」「フォロー中」ボタン
	import { untrack } from 'svelte';
	import ViewFrame from './ViewFrame.svelte';
	import Avatar from '../components/Avatar.svelte';
	import Icon from '../components/Icon.svelte';
	import { displayName, profiles, requestProfile } from '../nostr/cache.svelte';
	import { followListOf, followState, loadFollowList, removeFollowing } from '../nostr/follows.svelte';
	import { followsOf, petnameOf } from '../nostr/followlist';
	import { mutedPubkeys } from '../nostr/mutes.svelte';
	import { npubOf } from '../nostr/nip19';
	import { ownContactsInfo, session } from '../nostr/session.svelte';
	import type { NostrEvent } from '../nostr/types';
	import { auth } from '../stores/auth.svelte';
	import { confirmAction } from '../stores/confirm.svelte';
	import { followUser, unfollowUser } from '../stores/follow';
	import { closeView, openView } from '../stores/nav.svelte';
	import { errorText, toast } from '../stores/ui.svelte';
	import { t } from '../i18n';

	let { pubkey, relays = [] }: { pubkey: string; relays?: string[] } = $props();

	/** 一度に出す人数（多い人でも重くならないよう、「もっと見る」で足す） */
	const PAGE = 100;

	const uid = $props.id();
	const isMe = $derived(auth.pubkey === pubkey);

	// ほかのユーザーの一覧（前に読んだものがあればすぐ出し、読み直す）
	let theirs = $state.raw<NostrEvent | undefined>(untrack(() => followListOf(pubkey)));
	let loaded = $state(false);
	$effect(() => {
		if (isMe) return;
		const target = pubkey;
		let cancelled = false;
		void loadFollowList(target, relays, (newer) => {
			if (!cancelled) use(newer);
		})
			.then((ev) => {
				if (cancelled) return;
				if (ev) use(ev);
				loaded = true;
			})
			.catch(() => {
				if (!cancelled) loaded = true;
			});
		return () => {
			cancelled = true;
		};
	});
	function use(ev: NostrEvent) {
		if (!theirs || theirs.created_at < ev.created_at) theirs = ev;
	}

	/** 呼び名（petname）を読むための一覧そのもの。自分のものはフォローが変わるたびに読み直す */
	const event = $derived.by(() => {
		if (!isMe) return theirs;
		void session.followsVersion;
		return ownContactsInfo().event;
	});
	/** フォローしている人（一覧の順＝古い順） */
	const all = $derived(isMe ? session.follows : followsOf(theirs));
	const ready = $derived(isMe ? session.ready : loaded || !!theirs);

	let order = $state<'newest' | 'oldest'>('newest');
	let query = $state('');
	let limit = $state(PAGE);

	let editing = $state(false);
	let removed = $state<string[]>([]);
	let saving = $state(false);

	function matches(pk: string, q: string): boolean {
		if (!q) return true;
		const p = profiles.get(pk);
		const words = [displayName(pk), p?.name, p?.display_name, petnameOf(event, pk), npubOf(pk), pk];
		return words.some((w) => !!w && w.toLowerCase().includes(q));
	}
	const filtered = $derived.by(() => {
		const q = query.trim().toLowerCase();
		const list = order === 'newest' ? all.toReversed() : all;
		return q ? list.filter((pk) => matches(pk, q)) : list;
	});
	const shown = $derived(filtered.slice(0, limit));

	$effect(() => {
		for (const pk of shown) requestProfile(pk);
	});

	function startEdit() {
		removed = [];
		editing = true;
	}

	function toggle(pk: string) {
		removed = removed.includes(pk) ? removed.filter((x) => x !== pk) : [...removed, pk];
	}

	function cancel() {
		editing = false;
		removed = [];
	}

	async function save() {
		if (saving || removed.length === 0) return;
		saving = true;
		const n = removed.length;
		try {
			await removeFollowing($state.snapshot(removed), () => toast(t.actions.followNewerFound, true));
			toast(t.profile.toastFollowsRemoved(n));
			cancel();
		} catch (err) {
			toast(errorText(err), true);
		} finally {
			saving = false;
		}
	}

	async function back() {
		if (
			editing &&
			removed.length > 0 &&
			!(await confirmAction({ title: t.profile.followsDiscardTitle, okLabel: t.profile.followsDiscard, danger: true }))
		)
			return;
		closeView();
	}
</script>

<ViewFrame title={t.profile.followsTitle(displayName(pubkey))} onback={back}>
	{#snippet actions()}
		{#if isMe && !editing && ready && all.length > 0}
			<button type="button" class="btn" onclick={startEdit}>{t.profile.followsEdit}</button>
		{/if}
	{/snippet}
	{#snippet footer()}
		{#if editing}
			<div class="bar">
				<span class="n" aria-live="polite"
					>{removed.length
						? t.profile.followsCountChange(all.length, all.length - removed.length)
						: t.profile.followsCount(all.length)}</span
				>
				<button type="button" class="btn" disabled={saving} onclick={cancel}>{t.profile.followsCancel}</button>
				<button type="button" class="btn pri" disabled={saving || removed.length === 0 || followState.busy} onclick={save}
					>{saving ? t.common.saving : t.common.save}</button
				>
			</div>
		{/if}
	{/snippet}

	<div class="tools">
		<input
			id="{uid}-q"
			type="search"
			bind:value={query}
			oninput={() => (limit = PAGE)}
			placeholder={t.profile.followsFilterPlaceholder}
			aria-label={t.profile.followsFilterPlaceholder}
			autocomplete="off"
		/>
		<select bind:value={order} aria-label={t.profile.followsOrder}>
			<option value="newest">{t.profile.followsNewest}</option>
			<option value="oldest">{t.profile.followsOldest}</option>
		</select>
	</div>
	<p class="count">
		{t.profile.followsCount(all.length)}
	</p>

	{#if !ready && all.length === 0}
		<p class="msg">{t.profile.followsLoading}</p>
	{:else if !isMe && !event}
		<p class="msg">{t.profile.followsNotFound}</p>
	{:else if all.length === 0}
		<p class="msg">{t.profile.followsEmpty}</p>
	{:else if filtered.length === 0}
		<p class="msg">{t.profile.followsNoMatch}</p>
		<p class="note">{t.profile.followsFilterNote}</p>
	{:else}
		<ul class="users">
			{#each shown as pk (pk)}
				{@const name = displayName(pk)}
				{@const handle = profiles.get(pk)?.name}
				{@const pet = petnameOf(event, pk)}
				{@const gone = removed.includes(pk)}
				<li class:gone>
					<button type="button" class="who" onclick={() => openView({ type: 'profile', pubkey: pk })}>
						<Avatar pubkey={pk} size={36} />
						<span class="names">
							<b>{name}</b>
							{#if handle || pet}
								<small
									>{#if handle}@{handle}{/if}{#if handle && pet}{' · '}{/if}{#if pet}{t.profile.followsPetname(pet)}{/if}</small
								>
							{/if}
						</span>
					</button>
					{#if mutedPubkeys.has(pk)}
						<span class="chip" title={t.profile.muted}
							><Icon name="user-mute" size="1em" /><span class="visually-hidden">{t.profile.muted}</span></span
						>
					{/if}
					{#if isMe && editing}
						<button
							type="button"
							class="btn"
							aria-label={gone ? t.profile.followsRestoreLabel(name) : t.profile.followsRemoveLabel(name)}
							onclick={() => toggle(pk)}>{gone ? t.profile.followsRestore : t.profile.followsRemove}</button
						>
					{:else if !isMe && auth.pubkey && pk !== auth.pubkey}
						{@const on = session.follows.includes(pk)}
						<button
							type="button"
							class="btn"
							class:pri={!on}
							disabled={followState.busy || !session.ready}
							aria-label={on ? t.profile.followsUnfollowLabel(name) : t.profile.followsFollowLabel(name)}
							onclick={() => (on ? unfollowUser(pk) : followUser(pk))}
							>{on ? t.profile.following : t.profile.follow}</button
						>
					{/if}
				</li>
			{/each}
		</ul>
		{#if filtered.length > shown.length}
			<button type="button" class="btn more" onclick={() => (limit += PAGE)}
				>{t.profile.followsMore(filtered.length - shown.length)}</button
			>
		{/if}
	{/if}
</ViewFrame>

<style>
	.tools {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		padding: 0.75rem 1rem 0.25rem;
	}
	.tools input,
	.tools select {
		font: inherit;
		font-size: 1rem;
		padding: 0.4rem 0.6rem;
		border-radius: 8px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		min-width: 0;
	}
	.tools input {
		flex: 1 1 12em;
	}
	.count {
		margin: 0;
		padding: 0.25rem 1rem 0.5rem;
		font-size: 0.8rem;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	.msg {
		padding: 2rem 1rem;
		margin: 0;
		text-align: center;
		color: var(--muted);
	}
	.note {
		margin: 0;
		padding: 0 1rem;
		text-align: center;
		font-size: 0.8rem;
		color: var(--muted);
	}
	.users {
		list-style: none;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--border);
	}
	.users li {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.35rem 1rem;
		border-bottom: 1px solid var(--border);
	}
	.who {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.2rem;
		margin: -0.2rem;
		border: none;
		border-radius: 8px;
		background: none;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.who:hover {
		background: var(--surface-2);
	}
	.names {
		display: grid;
		min-width: 0;
		line-height: 1.35;
	}
	.names b,
	.names small {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.names small {
		font-size: 0.78rem;
		color: var(--muted);
	}
	li.gone .names b {
		text-decoration: line-through;
		color: var(--muted);
	}
	li.gone :global(.avatar),
	li.gone :global(img) {
		opacity: 0.4;
	}
	.chip {
		display: inline-flex;
		color: var(--muted);
		flex: none;
	}
	.btn {
		flex: none;
		font: inherit;
		font-size: 0.82rem;
		padding: 0.2rem 0.85rem;
		min-height: 32px;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		white-space: nowrap;
	}
	.btn.pri {
		border-color: var(--accent);
		background: var(--accent);
		color: var(--on-accent);
		font-weight: 600;
	}
	.btn:disabled {
		opacity: 0.5;
		cursor: default;
	}
	.more {
		display: block;
		margin: 1rem auto 2rem;
	}
	.bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		padding: 0.5rem 1rem;
	}
	.n {
		flex: 1;
		font-size: 0.85rem;
		font-variant-numeric: tabular-nums;
	}
</style>
