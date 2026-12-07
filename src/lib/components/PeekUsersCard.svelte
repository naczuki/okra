<script lang="ts">
	// フォローが0人のホームの上に出すカード：覗く TL で見かけたユーザーを、最新の投稿が新しい順に数人。
	// 多い順だと活発な常連さんで固まるので、顔ぶれが回る並びにした（件数は活発さの目安として出すだけ）
	import Avatar from './Avatar.svelte';
	import UserName from './UserName.svelte';
	import { displayName } from '../nostr/cache.svelte';
	import { followState } from '../nostr/follows.svelte';
	import { recentUsers } from '../nostr/peek';
	import { session } from '../nostr/session.svelte';
	import type { NostrEvent } from '../nostr/types';
	import { followUser, unfollowUser } from '../stores/follow';
	import { absoluteTime, clock } from '../stores/ui.svelte';
	import { t } from '../i18n';

	let { items, onfollow }: { items: NostrEvent[]; /** フォローを押したとき */ onfollow?: () => void } = $props();

	const PAGE = 3;
	let offset = $state(0);

	const users = $derived(recentUsers(items, new Set(session.pubkey ? [session.pubkey] : [])));
	const shown = $derived(users.slice(offset, offset + PAGE));

	function more() {
		offset = offset + PAGE < users.length ? offset + PAGE : 0;
	}
</script>

{#if users.length > 0}
	<section class="card" aria-labelledby="peek-card-title">
		<h2 id="peek-card-title">{t.peek.cardTitle}</h2>
		<p>{t.peek.cardText}</p>
		<ul aria-label={t.peek.cardListLabel}>
			{#each shown as u (u.pubkey)}
				{@const on = session.follows.includes(u.pubkey)}
				<li>
					<Avatar pubkey={u.pubkey} size={32} link />
					<span class="who">
						<UserName pubkey={u.pubkey} />
						<small>{t.peek.cardUserMeta(absoluteTime(u.latest, clock.now), u.count)}</small>
					</span>
					<button
						type="button"
						class="follow"
						class:on
						disabled={followState.busy || !session.ready}
						aria-label={on ? t.profile.followsUnfollowLabel(displayName(u.pubkey)) : t.profile.followsFollowLabel(displayName(u.pubkey))}
						onclick={() => {
							onfollow?.();
							if (on) void unfollowUser(u.pubkey);
							else void followUser(u.pubkey);
						}}
						>{#if on}✓ {t.profile.following}{:else}{t.profile.follow}{/if}</button
					>
				</li>
			{/each}
		</ul>
		{#if users.length > PAGE}
			<button type="button" class="more" onclick={more}>{t.peek.cardMore}</button>
		{/if}
	</section>
{/if}

<style>
	.card {
		margin: 0.75rem;
		padding: 0.8rem 0.9rem;
		border: 1px solid var(--border);
		border-radius: var(--r-m);
		background: var(--surface);
	}
	h2 {
		margin: 0;
		font-size: var(--fs-m);
	}
	p {
		margin: 0.2rem 0 0.5rem;
		color: var(--muted);
		font-size: var(--fs-s);
		line-height: 1.6;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.35rem 0;
	}
	.who {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		overflow-wrap: anywhere;
		font-weight: 600;
	}
	.who small {
		font-weight: 400;
		color: var(--muted);
		font-size: var(--fs-xs);
	}
	button {
		font: inherit;
		cursor: pointer;
		border-radius: 999px;
		min-height: 40px;
	}
	.follow {
		flex: none;
		padding: 0.3rem 0.9rem;
		font-size: var(--fs-s);
		font-weight: 700;
		border: 1px solid var(--accent);
		background: var(--accent);
		color: var(--on-accent);
	}
	/* フォロー中は色だけでなく「✓」と枠だけの形でも分ける */
	.follow.on {
		background: var(--surface);
		color: var(--text);
		border-color: var(--border-strong);
	}
	.follow:disabled {
		opacity: 0.6;
		cursor: default;
	}
	.more {
		width: 100%;
		margin-top: 0.4rem;
		padding: 0.4rem 1rem;
		border: 1px solid var(--accent);
		background: var(--surface);
		color: var(--accent);
		font-weight: 700;
	}
</style>
