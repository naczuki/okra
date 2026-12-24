<script lang="ts">
	// プロフィールの「その他」の「リストに追加」：自分のリスト（NIP-51 フォローセット kind:30000）を並べ、
	// 入っているものに印を付ける。押すと足す・外す（その場で保存する。足すときはそのリストの入れ方に合わせる）。
	// 一番下の「新しいリストを作る」で、このユーザーを入れたリストをその場で作る
	import {
		createFollowSet,
		followSetDecrypted,
		followSetEdit,
		followSetMembers,
		followSetMode,
		hasPrivateItems,
		decryptFollowSets,
		setInFollowSet
	} from '../nostr/followSets.svelte';
	import { session } from '../nostr/session.svelte';
	import { dTag, eventTitle } from '../nostr/tags';
	import type { NostrEvent } from '../nostr/types';
	import { errorText, toast } from '../stores/ui.svelte';
	import Avatar from './Avatar.svelte';
	import Icon from './Icon.svelte';
	import Sheet from './Sheet.svelte';
	import { t } from '../i18n';

	let { open = $bindable(false), pubkey, name }: { open?: boolean; pubkey: string; name: string } = $props();

	let creating = $state(false);
	let newTitle = $state('');
	let newMode = $state<'public' | 'private'>('public');
	$effect(() => {
		if (open) return;
		creating = false;
		newTitle = '';
		newMode = 'public';
	});

	function remember(saved: NostrEvent) {
		// 手元のリストを保存した版に置き換える（リストタブにもすぐ出る）
		const d = dTag(saved);
		session.followSets = [...session.followSets.filter((s) => dTag(s) !== d), saved];
		if (session.pubkey) decryptFollowSets(session.pubkey, session.followSets);
	}

	async function create() {
		const me = session.pubkey;
		if (!me || !newTitle.trim()) return;
		try {
			const saved = await createFollowSet(me, newTitle, newMode, [pubkey]);
			remember(saved);
			toast(t.lists.toastCreatedAndAdded(eventTitle(saved)));
			creating = false;
			newTitle = '';
		} catch (err) {
			toast(errorText(err), true);
		}
	}

	const sets = $derived(session.followSets.toSorted((a, b) => eventTitle(a).localeCompare(eventTitle(b), 'ja')));

	async function toggle(set: NostrEvent) {
		const include = !followSetMembers(set).includes(pubkey);
		try {
			const saved = await setInFollowSet(set, pubkey, include);
			remember(saved);
			toast(include ? t.lists.toastAddedTo(eventTitle(saved)) : t.lists.toastRemovedFrom(eventTitle(saved)));
		} catch (err) {
			toast(errorText(err), true);
		}
	}
</script>

<!-- 見出しは固定にして、ユーザーは中の1行に省略して出す（とても長い名前で見出しが画面を埋めないように。2026-12-01） -->
<Sheet bind:open title={t.lists.addTo}>
	<div class="target">
		<Avatar {pubkey} size={28} />
		<span class="target-name">{name}</span>
	</div>
	{#if sets.length === 0}
		<p class="note">{t.lists.none}</p>
	{/if}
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
						title={unknown ? t.lists.privateUnknown : undefined}
						onclick={() => toggle(set)}
					>
						<span class="box" class:on={inList}>{#if inList}<Icon name="check" size="0.9em" />{/if}</span>
						<span class="title">{eventTitle(set)}</span>
						{#if followSetMode(set) !== 'public'}<Icon name="lock" size="0.95em" />{/if}
						<span class="count">{followSetMembers(set).length}</span>
					</button>
				</li>
			{/each}
			<li>
				{#if creating}
					<form
						class="create"
						onsubmit={(e) => {
							e.preventDefault();
							void create();
						}}
					>
						<input type="text" bind:value={newTitle} maxlength="100" placeholder={t.lists.namePlaceholder} aria-label={t.lists.namePlaceholder} />
						<div class="seg" role="radiogroup" aria-label={t.lists.mode}>
							<button type="button" role="radio" aria-checked={newMode === 'public'} onclick={() => (newMode = 'public')}
								>{t.lists.public}</button
							>
							<button
								type="button"
								role="radio"
								aria-checked={newMode === 'private'}
								onclick={() => (newMode = 'private')}><Icon name="lock" size="0.95em" />{t.lists.private}</button
							>
						</div>
						<div class="foot">
							<span class="who">{t.lists.createWithUser}</span>
							<button type="button" class="btn" onclick={() => (creating = false)}>{t.lists.cancel}</button>
							<button type="submit" class="btn pri" disabled={!newTitle.trim() || followSetEdit.busy}>{t.lists.createOk}</button>
						</div>
					</form>
				{:else}
					<button type="button" class="row new" onclick={() => (creating = true)}
						><Icon name="plus" size="1em" /><span class="title">{t.lists.create}</span></button
					>
				{/if}
			</li>
		</ul>
</Sheet>

<style>
	.target {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin-bottom: 0.7rem;
		min-width: 0;
	}
	.target-name {
		flex: 1;
		min-width: 0;
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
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
		border-radius: var(--r-s);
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
	.row.new {
		border-style: dashed;
		color: var(--accent);
	}
	.create {
		display: grid;
		gap: 0.5rem;
		padding: 0.6rem 0.65rem;
		border: 1px solid var(--accent);
		border-radius: var(--r-s);
	}
	.create input {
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
	.foot {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.who {
		flex: 1;
		min-width: 0;
		color: var(--muted);
		font-size: 0.78rem;
		overflow-wrap: anywhere;
	}
	.btn {
		flex: none;
		font: inherit;
		font-size: 0.82rem;
		padding: 0.25rem 0.9rem;
		min-height: 32px;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
	}
	.btn.pri {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--on-accent);
	}
	.btn:disabled {
		opacity: 0.45;
		cursor: default;
	}
	.note {
		margin: 0 0 0.6rem;
		color: var(--muted);
		font-size: 0.8rem;
	}
</style>
