<script lang="ts">
	import Note from '../components/Note.svelte';
	import { eventCache, requestEvent } from '../nostr/cache.svelte';
	import { Feed } from '../nostr/feed.svelte';
	import { commentInfo, replyInfo } from '../nostr/tags';
	import type { NostrEvent } from '../nostr/types';
	import ViewFrame from './ViewFrame.svelte';

	let { id, relays = [] }: { id: string; relays?: string[] } = $props();

	$effect(() => requestEvent(id, relays));
	const event = $derived(eventCache.get(id));

	function parentOf(e: NostrEvent): string | undefined {
		if (e.kind === 42) return e.tags.find((t) => t[0] === 'e' && t[3] === 'reply')?.[1];
		if (e.kind === 1) return replyInfo(e).reply;
		// NIP-22 コメントは小文字の e が直接の返信先
		if (e.kind === 1111) return commentInfo(e).parentId;
		return undefined;
	}

	// 返信元をさかのぼる（最大10件）
	const ancestors = $derived.by(() => {
		const out: { id: string; event?: NostrEvent }[] = [];
		let cur = event;
		while (cur && out.length < 10) {
			const p = parentOf(cur);
			if (!p) break;
			const pe = eventCache.get(p);
			out.unshift({ id: p, event: pe });
			cur = pe;
		}
		return out;
	});
	$effect(() => {
		for (const a of ancestors) if (!a.event) requestEvent(a.id, relays);
	});

	// kind:1 の返信だけでなく、NIP-22 コメント（kind:1111）で返信するクライアントもある
	const replies = new Feed(() => [{ kinds: [1, 42, 1111], '#e': [id] }], {
		relays: () => (relays.length ? relays : undefined),
		withDefault: true,
		pageSize: 100
	});
	$effect(() => {
		void replies.start();
		return () => replies.stop();
	});
	// 直接の返信だけ、古い順
	const directReplies = $derived(
		replies.items.filter((e) => parentOf(e) === id).toReversed()
	);
</script>

<ViewFrame title="スレッド">
	<div>
		{#each ancestors as a (a.id)}
			{#if a.event}
				<Note event={a.event} />
			{:else}
				<p class="msg">返信元を読み込み中…</p>
			{/if}
		{/each}
		{#if event}
			<Note {event} highlight />
		{:else}
			<p class="msg">投稿を読み込み中…</p>
		{/if}
		{#if directReplies.length > 0}
			<h3>返信 {directReplies.length}件</h3>
		{:else if replies.loading}
			<p class="msg">返信を読み込み中…</p>
		{/if}
		{#each directReplies as r (r.id)}
			<Note event={r} />
		{/each}
		<div class="pad"></div>
	</div>
</ViewFrame>

<style>
	.msg {
		margin: 0;
		padding: 1rem;
		color: var(--muted);
	}
	h3 {
		margin: 0;
		padding: 0.6rem 1rem;
		font-size: 0.85rem;
		color: var(--muted);
		border-bottom: 1px solid var(--border);
	}
	.pad {
		height: 6rem;
	}
</style>
