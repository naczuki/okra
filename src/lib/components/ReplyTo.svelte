<script lang="ts">
	// 「↩ @名前 へのリプライ」の行（kind:1 の NIP-10 リプライ）と、kind:1111（NIP-22）の「〜へのコメント」。
	// タイムラインの投稿（Note）と引用カード（EmbeddedNote）で同じものを出す
	import { eventCache } from '../nostr/cache.svelte';
	import { replyAuthorHint, replyInfo } from '../nostr/tags';
	import type { NostrEvent } from '../nostr/types';
	import { openView } from '../stores/nav.svelte';
	import Icon from './Icon.svelte';
	import UserName from './UserName.svelte';
	import CommentTarget from './CommentTarget.svelte';
	import { t } from '../i18n';

	let { event }: { event: NostrEvent } = $props();

	const reply = $derived(event.kind === 1 ? replyInfo(event).reply : undefined);
	// 「〜への返信」に出す人。p タグ（NIP-10）が無い返信もあるので、そのときは
	// 返信先の e タグの5番目の値（作者）、それも無ければ手元にある返信先の投稿の作者にする
	const replyTo = $derived.by(() => {
		const ps = [...new Set(event.tags.filter((t) => t[0] === 'p' && t[1]).map((t) => t[1]))];
		if (ps.length > 0) return ps.slice(0, 3);
		if (!reply) return [];
		const author = replyAuthorHint(event) ?? eventCache.get(reply)?.pubkey;
		return author ? [author] : [];
	});
</script>

{#if event.kind === 1111}
	<CommentTarget {event} />
{:else if reply}
	<!-- 名前はそれぞれプロフィールを開くボタンなので、全体をボタンにすると入れ子になる。
	     行のどこを押しても返信先を開き、キーボードでは「へのリプライ」のボタンで開く -->
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<div
		class="reply-to"
		onclick={(e) => {
			e.stopPropagation();
			if (reply) openView({ type: 'thread', id: reply });
		}}
	>
		<Icon name="reply-to" size="1.1em" /> {#if replyTo.length > 0}{#each replyTo as pk, i (pk)}{#if i > 0}、{/if}<UserName pubkey={pk} at />{/each}
			<button type="button" class="reply-link">{t.note.replyTo}</button>{:else}<button type="button" class="reply-link"
				>{t.note.replyToNote}</button
			>{/if}
	</div>
{/if}

<style>
	/* 名前が長いときは名前のほうを切って、「へのリプライ」は残す */
	.reply-to {
		display: flex;
		align-items: center;
		gap: 0.25em;
		min-width: 0;
		font-size: 0.8rem;
		color: var(--muted);
		cursor: pointer;
		margin: 0.1rem 0 0.2rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.reply-link {
		all: unset;
		flex: none;
		cursor: pointer;
	}
	.reply-to :global(svg) {
		flex: none;
	}
	/* 行は1行で切る（overflow: hidden）ので、枠は内側に描く */
	.reply-link:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
		border-radius: 3px;
	}
	.reply-to :global(.name:focus-visible) {
		outline-offset: -2px;
		border-radius: 3px;
	}
	.reply-to :global(.name) {
		font-weight: 500;
	}
</style>
