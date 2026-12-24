<script lang="ts">
	// リストタブの「リストを編集」「新しいリスト」のシート（NIP-51 フォローセット kind:30000）。
	// 名前・入れ方（公開／非公開。リストごと）・リスト内のユーザーの外す／戻す・ユーザーを追加を手元で変え、「保存」でまとめて保存する。
	// 編集のときは「削除」もここから（シートの中で確かめる）
	import { displayName, profiles, requestProfile } from '../nostr/cache.svelte';
	import { searchMentions, type MentionCandidate } from '../nostr/compose';
	import {
		createFollowSet,
		decryptFollowSets,
		deleteFollowSet,
		editFollowSet,
		followSetDecrypted,
		followSetEdit,
		followSetError,
		followSetMembers,
		followSetMode
	} from '../nostr/followSets.svelte';
	import type { FollowSetChange } from '../nostr/followSetEdit';
	import { parseInput } from '../nostr/links';
	import { parseNip05 } from '../nostr/nip05';
	import { lookupNip05 } from '../nostr/nip05.svelte';
	import { mutedPubkeys } from '../nostr/mutes.svelte';
	import { session } from '../nostr/session.svelte';
	import { dTag, eventTitle } from '../nostr/tags';
	import type { NostrEvent } from '../nostr/types';
	import { requestFollowProfiles } from '../stores/composer.svelte';
	import { settings } from '../stores/settings.svelte';
	import { errorText, toast } from '../stores/ui.svelte';
	import Avatar from './Avatar.svelte';
	import Icon from './Icon.svelte';
	import Sheet from './Sheet.svelte';
	import { t } from '../i18n';

	let {
		open = $bindable(false),
		set
	}: {
		open?: boolean;
		/** 編集するリスト。無ければ新しいリストを作る */
		set?: NostrEvent;
	} = $props();

	const uid = $props.id();

	let title = $state('');
	/** 選んだ入れ方。混在のリストで、まだ選んでいなければ undefined */
	let mode = $state<'public' | 'private' | undefined>('public');
	let initialMode: 'public' | 'private' | undefined = 'public';
	let removed = $state<string[]>([]);
	let added = $state<string[]>([]);
	let query = $state('');
	let looking = $state(false);
	let confirmDelete = $state(false);
	let startedFor: string | undefined = undefined;

	const decrypted = $derived(!set || followSetDecrypted(set));
	const decryptError = $derived(set ? followSetError(set) : undefined);
	const members = $derived(set ? followSetMembers(set) : []);
	const mixed = $derived(!!set && followSetMode(set) === 'mixed');

	// 開いたとき（開いたままリストが変わったとき）に、手元の変更を今のリストから始め直す
	$effect(() => {
		const key = open ? (set ? `${set.id}:${decrypted ? 1 : 0}` : 'new') : undefined;
		if (key === startedFor) return;
		startedFor = key;
		if (!open) return;
		title = set ? eventTitle(set) : '';
		const m = set ? followSetMode(set) : 'public';
		initialMode = m === 'mixed' ? undefined : m;
		mode = initialMode;
		removed = [];
		added = [];
		query = '';
		confirmDelete = false;
	});

	$effect(() => {
		if (open) for (const pk of [...members, ...added]) requestProfile(pk);
	});

	const count = $derived(members.filter((pk) => !removed.includes(pk)).length + added.length);
	const present = $derived(new Set([...members, ...added]));

	/**
	 * 探す欄の候補：フォロー中の人を先に、ほかに手元にプロフィールがある人。自分・ミュート中・もう入っている人は除く。
	 * 表示名で探せるよう、欄に入ったときフォロー中の人のプロフィールを取りに行く（リプライのメンション候補と同じ）
	 */
	const candidates = $derived.by((): MentionCandidate[] => {
		const q = query.trim();
		if (!q) return [];
		const target = parseInput(q);
		if (target) {
			const pk = target.type === 'profile' ? target.pubkey : target.type === 'hex' ? target.hex : undefined;
			return pk && !present.has(pk) ? [candidateOf(pk, 0)] : [];
		}
		const out: MentionCandidate[] = [];
		const seen = new Set<string>();
		const push = (pk: string, rank: number) => {
			if (seen.has(pk) || pk === session.pubkey || mutedPubkeys.has(pk) || present.has(pk)) return;
			seen.add(pk);
			out.push(candidateOf(pk, rank));
		};
		for (const pk of session.follows) push(pk, 0);
		for (const pk of profiles.keys()) push(pk, 1);
		// 候補に「@名前」と出るので、@ を付けて打っても名前で探す（全角の ＠ も）
		return searchMentions(out, q.replace(/^[@＠]+/, ''), 8);
	});
	const nip05Query = $derived(query.includes('@') || query.includes('.') ? parseNip05(query) : undefined);

	function candidateOf(pubkey: string, rank: number): MentionCandidate {
		const p = profiles.get(pubkey);
		return { pubkey, displayName: p?.display_name ?? '', name: p?.name ?? '', nip05: p?.nip05 ?? '', rank };
	}

	function add(pk: string) {
		if (removed.includes(pk)) removed = removed.filter((x) => x !== pk);
		else if (!present.has(pk)) added = [...added, pk];
		query = '';
	}

	async function findNip05() {
		if (!nip05Query) return;
		looking = true;
		try {
			const pk = await lookupNip05(query);
			if (!pk) toast(t.lists.toastNip05NotFound(nip05Query.display), true);
			else if (present.has(pk) && !removed.includes(pk)) toast(t.lists.toastAlreadyIn);
			else add(pk);
		} finally {
			looking = false;
		}
	}

	const dirty = $derived(
		!set ||
			title.trim() !== eventTitle(set) ||
			mode !== initialMode ||
			removed.length > 0 ||
			added.length > 0
	);
	const canSave = $derived(!!title.trim() && dirty && decrypted && !followSetEdit.busy && !looking);

	function remember(saved: NostrEvent) {
		const d = dTag(saved);
		session.followSets = [...session.followSets.filter((s) => dTag(s) !== d), saved];
		if (session.pubkey) decryptFollowSets(session.pubkey, session.followSets);
	}

	async function save() {
		const me = session.pubkey;
		if (!me || !canSave) return;
		try {
			if (!set) {
				const saved = await createFollowSet(me, title, mode ?? 'public', added);
				remember(saved);
				settings.selectedList = dTag(saved);
				toast(t.lists.toastCreated(eventTitle(saved)));
			} else {
				const change: FollowSetChange = { add: added, remove: removed };
				if (title.trim() !== eventTitle(set)) change.title = title;
				if (mode && mode !== initialMode) change.mode = mode;
				const saved = await editFollowSet(set, change);
				remember(saved);
				toast(t.lists.toastSaved(eventTitle(saved)));
			}
			open = false;
		} catch (err) {
			toast(errorText(err), true);
		}
	}

	async function remove() {
		if (!set) return;
		try {
			await deleteFollowSet(set);
			const d = dTag(set);
			session.followSets = session.followSets.filter((s) => dTag(s) !== d);
			toast(t.lists.toastDeleted);
			open = false;
		} catch (err) {
			toast(errorText(err), true);
		}
	}
</script>

{#snippet person(pk: string)}
	<Avatar pubkey={pk} size={30} />
	<span class="who">
		<b>{displayName(pk)}</b>
		{#if profiles.get(pk)?.name}<small>@{profiles.get(pk)?.name}</small>{/if}
	</span>
{/snippet}

<Sheet bind:open title={set ? t.lists.edit : t.lists.new}>
	{#if confirmDelete && set}
		<div class="warn" role="alert">
			<!-- 文面は投稿・記事の削除（Note・ArticleActions）とそろえる（2026-12-01 にユーザーと決めた） -->
			<b>{t.lists.confirmDeleteTitle}</b>
			<span>{t.common.deleteRequestMessage}</span>
		</div>
		<div class="foot">
			<span class="sp"></span>
			<button type="button" class="btn" onclick={() => (confirmDelete = false)}>{t.lists.cancel}</button>
			<button type="button" class="btn danger fill" disabled={followSetEdit.busy} onclick={remove}>{t.lists.deleteOk}</button>
		</div>
	{:else}
		<div class="form">
			<label class="field">
				<span>{t.lists.name}</span>
				<input type="text" bind:value={title} maxlength="100" placeholder={t.lists.namePlaceholder} />
			</label>

			<div class="field">
				<span id="{uid}-mode">{t.lists.mode}</span>
				<div class="seg" role="radiogroup" aria-labelledby="{uid}-mode">
					<button type="button" role="radio" aria-checked={mode === 'public'} onclick={() => (mode = 'public')}
						>{t.lists.public}</button
					>
					<button type="button" role="radio" aria-checked={mode === 'private'} onclick={() => (mode = 'private')}
						><Icon name="lock" size="0.95em" />{t.lists.private}</button
					>
				</div>
				{#if mixed && !mode}
					<small>{t.lists.modeMixed}</small>
				{:else if mode === 'private'}
					<small>{t.lists.modePrivateHint}</small>
				{/if}
			</div>

			{#if !decrypted}
				<p class="note">
					{decryptError
						? t.lists.privateUnreadable(decryptError)
						: t.lists.privateMembersLoading}
				</p>
			{:else}
				<div class="sub">
					<span>{t.lists.members}</span>
					<small>{set ? t.lists.memberCountChange(members.length, count) : t.lists.memberCount(count)}</small>
				</div>
				{#if members.length + added.length === 0}
					<p class="note">{t.lists.noMembers}</p>
				{:else}
					<ul class="members">
						{#each members as pk (pk)}
							{@const gone = removed.includes(pk)}
							<li class:gone>
								{@render person(pk)}
								{#if gone}
									<button type="button" class="btn" onclick={() => (removed = removed.filter((x) => x !== pk))}
										>{t.lists.restore}</button
									>
								{:else}
									<button type="button" class="btn" onclick={() => (removed = [...removed, pk])}>{t.lists.remove}</button>
								{/if}
							</li>
						{/each}
						{#each added as pk (pk)}
							<li class="new">
								{@render person(pk)}
								<span class="chip">{t.lists.added}</span>
								<button type="button" class="btn" onclick={() => (added = added.filter((x) => x !== pk))}>{t.lists.remove}</button>
							</li>
						{/each}
					</ul>
				{/if}

				<label class="field">
					<span class="sub">{t.lists.addUser}</span>
					<input
						type="search"
						bind:value={query}
						placeholder={t.lists.searchPlaceholder}
						autocomplete="off"
						onfocus={requestFollowProfiles}
						onkeydown={(e) => {
							if (e.key !== 'Enter' || e.isComposing) return;
							e.preventDefault();
							if (candidates[0]) add(candidates[0].pubkey);
							else void findNip05();
						}}
					/>
				</label>
				{#if candidates.length > 0 || nip05Query}
					<ul class="members cands">
						{#each candidates as c (c.pubkey)}
							<li>
								{@render person(c.pubkey)}
								<button type="button" class="btn pri" onclick={() => add(c.pubkey)}>{t.lists.add}</button>
							</li>
						{/each}
						{#if nip05Query}
							<li>
								<span class="who"><b>{nip05Query.display}</b><small>{t.lists.nip05Search}</small></span>
								<button type="button" class="btn pri" disabled={looking} onclick={findNip05}
									>{looking ? t.lists.finding : t.lists.find}</button
								>
							</li>
						{/if}
					</ul>
				{/if}
			{/if}

			<div class="foot">
				{#if set}
					<button type="button" class="btn danger" onclick={() => (confirmDelete = true)}
						><Icon name="trash" size="1em" />{t.lists.delete}</button
					>
				{/if}
				<span class="sp"></span>
				<button type="button" class="btn pri lg" disabled={!canSave} onclick={save}
					>{followSetEdit.busy ? t.common.saving : set ? t.common.save : t.lists.createOk}</button
				>
			</div>
		</div>
	{/if}
</Sheet>

<style>
	.form {
		display: grid;
		gap: 0.75rem;
	}
	.field {
		display: grid;
		gap: 0.3rem;
		font-size: 0.82rem;
		color: var(--muted);
	}
	.field small {
		font-size: 0.75rem;
		line-height: 1.5;
	}
	input {
		font: inherit;
		font-size: 0.95rem;
		padding: 0.45rem 0.6rem;
		border-radius: var(--r-s);
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		min-width: 0;
	}
	.seg {
		display: inline-flex;
		width: fit-content;
		border: 1px solid var(--border-strong);
		border-radius: var(--r-s);
		overflow: hidden;
	}
	.seg button {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		font: inherit;
		font-size: 0.85rem;
		padding: 0.3rem 0.9rem;
		min-height: 34px;
		border: none;
		background: var(--surface);
		color: var(--muted);
		cursor: pointer;
	}
	.seg button + button {
		border-left: 1px solid var(--border-strong);
	}
	.seg button[aria-checked='true'] {
		background: var(--accent);
		color: var(--on-accent);
		font-weight: 600;
	}
	.sub {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		font-size: 0.85rem;
		font-weight: 600;
		color: var(--text);
	}
	.sub small {
		font-weight: 400;
		color: var(--muted);
	}
	.members {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.3rem;
	}
	.members li {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.3rem 0.45rem;
		border: 1px solid var(--border);
		border-radius: var(--r-s);
		font-size: 0.88rem;
	}
	.members li.gone .who b {
		text-decoration: line-through;
		color: var(--muted);
	}
	.members li.gone :global(.avatar),
	.members li.gone :global(img) {
		opacity: 0.4;
	}
	.members li.new {
		border-color: var(--accent);
		background: var(--accent-soft);
	}
	.cands {
		padding: 0.3rem;
		border: 1px solid var(--border);
		border-radius: var(--r-s);
		background: var(--surface-2);
	}
	.cands li {
		border: none;
		background: var(--surface);
	}
	.who {
		flex: 1;
		min-width: 0;
		display: grid;
		line-height: 1.35;
	}
	.who b {
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.who small {
		color: var(--muted);
		font-size: 0.75rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.chip {
		flex: none;
		font-size: 0.7rem;
		padding: 0 0.45rem;
		border-radius: 999px;
		background: var(--accent);
		color: var(--on-accent);
	}
	.btn {
		flex: none;
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		font: inherit;
		font-size: 0.8rem;
		padding: 0.25rem 0.8rem;
		min-height: 32px;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		white-space: nowrap;
	}
	.btn:disabled {
		opacity: 0.45;
		cursor: default;
	}
	.btn.pri {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--on-accent);
	}
	.btn.lg {
		font-size: 0.9rem;
		padding: 0.35rem 1.2rem;
	}
	.btn.danger {
		color: var(--danger);
		border-color: var(--danger);
	}
	.btn.danger.fill {
		background: var(--danger);
		color: var(--surface);
	}
	.foot {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding-top: 0.25rem;
	}
	.foot .sp {
		flex: 1;
	}
	.note {
		margin: 0;
		color: var(--muted);
		font-size: 0.8rem;
	}
	.warn {
		display: grid;
		gap: 0.3rem;
		padding: 0.6rem 0.7rem;
		border: 1px solid var(--danger);
		border-radius: var(--r-s);
		font-size: 0.85rem;
		margin-bottom: 0.75rem;
	}
</style>
