<script lang="ts">
	// ログイン中に /nozoku を開いたとき：のぞく TL（「いまの日本語 Nostr」）を重ねて出す（2026-12-07 にユーザーと決めた案C）。
	// ログインしていない人に見せるものと同じ絞り込み・同じぼかし（紹介する前にどう見えるか確かめられるように）。リアクションなどはそのままできる
	import PeekTimeline from '../components/PeekTimeline.svelte';
	import { peekFeed } from '../nostr/feeds.svelte';
	import { copyPeekLink } from '../stores/okraLink';
	import ViewFrame from './ViewFrame.svelte';
	import { t } from '../i18n';
</script>

<ViewFrame title={t.peek.title} onrefresh={() => peekFeed.restart()}>
	{#snippet actions()}
		<button type="button" class="copy" onclick={copyPeekLink}>{t.peek.copyLink}</button>
	{/snippet}
	<PeekTimeline heading={false} />
</ViewFrame>

<style>
	.copy {
		border: 1.5px solid var(--accent);
		background: var(--surface);
		color: var(--accent);
		border-radius: 999px;
		padding: 0.25em 0.9em;
		font-weight: 700;
		font-size: var(--fs-s);
		white-space: nowrap;
	}
</style>
