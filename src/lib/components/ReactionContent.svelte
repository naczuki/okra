<script lang="ts">
	let { content, emojiUrl }: { content: string; emojiUrl?: string } = $props();
	const label = $derived(content === '+' || content === '' ? '👍' : content === '-' ? '👎' : content);
</script>

{#if emojiUrl}<img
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
