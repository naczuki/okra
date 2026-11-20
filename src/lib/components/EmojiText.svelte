<script lang="ts">
	import { emojify } from '../nostr/content';
	import { showCustomEmoji } from '../stores/settings.svelte';

	let { text, emojis = {} }: { text: string; emojis?: Record<string, string> } = $props();
	// カスタム絵文字を止めているときは、ショートコードを文字のまま出す
	const tokens = $derived(showCustomEmoji() ? emojify(text, emojis) : [{ type: 'text' as const, text }]);
</script>

{#each tokens as t, i (i)}{#if t.type === 'emoji'}<img
			class="custom-emoji"
			src={t.url}
			alt=":{t.shortcode}:"
			title=":{t.shortcode}:"
			loading="lazy"
			referrerpolicy="no-referrer"
		/>{:else if t.type === 'text'}{t.text}{/if}{/each}
