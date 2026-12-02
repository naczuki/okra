<script lang="ts">
	// 自分のブックマーク（NIP-51 kind:10003）の一覧。自分のプロフィールの「ブックマーク」タブに出す。
	// 新しく足したものから。非公開の項目には「非公開」と添える。見つからないもの・削除されたものは、その旨と「外す」を出す
	import { parseAddress } from '../nostr/article';
	import { bookmarks, removeBookmarkItem } from '../nostr/bookmarks.svelte';
	import type { BookmarkItem } from '../nostr/bookmarklist';
	import {
		addressCache,
		eventCache,
		missingAddresses,
		missingEvents,
		requestAddress,
		requestEvent
	} from '../nostr/cache.svelte';
	import { isDeleted } from '../nostr/deletions.svelte';
	import { errorText, toast } from '../stores/ui.svelte';
	import Icon from './Icon.svelte';
	import Note from './Note.svelte';
	import { t } from '../i18n';

	const wsHint = (r: string | undefined) => (r?.startsWith('wss://') ? [r] : []);

	$effect(() => {
		for (const it of bookmarks.items) {
			if (it.type === 'e') {
				requestEvent(it.value, wsHint(it.relay));
			} else {
				const a = parseAddress(it.value);
				if (a) requestAddress(a.kind, a.pubkey, a.identifier, wsHint(it.relay));
			}
		}
	});

	function found(it: BookmarkItem) {
		return it.type === 'e' ? eventCache.get(it.value) : addressCache.get(it.value);
	}

	function missing(it: BookmarkItem): boolean {
		return it.type === 'e' ? missingEvents.has(it.value) : missingAddresses.has(it.value);
	}

	async function remove(it: BookmarkItem) {
		try {
			await removeBookmarkItem(it);
			toast(t.lists.toastUnbookmarked);
		} catch (e) {
			toast(errorText(e), true);
		}
	}
</script>

{#if bookmarks.privateError}
	<p class="msg warn">{t.lists.bookmarksPrivateFailed(bookmarks.privateError)}</p>
{:else if !bookmarks.privateReady}
	<p class="msg">{t.lists.bookmarksPrivateLoading}</p>
{/if}
{#each bookmarks.items as it (`${it.type}:${it.value}`)}
	{@const e = found(it)}
	<div class="item">
		{#if it.private}<span class="private"><Icon name="lock" size="0.95em" /> {t.lists.bookmarkPrivateMark}</span>{/if}
		{#if e && !isDeleted(e)}
			<!-- 記事（kind:30023）も Note が投稿と同じ形で出す（ArticleCard） -->
			<Note event={e} />
		{:else}
			<p class="msg row">
				<span
					>{e ? t.lists.bookmarkDeleted : missing(it) ? t.lists.bookmarkMissing : t.lists.bookmarkLoading}{it.type === 'a' ? t.lists.bookmarkArticle : t.lists.bookmarkNote}</span
				>
				{#if e || missing(it)}
					<button type="button" disabled={bookmarks.busy} onclick={() => remove(it)}>{t.lists.bookmarkRemove}</button>
				{/if}
			</p>
		{/if}
	</div>
{:else}
	<p class="msg">{t.lists.noBookmarks}</p>
{/each}

<style>
	.item {
		position: relative;
	}
	.private {
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
		margin: 0.5rem 1rem 0;
		padding: 0.05rem 0.5rem;
		border-radius: 999px;
		background: var(--surface-2);
		color: var(--muted);
		font-size: 0.72rem;
	}
	.private + :global(.note) {
		padding-top: 0.35rem;
	}
	.msg {
		margin: 0;
		padding: 0.75rem 1rem;
		color: var(--muted);
		font-size: 0.9rem;
		border-bottom: 1px solid var(--border);
	}
	.msg.warn {
		color: var(--warn-text);
		background: var(--warn-soft);
	}
	.row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.row button {
		margin-left: auto;
		font: inherit;
		font-size: 0.8rem;
		padding: 0.2rem 0.75rem;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
	}
</style>
