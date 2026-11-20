<script lang="ts">
	import { showCustomEmoji } from '../stores/settings.svelte';

	let { content, emojiUrl }: { content: string; emojiUrl?: string } = $props();
	// NIP-25：「+」と空は「いいね」。まとめたー（lumilumi 準拠）と同じく ⭐ で表示する
	const label = $derived(content === '+' || content === '' ? '⭐' : content === '-' ? '👎' : content);
</script>

{#if emojiUrl && showCustomEmoji()}<img
		class="custom-emoji"
		src={emojiUrl}
		alt={content}
		title={content}
		loading="lazy"
		referrerpolicy="no-referrer"
	/>{:else}<span class="reaction-text" title={content}>{label}</span>{/if}

<style>
	.reaction-text {
		display: inline-block;
		max-width: 8em;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		vertical-align: bottom;
	}
</style>
