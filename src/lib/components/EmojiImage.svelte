<script lang="ts">
	// カスタム絵文字（NIP-30）の画像。tappable なら押せるようにし、押すとその絵文字と絵文字セットの画面を開く
	// （ボタンやリンクの中に置くところでは tappable にしない）
	import { openEmojiInfo } from '../stores/emojiInfo.svelte';
	import { emojiLabel } from '../nostr/content';
	import { t } from '../i18n';

	let {
		shortcode,
		url,
		address,
		tappable = false
	}: { shortcode: string; url: string; address?: string; tappable?: boolean } = $props();
</script>

{#if tappable}<button
		type="button"
		class="emoji-tap"
		title=":{shortcode}:"
		aria-label={t.note.emojiOpen(emojiLabel(shortcode))}
		onclick={(e) => {
			// 引用の枠など、外側のタップ（スレッドを開くなど）は動かさない
			e.stopPropagation();
			openEmojiInfo({ shortcode, url, address });
		}}
		><img class="custom-emoji" src={url} alt=":{shortcode}:" loading="lazy" referrerpolicy="no-referrer" /></button
	>{:else}<img
		class="custom-emoji"
		src={url}
		alt=":{shortcode}:"
		aria-label={emojiLabel(shortcode)}
		title=":{shortcode}:"
		loading="lazy"
		referrerpolicy="no-referrer"
	/>{/if}
