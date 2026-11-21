<script lang="ts">
	import { emojify } from '../nostr/content';
	import { showCustomEmoji } from '../stores/settings.svelte';
	import EmojiImage from './EmojiImage.svelte';

	let {
		text,
		emojis = {},
		sets = {},
		tappable = false
	}: {
		text: string;
		emojis?: Record<string, string>;
		/** ショートコード → 絵文字セット（kind:30030）のアドレス（NIP-30 の4つ目の値） */
		sets?: Record<string, string>;
		/** 絵文字を押せるようにする（ボタンやリンクの中では使わない） */
		tappable?: boolean;
	} = $props();
	// カスタム絵文字を止めているときは、ショートコードを文字のまま出す
	const tokens = $derived(showCustomEmoji() ? emojify(text, emojis, sets) : [{ type: 'text' as const, text }]);
</script>

{#each tokens as t, i (i)}{#if t.type === 'emoji'}<EmojiImage
			shortcode={t.shortcode}
			url={t.url}
			address={t.address}
			{tappable}
		/>{:else if t.type === 'text'}{t.text}{/if}{/each}
