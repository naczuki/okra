<script lang="ts">
	import { classify, NOTIFICATION_LABEL, type NotificationType } from '../nostr/notifications';
	import { reactionEmoji as reactionEmojiOf } from '../nostr/tags';
	import { repostReaction } from '../stores/reactionRepost';
	import type { NostrEvent } from '../nostr/types';
	import { clock, fullTime, absoluteTime } from '../stores/ui.svelte';
	import Avatar from './Avatar.svelte';
	import BadgeAwardCard from './BadgeAwardCard.svelte';
	import EmbeddedNote from './EmbeddedNote.svelte';
	import EventMenu from './EventMenu.svelte';
	import Icon, { type IconName } from './Icon.svelte';
	import Note from './Note.svelte';
	import ReactionContent from './ReactionContent.svelte';
	import ReactionSummary from './ReactionSummary.svelte';
	import UserName from './UserName.svelte';
	import { requestZapVerification, zapVerdict } from '../nostr/zaps.svelte';
	import { reactionKey, repostedByMe } from '../nostr/reactions.svelte';
	import { eventCache } from '../nostr/cache.svelte';
	import { parsePoll, responseChoices } from '../nostr/poll';
	import { t } from '../i18n';

	let { event, me, inline = false }: { event: NostrEvent; me: string; inline?: boolean } = $props();

	// ザップは受領書を確かめてから出す（NIP-57 Appendix F。発行元が受け取り手の LNURL サーバーと違うものは出さない）
	$effect(() => {
		if (event.kind === 9735) requestZapVerification(event);
	});
	const verified = $derived(event.kind !== 9735 || zapVerdict(event) === 'ok');
	const info = $derived(verified ? classify(event, me) : undefined);
	const reactionEmoji = $derived(event.kind === 7 ? reactionEmojiOf(event) : undefined);
	// 自分がリポストしたリアクションは、リポストのボタンに色を付ける
	const reposted = $derived(event.kind === 7 && repostedByMe(reactionKey(event)));
	// 通知の種類ごとのアイコン（Icon.svelte）
	const icon: Record<NotificationType, IconName> = {
		reaction: 'okra',
		reply: 'reply',
		mention: 'at',
		repost: 'repost',
		quote: 'quote',
		zap: 'zap',
		badge: 'medal',
		vote: 'poll'
	};
	// 投票の回答：どれを選んだか（投票が手元にあれば）
	const voteChoice = $derived.by(() => {
		if (info?.type !== 'vote' || !info.targetId) return undefined;
		const poll = eventCache.get(info.targetId);
		if (!poll || poll.kind !== 1068) return undefined;
		const p = parsePoll(poll);
		const ids = responseChoices(p, event);
		const labels = ids.map((id) => p.options.find((o) => o.id === id)?.label ?? '').filter(Boolean);
		return labels.length > 0 ? labels.map((l) => `「${l}」`).join('') : undefined;
	});
</script>

{#if info}
	{#if info.type === 'reply' || info.type === 'mention' || info.type === 'quote'}
		<div class="wrap" class:inline>
			<!-- 種類はアイコンだけで出す（リポストなどの行と同じ左端の列。読み上げ用に「リプライ」などを残す） -->
			<div class="badge">
				<Icon name={icon[info.type]} size="1.1em" />
				<span class="visually-hidden">{NOTIFICATION_LABEL[info.type]}</span>
			</div>
			<Note {event} highlight={inline} />
		</div>
	{:else}
		<!-- 1件ずつのまとまりにする（読み上げで件の切れ目が分かるように。ふつうの投稿と同じ article） -->
		<article class="row" class:inline class:hang={info.type === 'reaction' || info.type === 'zap'}>
			{#if info.type === 'repost' || info.type === 'badge' || info.type === 'vote'}
				<span class="icon" aria-hidden="true"
					><Icon name={icon[info.type]} size="1.1em" /></span
				>
			{/if}
			<div class="main">
				<div class="line" class:one-line={info.type === 'zap'}>
					{#if info.type === 'reaction'}
						<!-- リアクションは種類のアイコンの代わりに、付けられた絵文字そのものを左端（アイコンの列の位置）から出す。
						     横長のものは縮めずにそのまま出し、名前の側を次の行に回す。画面の幅に収まらないときだけ縮める -->
						<span class="reaction"
							><ReactionContent
								content={event.content}
								emojiUrl={reactionEmoji?.url}
								emojiSet={reactionEmoji?.address}
								tappable
							/></span
						>
					{:else if info.type === 'zap'}
						<!-- zap は種類のアイコンの代わりに、⚡と金額（sats）を左端（アイコンの列の位置）から出す。
						     金額は横長の絵文字ほど長くならないので、次の行には回さず、名前の側を縮めて1行に並べる -->
						<span class="sats" aria-hidden="true"
							><Icon name="zap" size="1.1em" />{#if info.sats !== undefined}{info.sats.toLocaleString()}{/if}</span
						>
					{/if}
					<!-- アイコン・名前・時刻・その他は1行にまとめる（名前が長いときは名前を縮める） -->
					<span class="head">
						<span class="who">
							<Avatar pubkey={info.actor} seenIn={info.actor === event.pubkey ? event.id : undefined} size={22} link />
							<UserName pubkey={info.actor} seenIn={info.actor === event.pubkey ? event.id : undefined} />
							<!-- 「がリアクション」「がリポスト」「が ○ sats zap」は画面には出さない（左の絵文字・アイコン・金額で分かる）。読み上げ用に残す -->
							<span class="visually-hidden"
								>{info.type === 'reaction'
									? t.notification.reactedRead
									: info.type === 'repost'
										? t.notification.repostedRead
										: info.type === 'badge'
											? t.notification.badgeRead
											: info.type === 'vote'
												? t.notification.votedRead
											: t.notification.zapRead(info.sats?.toLocaleString())}</span
							>
						</span>
						<time title={fullTime(event.created_at)}>{absoluteTime(event.created_at, clock.now)}</time>
						<!-- リアクション・リポスト・zap（受領書）そのものの ID と JSON -->
						<EventMenu {event} size={16} />
					</span>
				</div>
				{#if info.comment}<p class="comment">{info.comment}</p>{/if}
				{#if voteChoice}<p class="comment">{t.notification.votedFor(voteChoice)}</p>{/if}
				{#if info.type === 'badge'}
					<BadgeAwardCard award={event} {me} />
				{/if}
				{#if info.targetId}
					<EmbeddedNote id={info.targetId} relays={info.targetRelays} author={me} />
				{/if}
				{#if info.type === 'reaction'}
					<!-- リアクション（kind:7）そのものへのリアクションと、リアクションのリポスト -->
					<div class="react-to-reaction">
						<button
							type="button"
							class="repost-reaction"
							class:reposted
							aria-label={reposted ? t.note.repostThisReactionDone : t.note.repostThisReaction}
							title={reposted ? t.note.repostThisReactionDone : t.note.repostThisReaction}
							onclick={() => repostReaction(event)}><Icon name="repost" /></button
						>
						<ReactionSummary {event} />
					</div>
				{/if}
			</div>
		</article>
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
		width: 1.6rem;
		text-align: center;
		flex: none;
		color: var(--accent);
		font-size: 1.1rem;
	}
	.main {
		flex: 1;
		min-width: 0;
	}
	/* リアクション・zap の行はアイコンの列を置かず、その幅（1.6rem）と間隔（0.6rem）の分だけ本文を字下げする。
	   引用・ボタンの位置はほかの通知と同じになる */
	.row.hang .main {
		padding-left: 2.2rem;
	}
	/* 字下げした所まではみ出して、アイコンの列の位置から出す。
	   幅は付けられたもの（zap は⚡と金額）そのまま（正方形なら列の幅と同じ）。画面の幅に収まらないときだけ縮める */
	.reaction,
	.sats {
		display: inline-flex;
		justify-content: center;
		align-items: center;
		margin-left: -2.2rem;
		margin-right: 0.25rem;
		min-width: 1.6rem;
		max-width: calc(100% + 2.2rem);
		font-size: 1.1rem;
		line-height: 1.6rem;
		color: var(--text);
	}
	.reaction :global(.custom-emoji) {
		height: 1.6rem;
		max-width: 100%;
		vertical-align: top;
	}
	.reaction :global(.reaction-text) {
		min-width: 0;
		max-width: 100%;
		white-space: normal;
		overflow-wrap: anywhere;
	}
	/* zap の金額。リアクション・リポスト・引用・zap の一覧（ReactionSummary）の金額と同じ見た目 */
	.sats {
		flex: none;
		gap: 0.1rem;
		font-size: 1rem;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		color: var(--warn-text);
	}
	.line {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		min-width: 0;
		flex-wrap: wrap;
	}
	.line.one-line {
		flex-wrap: nowrap;
	}
	/* アイコン・名前・時刻・その他の1行。横長のリアクションの横に収まらないときは、
	   まとめて次の行に回る。名前がとても長くても、幅は行いっぱいまでとして扱い（名前を縮める）、
	   正方形のリアクションの横には並ぶようにする。ぴったり 100% だと、ぶら下げたリアクションの幅と
	   間隔の足し算（差し引き 0）の丸めで次の行に回ることがあるので、1px だけ残す */
	.head {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		flex: 1 1 auto;
		min-width: 0;
		max-width: calc(100% - 1px);
	}
	/* 幅が足りないときは名前を縮める */
	.who {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		min-width: 0;
	}
	time {
		margin-left: auto;
		flex: none;
		white-space: nowrap;
		color: var(--muted);
		font-size: 0.8rem;
	}
	.comment {
		margin: 0.25rem 0 0;
		white-space: pre-wrap;
	}
	/* 種類のアイコン。リポスト・リアクション・zap の行の左端の列（.icon）と同じ位置・大きさにそろえる */
	.badge {
		display: flex;
		justify-content: center;
		width: 1.6rem;
		margin: 0 1rem;
		padding-top: 0.45rem;
		font-size: 1.1rem;
		line-height: 1;
		color: var(--accent);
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
	/* 自分がリポストしたリアクション */
	.repost-reaction.reposted {
		color: var(--accent);
		border-color: var(--accent);
	}
</style>
