<script lang="ts">
	import Icon from '../components/Icon.svelte';
	import ItemBoundary from '../components/ItemBoundary.svelte';
	import Note from '../components/Note.svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { eventCache, missingEvents, putEvent, requestEvent, retryEvents } from '../nostr/cache.svelte';
	import { streamEvents } from '../nostr/client';
	import { Feed } from '../nostr/feed.svelte';
	import { addressOf, commentInfo, replyInfo } from '../nostr/tags';
	import { replaceView, viewOfAddress } from '../stores/nav.svelte';
	import { pauseWhenCovered } from '../stores/covered.svelte';
	import type { NostrEvent } from '../nostr/types';
	import ViewFrame from './ViewFrame.svelte';
	import { isTextMuted, mutedPubkeys, mutedThreads, muteState } from '../nostr/mutes.svelte';
	import { threadRootOf } from '../nostr/mutelist';
	import { unmuteThread } from '../stores/mute';
	import { provideThreadView } from '../stores/threadView';
	import { t } from '../i18n';

	let { id, relays = [], author }: { id: string; relays?: string[]; author?: string } = $props();

	// 一覧（▽）のリポストに「直後の投稿を取得」を出す（スレッド画面だけ）
	provideThreadView();

	$effect(() => requestEvent(id, relays, author));
	const event = $derived(eventCache.get(id));

	// ID だけで開いたもの（検索欄・URL の note／nevent）がチャンネル（kind:40）・長文記事（kind:30023）・
	// アプリのリリース（kind:30063）なら、その画面で開き直す
	$effect(() => {
		if (!event) return;
		if (event.kind === 40) replaceView({ type: 'channel', id: event.id, relays });
		else {
			const view = viewOfAddress(addressOf(event), relays);
			if (view) replaceView(view);
		}
	});

	function parentOf(e: NostrEvent): string | undefined {
		if (e.kind === 42) return e.tags.find((t) => t[0] === 'e' && t[3] === 'reply')?.[1];
		if (e.kind === 1) return replyInfo(e).reply;
		// NIP-22 コメントは小文字の e が直接の返信先
		if (e.kind === 1111) return commentInfo(e).parentId;
		return undefined;
	}

	/** 返信元をさかのぼる上限（返信元が輪になっているものでも止まるように） */
	const MAX_ANCESTORS = 200;

	// 返信元を最初の投稿までさかのぼる
	const ancestors = $derived.by(() => {
		const out: { id: string; event?: NostrEvent }[] = [];
		const seen = new Set([id]);
		let cur = event;
		while (cur && out.length < MAX_ANCESTORS) {
			const p = parentOf(cur);
			if (!p || seen.has(p)) break;
			seen.add(p);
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
	pauseWhenCovered(replies);
	// ---- 下の方（返信の返信…）も全部拾う ----
	// 直接の返信は上の Feed（新着も購読）。それより下は、届いた返信の ID で続けて問い合わせる。
	// スレッドの最初の投稿（NIP-10 の root）が分かれば、それを指すものもまとめて取る（深い返信を一度に拾える）
	const deeper = new SvelteMap<string, NostrEvent>();
	const queried = new Set<string>();
	let deeperLoading = $state(0);
	let closed = false;
	$effect(() => () => (closed = true));
	const queryOpts = () => ({ relays: relays.length ? relays : undefined, withDefault: true });

	function addDeeper(events: NostrEvent[]) {
		for (const e of events) {
			if (deeper.has(e.id) || e.id === id) continue;
			putEvent(e);
			deeper.set(e.id, e);
		}
	}

	async function query(ids: string[]) {
		// 開いた投稿の ID は Feed（直接の返信）が聞く
		const fresh = ids.filter((x) => x !== id && !queried.has(x));
		if (fresh.length === 0 || closed) return;
		for (const x of fresh) queried.add(x);
		deeperLoading++;
		try {
			// 多いときは分けて聞く（リレーのフィルタの大きさの上限に掛からないように）
			for (let i = 0; i < fresh.length && !closed; i += 100) {
				await streamEvents({ kinds: [1, 42, 1111], '#e': fresh.slice(i, i + 100) }, addDeeper, queryOpts());
			}
		} finally {
			deeperLoading--;
		}
	}

	// スレッドの最初の投稿を指すもの（NIP-10 の root マーカー付きの返信は、深くても全部これで取れる）
	$effect(() => {
		const root = event ? threadRootOf(event) : undefined;
		if (root && root !== id) void query([root]);
	});

	// 全部（直接の返信＋下の方＋スレッドの最初の投稿を指すもの）を、返信先ごとに分ける
	const children = $derived.by(() => {
		const all = new Map<string, NostrEvent>();
		for (const e of replies.items) all.set(e.id, e);
		for (const e of deeper.values()) all.set(e.id, e);
		const map = new Map<string, NostrEvent[]>();
		for (const e of all.values()) {
			if (mutedPubkeys.has(e.pubkey) || isTextMuted(e)) continue;
			const p = parentOf(e);
			if (!p) continue;
			const list = map.get(p);
			if (list) list.push(e);
			else map.set(p, [e]);
		}
		for (const list of map.values()) list.sort((a, b) => a.created_at - b.created_at || a.id.localeCompare(b.id));
		return map;
	});

	// 開いた投稿の下を、返信の並び（深さ優先・古い順）にして深さを付ける
	const descendants = $derived.by(() => {
		const out: { event: NostrEvent; depth: number }[] = [];
		const seen = new Set([id]);
		const walk = (parent: string, depth: number) => {
			for (const e of children.get(parent) ?? []) {
				if (seen.has(e.id)) continue;
				seen.add(e.id);
				out.push({ event: e, depth });
				walk(e.id, depth + 1);
			}
		};
		walk(id, 0);
		return out;
	});

	// 拾った返信に、さらに返信が無いか聞く（まだ聞いていないものだけ）
	$effect(() => {
		const ids = descendants.map((d) => d.event.id).filter((x) => !queried.has(x));
		if (ids.length > 0) void query(ids);
	});

	const repliesLoading = $derived(replies.loading || deeperLoading > 0);

	/** 字下げは、この深さまで（狭い画面で本文が細くなりすぎないように） */
	const MAX_INDENT = 4;

	// 自分で開いたスレッドはミュートしていても表示する（上に解除のボタンを出す）
	const mutedRoot = $derived.by(() => {
		if (!event) return undefined;
		const root = threadRootOf(event);
		if (mutedThreads.has(root)) return root;
		return [event.id, ...ancestors.map((a) => a.id)].find((x) => mutedThreads.has(x));
	});

	/**
	 * 読み直す（引っ張って更新）。見つからなかった投稿・返信元をもう一度探し、返信を全部取り直す。
	 * 出ている返信は、取り直している間も消さずに出しておく
	 */
	async function refresh() {
		const missing = [
			{ id, relays, author },
			...ancestors.filter((a) => !a.event).map((a) => ({ id: a.id, relays }))
		];
		addDeeper(replies.items);
		const root = event ? threadRootOf(event) : undefined;
		const ids = [...(root ? [root] : []), ...descendants.map((d) => d.event.id)];
		queried.clear();
		await Promise.all([retryEvents(missing), replies.restart(), query(ids)]);
	}
</script>

<ViewFrame title={t.views.thread} onrefresh={refresh}>
	<div>
		{#if mutedRoot}
			<div class="muted-thread">
				<span>{t.views.threadMuted}</span>
				<button type="button" disabled={muteState.busy} onclick={() => mutedRoot && unmuteThread(mutedRoot)}>
					{t.profile.unmute}
				</button>
			</div>
		{/if}
		{#each ancestors as a (a.id)}
			{#if a.event}
				<ItemBoundary><Note event={a.event} /></ItemBoundary>
			{:else}
				<p class="msg">{t.views.threadParentsLoading}</p>
			{/if}
		{/each}
		{#if event}
			<ItemBoundary><Note {event} highlight full /></ItemBoundary>
		{:else if missingEvents.has(id)}
			<p class="msg">{t.note.notFound}</p>
		{:else}
			<p class="msg">{t.note.loading}</p>
		{/if}
		<!-- 見出しはリプライのアイコンと件数（読み上げ用に「リプライ」を残す）。取っている間は同じ行に「読み込み中…」 -->
		{#if descendants.length > 0 || repliesLoading}
			<h3>
				<Icon name="reply" size="1.1em" /><span class="visually-hidden">{t.views.replies}</span>
				{#if descendants.length > 0}<span>{descendants.length}</span>{/if}
				{#if repliesLoading}<span class="loading">{t.common.loading}</span>{/if}
			</h3>
		{/if}
		{#each descendants as d (d.event.id)}
			<div class="reply" class:nested={d.depth > 0} style:--indent={Math.min(d.depth, MAX_INDENT)}>
				<ItemBoundary><Note event={d.event} /></ItemBoundary>
			</div>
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
		display: flex;
		align-items: center;
		gap: 0.3rem 0.5rem;
		margin: 0;
		padding: 0.6rem 1rem;
		font-size: 0.85rem;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
		border-bottom: 1px solid var(--border);
	}
	h3 .loading {
		font-weight: 400;
	}
	/* 返信の返信は字下げして、左に線を引く */
	.reply.nested {
		margin-left: calc(var(--indent) * 0.9rem);
		border-left: 2px solid var(--border);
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
