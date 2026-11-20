<script lang="ts">
	import { showCustomEmoji } from '../stores/settings.svelte';
	import Icon from './Icon.svelte';

	let { content, emojiUrl }: { content: string; emojiUrl?: string } = $props();
	// NIP-25：「+」と空は「いいね」、「-」はよくない。まとめたー（lumilumi 準拠）と同じく星で表示し、
	// どちらも絵文字ではなく SVG のアイコンで出す
	const like = $derived(content === '+' || content === '');
	const dislike = $derived(content === '-');
</script>

{#if emojiUrl && showCustomEmoji()}<img
		class="custom-emoji"
		src={emojiUrl}
		alt={content}
		title={content}
		loading="lazy"
		referrerpolicy="no-referrer"
	/>{:else if like}<span class="reaction-icon star" title="いいね（+）" role="img" aria-label="いいね"
		><Icon name="star" fill size="1.15em" /></span
	>{:else if dislike}<span class="reaction-icon" title="よくない（-）" role="img" aria-label="よくない"
		><Icon name="thumbs-down" size="1.15em" /></span
	>{:else}<span class="reaction-text" title={content}>{content}</span>{/if}

<style>
	.reaction-icon {
		display: inline-flex;
		align-items: center;
		vertical-align: -0.15em;
	}
	.star {
		color: #e8a91c;
	}
	.reaction-text {
		display: inline-block;
		max-width: 8em;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		vertical-align: bottom;
	}
</style>
