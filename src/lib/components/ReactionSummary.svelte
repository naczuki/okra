<script lang="ts">
	// 各ポストのリアクション：1タップでデフォルト、＋でピッカー、▽ でリアクション・リポストの一覧。
	// 件数は最初は出さず、▽ を開いたときだけ取りに行く（通信量と初期表示の軽さのため）
	import { deleteEvents, isDeleted } from '../nostr/deletions.svelte';
	import {
		fullyLoaded,
		groupReactions,
		loadReposts,
		react,
		reactionKey,
		reactions,
		reposts,
		sameReaction,
		trackMyReactions,
		trackReactions
	} from '../nostr/reactions.svelte';
	import { session } from '../nostr/session.svelte';
	import { mutedPubkeys } from '../nostr/mutes.svelte';
	import { repostReaction } from '../stores/reactionRepost';
	import Icon from './Icon.svelte';
	import type { NostrEvent } from '../nostr/types';
	import { confirmAction } from '../stores/confirm.svelte';
	import { clock, errorText, openPicker, relativeTime, toast } from '../stores/ui.svelte';
	import Avatar from './Avatar.svelte';
	import ReactionContent from './ReactionContent.svelte';
	import UserName from './UserName.svelte';

	let { event }: { event: NostrEvent } = $props();

	const key = $derived(reactionKey(event));
	const me = $derived(session.pubkey);

	// 自分のリアクションだけは先に調べる（1タップのボタンを「付けた」表示にする）
	$effect(() => {
		if (me) trackMyReactions(key, me);
	});

	let expanded = $state(false);
	let sending = $state(false);

	const list = $derived((reactions.get(key) ?? []).filter((e) => !isDeleted(e)));
	// 一覧と件数には、ミュートしているユーザーのものを出さない（自分のは 1 タップのボタン用に list に残す）
	const shownList = $derived(list.filter((e) => !mutedPubkeys.has(e.pubkey)));
	const groups = $derived(groupReactions(shownList));
	const repostList = $derived(
		(reposts.get(key) ?? []).filter((e) => !isDeleted(e) && !mutedPubkeys.has(e.pubkey))
	);
	const loaded = $derived(fullyLoaded.has(key));
	const defaultReaction = $derived(session.appSettings.defaultReaction);
	const myDefault = $derived(
		me ? list.filter((e) => e.pubkey === me && sameReaction(e, defaultReaction)) : []
	);

	function toggle(e: MouseEvent) {
		e.stopPropagation();
		expanded = !expanded;
		if (expanded) {
			trackReactions(key);
			void loadReposts(event);
		}
	}

	// 1タップでデフォルトのリアクション。付けてあれば取り消す
	async function sendDefault(e: MouseEvent) {
		e.stopPropagation();
		if (sending) return;
		if (myDefault.length > 0) {
			await undo(myDefault);
			return;
		}
		sending = true;
		try {
			await react(event, defaultReaction);
		} catch (err) {
			toast(errorText(err), true);
		} finally {
			sending = false;
		}
	}

	async function undo(targets: NostrEvent[]) {
		const ok = await confirmAction({
			title: 'リアクションを取り消しますか？',
			message: '削除要求（NIP-09）を送ります。リレーやほかのクライアントによっては残ることがあります。',
			okLabel: '取り消す',
			danger: true
		});
		if (!ok) return;
		sending = true;
		try {
			await deleteEvents(targets);
			toast('リアクションを取り消しました');
		} catch (err) {
			toast(errorText(err), true);
		} finally {
			sending = false;
		}
	}
</script>

<div class="summary">
	<span class="react-group" class:mine={myDefault.length > 0}>
		<button
			type="button"
			class="react"
			class:sent={myDefault.length > 0}
			aria-label={myDefault.length > 0 ? 'リアクションを取り消す' : 'デフォルトのリアクションを送る'}
			title={myDefault.length > 0 ? 'リアクションを取り消す' : 'デフォルトのリアクションを送る'}
			disabled={sending}
			onclick={sendDefault}
			><ReactionContent content={defaultReaction.content} emojiUrl={defaultReaction.emoji?.url} /></button
		><button
			type="button"
			class="pick"
			aria-label="ほかのリアクションを選ぶ"
			title="ほかのリアクションを選ぶ"
			onclick={(e) => {
				e.stopPropagation();
				openPicker(event);
			}}>＋</button
		>
	</span>
	<button
		type="button"
		class="toggle"
		aria-expanded={expanded}
		aria-label="リアクション・リポストの一覧"
		title="リアクション・リポストの一覧"
		onclick={toggle}>{expanded ? '△' : '▽'}</button
	>
</div>

{#if expanded}
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<div class="breakdown" onclick={(e) => e.stopPropagation()}>
		<section>
			<!-- 件数は読み込み終わってから出す（0件なら「0」） -->
			<h4>リアクション {loaded ? shownList.length : ''}</h4>
			{#if !loaded}
				<p class="muted">読み込み中…</p>
			{/if}
			<!-- 左の列に「絵文字＋数」、右の列に付けた人。2人目からは右の列にそろえて並べる -->
			<div class="groups">
				{#each groups as g (g.key)}
					<div class="group">
						<div class="group-head">
							<ReactionContent content={g.content} emojiUrl={g.emojiUrl} />
							<span class="n">{g.events.length}</span>
						</div>
						<ul>
							{#each g.events as r (r.id)}
								<li>
									<Avatar pubkey={r.pubkey} size={20} link />
									<UserName pubkey={r.pubkey} />
									{#if r.pubkey === me}
										<button type="button" class="small danger" disabled={sending} onclick={() => undo([r])}>
											取り消す
										</button>
									{:else if me}
										<span class="row-actions">
											<!-- リアクション（kind:7）そのもののリポスト -->
											<button
												type="button"
												class="small"
												aria-label="このリアクションをリポスト"
												title="このリアクションをリポスト"
												onclick={() => repostReaction(r)}><Icon name="repost" size={15} /></button
											>
											<!-- リアクション（kind:7）そのものへのリアクション -->
											<button
												type="button"
												class="small"
												aria-label="このリアクションにリアクション"
												title="このリアクションにリアクション"
												onclick={() => openPicker(r)}>☺︎＋</button
											>
										</span>
									{/if}
								</li>
							{/each}
						</ul>
					</div>
				{/each}
			</div>
		</section>
		<section>
			<h4>リポスト {reposts.has(key) ? repostList.length : ''}</h4>
			{#if !reposts.has(key)}
				<p class="muted">読み込み中…</p>
			{/if}
			<ul>
				{#each repostList as r (r.id)}
					<li>
						<Avatar pubkey={r.pubkey} size={20} link />
						<UserName pubkey={r.pubkey} />
						<time class="muted">{relativeTime(r.created_at, clock.now)}</time>
					</li>
				{/each}
			</ul>
		</section>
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
	button:disabled {
		opacity: 0.5;
	}
	.react-group {
		display: inline-flex;
		align-items: center;
		border: 1px solid var(--border);
		border-radius: 999px;
	}
	.react-group button {
		border: none;
		border-radius: 999px;
	}
	.react {
		padding-right: 0.25rem;
		filter: grayscale(0.6);
		opacity: 0.75;
	}
	.react.sent,
	.react:hover {
		filter: none;
		opacity: 1;
	}
	.react-group.mine {
		border-color: var(--accent);
	}
	.react :global(.custom-emoji) {
		height: 1.25em;
	}
	.pick {
		padding-left: 0.3rem;
	}
	.toggle {
		font-size: 0.8rem;
	}
	.breakdown {
		margin-top: 0.4rem;
		padding: 0.5rem 0.6rem;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface-2);
		display: grid;
		gap: 0.6rem;
		font-size: 0.9rem;
		width: 100%;
		/* 親（ポストの下のボタン列）の中で、ほかのボタンより後ろの行に出す */
		order: 1;
		flex-basis: 100%;
	}
	h4 {
		margin: 0 0 0.3rem;
		font-size: 0.85rem;
		color: var(--muted);
	}
	.groups {
		display: grid;
		grid-template-columns: minmax(2.8em, max-content) minmax(0, 1fr);
		column-gap: 0.6rem;
		row-gap: 0.45rem;
	}
	/* 絵文字の列の幅をすべてのグループでそろえる */
	.group {
		display: contents;
	}
	.group-head {
		display: flex;
		align-items: center;
		gap: 0.3rem;
		font-weight: 600;
		min-height: 28px;
		align-self: start;
		white-space: nowrap;
	}
	.group-head :global(.reaction-text) {
		max-width: 6em;
	}
	.group-head :global(.custom-emoji) {
		height: 1.4em;
	}
	.groups ul {
		margin: 0;
	}
	.groups li {
		min-height: 28px;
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
	li > :last-child:is(button, time, .row-actions) {
		margin-left: auto;
		flex: none;
	}
	.row-actions {
		display: inline-flex;
		gap: 0.25rem;
	}
	.small {
		font-size: 0.8rem;
		min-height: 28px;
		border-color: var(--border);
	}
	.small.danger {
		color: var(--danger);
		border-color: var(--danger);
	}
	.muted {
		color: var(--muted);
		margin: 0;
		font-size: 0.85rem;
	}
</style>
