<script lang="ts">
	// リアクション（kind:7）・リポスト（kind:6／16）そのものへのリポストとリアクションのボタン。
	// 「誰がリアクション・リポストしたか」の行の右（「その他」の左）に出す。通知・リアクションのカード・リポストのどれも同じ場所。
	// 下に出る対象の投稿のボタン（枠なし）と取り違えないように、枠を付けて小さくする。
	// 自分が付けたものには出さない（取り消しは「その他」や「取り消す」から）
	import { reactionKey, repostedByMe } from '../nostr/reactions.svelte';
	import type { NostrEvent } from '../nostr/types';
	import { repostReaction } from '../stores/reactionRepost';
	import { session } from '../nostr/session.svelte';
	import Icon from './Icon.svelte';
	import ReactionSummary from './ReactionSummary.svelte';
	import { t } from '../i18n';

	let { event }: { event: NostrEvent } = $props();

	const me = $derived(session.pubkey);
	const reposted = $derived(!!me && repostedByMe(reactionKey(event)));
	const label = $derived(
		event.kind === 7
			? reposted
				? t.note.repostThisReactionDone
				: t.note.repostThisReaction
			: reposted
				? t.note.repostThisRepostDone
				: t.note.repostThisRepost
	);
</script>

{#if me && event.pubkey !== me}
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<span class="activity-actions" onclick={(e) => e.stopPropagation()}>
		<button
			type="button"
			class="repost"
			class:reposted
			aria-label={label}
			title={label}
			onclick={() => repostReaction(event)}><Icon name="repost" size={15} /></button
		>
		<ReactionSummary {event} part="buttons" />
	</span>
{/if}

<style>
	.activity-actions {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		flex: none;
		font-size: 0.85rem;
	}
	.repost {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		font: inherit;
		color: var(--muted);
		background: none;
		border: 1px solid var(--border);
		border-radius: 999px;
		min-width: 28px;
		min-height: 28px;
		padding: 0 0.4rem;
		cursor: pointer;
	}
	.repost:hover {
		background: var(--surface-2);
	}
	/* リポスト済み：色に加えて、枠を太くして形でも分かるようにする */
	.repost.reposted {
		color: var(--accent);
		border-color: var(--accent);
		box-shadow: inset 0 0 0 1px var(--accent);
	}
	/* リアクションのボタン（ReactionSummary。もとから枠つき）も同じ高さにそろえる */
	.activity-actions :global(.react-group button) {
		min-height: 26px;
		padding: 0 0.4rem;
	}
</style>
