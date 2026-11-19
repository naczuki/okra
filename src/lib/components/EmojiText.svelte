<script lang="ts">
	import { emojify } from '../nostr/content';

	let { text, emojis = {} }: { text: string; emojis?: Record<string, string> } = $props();
	const tokens = $derived(emojify(text, emojis));
</script>

{#each tokens as t, i (i)}{#if t.type === 'emoji'}<img
			class="custom-emoji"
			src={t.url}
			alt=":{t.shortcode}:"
			title=":{t.shortcode}:"
			loading="lazy"
			referrerpolicy="no-referrer"
		/>{:else if t.type === 'text'}{t.text}{/if}{/each}
