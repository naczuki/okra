<script lang="ts">
	// 「その他」のメニューに入れるブックマークの項目（NIP-51 kind:10003）。
	// 入っていなければ「ブックマーク（公開）」「ブックマーク（非公開）」、入っていれば「ブックマークを外す」
	import { bookmarks, isBookmarked, isPrivateBookmark, setBookmarked } from '../nostr/bookmarks.svelte';
	import type { NostrEvent } from '../nostr/types';
	import { errorText, toast } from '../stores/ui.svelte';
	import MenuItem from './MenuItem.svelte';
	import { t } from '../i18n';

	let { event }: { event: NostrEvent } = $props();

	const saved = $derived(isBookmarked(event));
	const savedPrivate = $derived(saved && isPrivateBookmark(event));

	async function run(add: boolean, priv = false) {
		try {
			await setBookmarked(event, add, priv);
			toast(add ? (priv ? t.lists.toastBookmarkedPrivate : t.lists.toastBookmarked) : t.lists.toastUnbookmarked);
		} catch (e) {
			toast(errorText(e), true);
		}
	}
</script>

{#if saved}
	<MenuItem icon="bookmark" disabled={bookmarks.busy} onclick={() => run(false)}
		>{savedPrivate ? t.lists.unbookmarkPrivate : t.lists.unbookmark}</MenuItem
	>
{:else}
	<MenuItem icon="bookmark" disabled={bookmarks.busy} onclick={() => run(true)}>{t.lists.bookmarkPublic}</MenuItem>
	<MenuItem icon="bookmark" disabled={bookmarks.busy} onclick={() => run(true, true)}>{t.lists.bookmarkPrivate}</MenuItem>
{/if}
