<script lang="ts">
	import { eventCache, missingEvents, requestEvent } from '../nostr/cache.svelte';
	import type { NostrEvent } from '../nostr/types';
	import { openView } from '../stores/nav.svelte';
	import { clock, absoluteTime } from '../stores/ui.svelte';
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
</script>

{#if event?.kind === 30023 && !isDeleted(event)}
	<ArticleCard {event} compact {relays} />
{:else if event?.kind === 7 && !isDeleted(event) && !mutedPubkeys.has(event.pubkey)}
	<!-- リアクション（kind:7）の引用：誰が何でリアクションしたかと、その対象 -->
	<div class="embed reaction">
		<div class="head">
			<Avatar pubkey={event.pubkey} seenIn={event.id} size={20} link />
			<UserName pubkey={event.pubkey} seenIn={event.id} />
			<span class="muted what">が <ReactionContent
					content={event.content}
					emojiUrl={reactionEmoji?.url}
					emojiSet={reactionEmoji?.address}
					tappable
				/> でリアクション</span>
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
{:else}
<div
	class="embed"
	role="link"
	tabindex="0"
	onclick={(e) => {
		e.stopPropagation();
		openView({ type: 'thread', id, relays });
	}}
	onkeydown={(e) => {
		if (e.key === 'Enter') openView({ type: 'thread', id, relays });
	}}
>
	{#if event && isDeleted(event)}
		<span class="muted">削除された投稿です</span>
	{:else if event && mutedPubkeys.has(event.pubkey)}
		<span class="muted">ミュートしているユーザーの投稿です</span>
	{:else if event}
		<div class="head">
			<Avatar pubkey={event.pubkey} seenIn={event.id} size={20} link />
			<UserName pubkey={event.pubkey} seenIn={event.id} full />
			<time>{absoluteTime(event.created_at, clock.now)}</time>
		</div>
		<BridgeBadge {event} />
		<div class="body"><NoteContent {event} {depth} /></div>
		{#if event.kind === 1068}
			<!-- 投票（NIP-88）。選択肢は開いた先で -->
			<p class="poll-hint"><Icon name="poll" size="1em" /> 投票（選択肢 {parsePoll(event).options.length} 個）</p>
		{/if}
	{:else if missingEvents.has(id)}
		<span class="muted">投稿が見つかりませんでした</span>
	{:else}
		<span class="muted">投稿を読み込み中…</span>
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
