<script lang="ts">
	import { eventCache, missingEvents, requestEvent } from '../nostr/cache.svelte';
	import type { NostrEvent } from '../nostr/types';
	import { openView } from '../stores/nav.svelte';
	import { clock, absoluteTime, fullTime } from '../stores/ui.svelte';
	import Avatar from './Avatar.svelte';
	import NoteContent from './NoteContent.svelte';
	import ArticleCard from './ArticleCard.svelte';
	import { isDeleted } from '../nostr/deletions.svelte';
	import { mutedPubkeys } from '../nostr/mutes.svelte';
	import UserName from './UserName.svelte';
	import BridgeBadge from './BridgeBadge.svelte';
	import ReactionContent from './ReactionContent.svelte';
	import ReactionTarget from './ReactionTarget.svelte';
	import { reactionEmoji as reactionEmojiOf } from '../nostr/tags';
	import { parsePoll } from '../nostr/poll';
	import Icon from './Icon.svelte';
	import ZapCard from './ZapCard.svelte';
	import ChannelCard from './ChannelCard.svelte';
	import { t } from '../i18n';

	let {
		id,
		relays = [],
		author,
		depth = 1,
		event: given
	}: { id: string; relays?: string[]; author?: string; depth?: number; event?: NostrEvent } =
		$props();

	$effect(() => {
		if (!given) requestEvent(id, relays, author);
	});
	const event = $derived(given ?? eventCache.get(id));
	const reactionEmoji = $derived(event?.kind === 7 ? reactionEmojiOf(event) : undefined);
	/** 中身（名前・本文）を出しているか。出していないとき（読み込み中・削除・ミュートなど）は、枠全体を1つのリンクにする */
	const shown = $derived(!!event && !isDeleted(event) && !mutedPubkeys.has(event.pubkey));

	function openThread() {
		openView({ type: 'thread', id, relays });
	}

	/** 押しても投稿を開かない所：それぞれの動きがあるもの（Note と同じ） */
	const OWN_ACTION =
		'a, button, input, textarea, select, label, summary, video, audio, iframe, [role="button"], [role="link"], [tabindex], [popover], dialog, footer';

	// 中身を出しているときは、枠の中に名前・本文のボタンやリンクがあるので、枠をリンクにはしない（押せるものの入れ子になるため）。
	// ボタンやリンクではない所を押したら開き、キーボードでは時刻のボタンで開く（Note と同じ）
	function onEmbedClick(e: MouseEvent) {
		if (e.defaultPrevented) return;
		if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
		const target = e.target;
		if (!(target instanceof Element)) return;
		const hit = target.closest(OWN_ACTION);
		if (hit && (e.currentTarget as Element).contains(hit)) return;
		// 外側の投稿（引用した投稿）のスレッドは開かない
		e.stopPropagation();
		if (window.getSelection()?.toString()) return;
		openThread();
	}
</script>

{#if event?.kind === 30023 && !isDeleted(event)}
	<ArticleCard {event} compact {relays} />
{:else if event?.kind === 7 && !isDeleted(event) && !mutedPubkeys.has(event.pubkey)}
	<!-- リアクション（kind:7）の引用：誰が何でリアクションしたかと、その対象 -->
	<div class="embed reaction">
		<div class="head">
			<Avatar pubkey={event.pubkey} seenIn={event.id} size={20} link />
			<UserName pubkey={event.pubkey} seenIn={event.id} />
			<span class="muted what">{t.note.embedReactedBefore} <ReactionContent
					content={event.content}
					emojiUrl={reactionEmoji?.url}
					emojiSet={reactionEmoji?.address}
					tappable
				/> {t.note.embedReactedAfter}</span>
			<time>{absoluteTime(event.created_at, clock.now)}</time>
		</div>
		{#if depth < 2}
			<ReactionTarget {event} depth={depth + 1} />
		{/if}
	</div>
{:else if event?.kind === 9735 || event?.kind === 9734}
	<!-- zap の受領書（kind:9735）・ザップリクエスト（kind:9734）の引用：⚡金額 送った人 → 受け取った人、コメント、zap された投稿。
	     受領書の作者はウォレットのサーバーなので、作者の名前では出さない -->
	<div class="embed zap"><ZapCard {event} {depth} /></div>
{:else if (event?.kind === 40 || event?.kind === 41) && shown}
	<!-- チャンネル（NIP-28）の作成・情報の更新の引用：中身の JSON ではなく、チャンネルの画像・名前・説明のカード -->
	<ChannelCard {event} {relays} />
{:else if shown && event}
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (キーボードでは時刻のボタンで開く) -->
	<div class="embed" onclick={onEmbedClick}>
		<div class="head">
			<Avatar pubkey={event.pubkey} seenIn={event.id} size={20} link />
			<UserName pubkey={event.pubkey} seenIn={event.id} full />
			<button type="button" class="time" title={fullTime(event.created_at)} onclick={openThread}
				>{absoluteTime(event.created_at, clock.now)}</button
			>
		</div>
		<BridgeBadge {event} />
		<div class="body"><NoteContent {event} {depth} /></div>
		{#if event.kind === 1068}
			<!-- 投票（NIP-88）。選択肢は開いた先で -->
			<p class="poll-hint"><Icon name="poll" size="1em" /> {t.note.pollHint(parsePoll(event).options.length)}</p>
		{/if}
	</div>
{:else}
<div
	class="embed"
	role="link"
	tabindex="0"
	onclick={(e) => {
		e.stopPropagation();
		openThread();
	}}
	onkeydown={(e) => {
		if (e.key === 'Enter') openThread();
	}}
>
	{#if event && isDeleted(event)}
		<span class="muted">{t.note.deleted}</span>
	{:else if event && mutedPubkeys.has(event.pubkey)}
		<span class="muted">{t.note.muted}</span>
	{:else if missingEvents.has(id)}
		<span class="muted">{t.note.notFound}</span>
	{:else}
		<span class="muted">{t.note.loading}</span>
	{/if}
</div>
{/if}

<style>
	.embed {
		display: block;
		margin: 0.4rem 0;
		padding: 0.5rem 0.65rem;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface-2);
		cursor: pointer;
		white-space: normal;
		font-size: 0.92em;
	}
	.poll-hint {
		margin: 0.25rem 0 0;
		color: var(--muted);
		font-size: 0.85em;
	}
	.head {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		min-width: 0;
		margin-bottom: 0.2rem;
	}
	time {
		color: var(--muted);
		font-size: 0.8em;
		margin-left: auto;
		flex: none;
	}
	.time {
		all: unset;
		margin-left: auto;
		flex: none;
		color: var(--muted);
		font-size: 0.8em;
		font-variant-numeric: tabular-nums;
		cursor: pointer;
	}
	.time:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	/* 引用先は高さで切らず全部出す（横にはみ出すものだけ隠す） */
	.body {
		overflow: hidden;
	}
	.muted {
		color: var(--muted);
	}
	.reaction,
	.zap {
		cursor: default;
	}
	.what {
		white-space: nowrap;
	}
</style>
