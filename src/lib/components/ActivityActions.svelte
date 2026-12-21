<script lang="ts">
	// リアクション（kind:7）・リポスト（kind:6／16）そのものへのリポストとリアクションのボタン。
	// 「誰がリアクション・リポストしたか」の行の右（「その他」の左）に出す。通知・リアクションのカード・リポストのどれも同じ場所。
	// 下に出る対象の投稿のボタン（枠なし）と取り違えないように、枠を付けて小さくする。
	// リポストのボタンは押すとリポスト・引用のメニュー（ActivityRepostMenu）。
	// 自分が付けたものには出さない（取り消しは「その他」や「取り消す」から）
	import type { NostrEvent } from '../nostr/types';
	import { session } from '../nostr/session.svelte';
	import ActivityRepostMenu from './ActivityRepostMenu.svelte';
	import ReactionSummary from './ReactionSummary.svelte';

	let { event }: { event: NostrEvent } = $props();

	const me = $derived(session.pubkey);
</script>

{#if me && event.pubkey !== me}
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<span class="activity-actions" onclick={(e) => e.stopPropagation()}>
		<ActivityRepostMenu {event} />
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
	/* リアクションのボタン（ReactionSummary。もとから枠つき）も同じ高さにそろえる */
	.activity-actions :global(.react-group button) {
		min-height: 26px;
		padding: 0 0.4rem;
	}
</style>
