<script lang="ts">
	import { classify, NOTIFICATION_LABEL, type NotificationType } from '../nostr/notifications';
	import { reactionEmojiUrl } from '../nostr/tags';
	import { repostReaction } from '../stores/reactionRepost';
	import type { NostrEvent } from '../nostr/types';
	import { clock, fullTime, absoluteTime } from '../stores/ui.svelte';
	import Avatar from './Avatar.svelte';
	import EmbeddedNote from './EmbeddedNote.svelte';
	import Icon, { type IconName } from './Icon.svelte';
	import Note from './Note.svelte';
	import ReactionContent from './ReactionContent.svelte';
	import ReactionSummary from './ReactionSummary.svelte';
	import UserName from './UserName.svelte';
	import { requestZapVerification, zapVerdict } from '../nostr/zaps.svelte';

	let { event, me, inline = false }: { event: NostrEvent; me: string; inline?: boolean } = $props();

	// ザップは受領書を確かめてから出す（NIP-57 Appendix F。発行元が受け取り手の LNURL サーバーと違うものは出さない）
	$effect(() => {
		if (event.kind === 9735) requestZapVerification(event);
	});
	const verified = $derived(event.kind !== 9735 || zapVerdict(event) === 'ok');
	const info = $derived(verified ? classify(event, me) : undefined);
	const reactionEmoji = $derived(event.kind === 7 ? reactionEmojiUrl(event) : undefined);
	// 通知の種類ごとのアイコン（Icon.svelte）
	const icon: Record<NotificationType, IconName> = {
		reaction: 'smile',
		reply: 'reply',
		mention: 'at',
		repost: 'repost',
		quote: 'quote',
		zap: 'zap'
	};
</script>

{#if info}
	{#if info.type === 'reply' || info.type === 'mention' || info.type === 'quote'}
		<div class="wrap" class:inline>
			<div class="badge">
				<Icon name={icon[info.type]} size="1.15em" />
				{NOTIFICATION_LABEL[info.type]}
			</div>
			<Note {event} highlight={inline} />
		</div>
	{:else}
		<div class="row" class:inline>
			{#if info.type === 'reaction'}
				<!-- リアクションは種類のアイコンの代わりに、付けられた絵文字そのものを左の列に出す -->
				<span class="icon reaction"
					><ReactionContent content={event.content} emojiUrl={reactionEmoji} /></span
				>
			{:else}
				<span class="icon" aria-hidden="true"
					><Icon name={icon[info.type]} size="1.1em" /></span
				>
			{/if}
			<div class="main">
				<div class="line">
					<Avatar pubkey={info.actor} size={22} link />
					<UserName pubkey={info.actor} />
					<span class="what">
						{#if info.type === 'reaction'}
							がリアクション
						{:else if info.type === 'repost'}
							がリポスト
						{:else if info.type === 'zap'}
							が {info.sats !== undefined ? `${info.sats.toLocaleString()} sats` : ''} ザップ
						{/if}
					</span>
					<time title={fullTime(event.created_at)}>{absoluteTime(event.created_at, clock.now)}</time>
				</div>
				{#if info.comment}<p class="comment">{info.comment}</p>{/if}
				{#if info.targetId}
					<EmbeddedNote id={info.targetId} author={me} />
				{/if}
				{#if info.type === 'reaction'}
					<!-- リアクション（kind:7）そのものへのリアクションと、リアクションのリポスト -->
					<div class="react-to-reaction">
						<button
							type="button"
							class="repost-reaction"
							aria-label="このリアクションをリポスト"
							title="このリアクションをリポスト"
							onclick={() => repostReaction(event)}><Icon name="repost" /></button
						>
						<ReactionSummary {event} />
					</div>
				{/if}
			</div>
		</div>
	{/if}
{/if}

<style>
	.row {
		display: flex;
		gap: 0.6rem;
		padding: 0.6rem 1rem;
		border-bottom: 1px solid var(--border);
		font-size: 0.92rem;
	}
	.row.inline,
	.wrap.inline {
		background: var(--accent-soft);
	}
	.icon {
		min-width: 1.6rem;
		text-align: center;
		flex: none;
		color: var(--accent);
		font-size: 1.1rem;
	}
	/* 横長のカスタム絵文字・文字のリアクションでも、本文の列を押しやりすぎないようにする */
	.icon.reaction {
		max-width: 4.5rem;
		line-height: 1.6rem;
		color: var(--text);
	}
	.icon.reaction :global(.custom-emoji) {
		height: 1.6rem;
		max-width: 4.5rem;
		vertical-align: top;
	}
	.icon.reaction :global(.reaction-text) {
		max-width: 4.5rem;
		vertical-align: top;
	}
	.main {
		flex: 1;
		min-width: 0;
	}
	.line {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		min-width: 0;
		flex-wrap: wrap;
	}
	.what {
		color: var(--muted);
	}
	time {
		margin-left: auto;
		color: var(--muted);
		font-size: 0.8rem;
	}
	.comment {
		margin: 0.25rem 0 0;
		white-space: pre-wrap;
	}
	.badge {
		display: flex;
		align-items: center;
		gap: 0.3rem;
		padding: 0.4rem 1rem 0;
		font-size: 0.8rem;
		color: var(--accent);
		font-weight: 600;
	}
	.wrap :global(.note) {
		padding-top: 0.35rem;
	}
	.react-to-reaction {
		margin-top: 0.15rem;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.25rem;
	}
	.repost-reaction {
		display: inline-flex;
		align-items: center;
		font: inherit;
		background: none;
		border: 1px solid transparent;
		border-radius: 999px;
		padding: 0.15rem 0.55rem;
		min-height: 32px;
		cursor: pointer;
		color: var(--muted);
	}
	.repost-reaction:hover {
		background: var(--surface-2);
	}
</style>
