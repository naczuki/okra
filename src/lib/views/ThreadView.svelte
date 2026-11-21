<script lang="ts">
	import Note from '../components/Note.svelte';
	import { eventCache, missingEvents, requestEvent } from '../nostr/cache.svelte';
	import { Feed } from '../nostr/feed.svelte';
	import { addressOf, commentInfo, replyInfo } from '../nostr/tags';
	import { replaceView } from '../stores/nav.svelte';
	import type { NostrEvent } from '../nostr/types';
	import ViewFrame from './ViewFrame.svelte';
	import { mutedPubkeys, mutedThreads, muteState } from '../nostr/mutes.svelte';
	import { threadRootOf } from '../nostr/mutelist';
	import { unmuteThread } from '../stores/mute';
	import { provideThreadView } from '../stores/threadView';

	let { id, relays = [], author }: { id: string; relays?: string[]; author?: string } = $props();

	// 一覧（▽）のリポストに「直後の投稿を取得」を出す（スレッド画面だけ）
	provideThreadView();

	$effect(() => requestEvent(id, relays, author));
	const event = $derived(eventCache.get(id));

	// ID だけで開いたもの（検索欄・URL の note／nevent）がチャンネル（kind:40）や長文記事（kind:30023）なら、その画面で開き直す
	$effect(() => {
		if (event?.kind === 40) replaceView({ type: 'channel', id: event.id, relays });
		else if (event?.kind === 30023) replaceView({ type: 'article', address: addressOf(event), relays });
	});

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
		pageSize: 100,
		noPaging: true
	});
	$effect(() => {
		void replies.start();
		return () => replies.stop();
	});
	// 直接の返信だけ、古い順。ミュートしているユーザーの返信は出さない
	const directReplies = $derived(
		replies.items.filter((e) => parentOf(e) === id && !mutedPubkeys.has(e.pubkey)).toReversed()
	);
	// 自分で開いたスレッドはミュートしていても表示する（上に解除のボタンを出す）
	const mutedRoot = $derived.by(() => {
		if (!event) return undefined;
		const root = threadRootOf(event);
		if (mutedThreads.has(root)) return root;
		return [event.id, ...ancestors.map((a) => a.id)].find((x) => mutedThreads.has(x));
	});
</script>

<ViewFrame title="スレッド">
	<div>
		{#if mutedRoot}
			<div class="muted-thread">
				<span>このスレッドはミュートしています（タイムラインや通知には出しません）</span>
				<button type="button" disabled={muteState.busy} onclick={() => mutedRoot && unmuteThread(mutedRoot)}>
					ミュート解除
				</button>
			</div>
		{/if}
		{#each ancestors as a (a.id)}
			{#if a.event}
				<Note event={a.event} />
			{:else}
				<p class="msg">返信元を読み込み中…</p>
			{/if}
		{/each}
		{#if event}
			<Note {event} highlight />
		{:else if missingEvents.has(id)}
			<p class="msg">投稿が見つかりませんでした</p>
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
	.muted-thread {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		padding: 0.6rem 1rem;
		font-size: 0.85rem;
		color: var(--muted);
		background: var(--surface-2);
		border-bottom: 1px solid var(--border);
	}
	.muted-thread button {
		margin-left: auto;
		font: inherit;
		padding: 0.25rem 0.8rem;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
	}
</style>
