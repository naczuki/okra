<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';
	import ChannelActions from '../components/ChannelActions.svelte';
	import { channels, loadChannel, loadChannels, searchChannels } from '../nostr/channels.svelte';
	import { decodePointer } from '../nostr/nip19';
	import { session } from '../nostr/session.svelte';
	import { isSafeUrl } from '../nostr/tags';
	import { openView } from '../stores/nav.svelte';
	import { settings } from '../stores/settings.svelte';
	import { errorText } from '../stores/ui.svelte';

	// チャンネル一覧：ピン留め（ピン留めの順）＋ 参加中（公開チャットリスト kind:10005 の順）。
	// 検索（NIP-50）で探して、一覧に追加・ピン留めできる
	let { active }: { active: boolean } = $props();

	const listIds = $derived([
		...new Set([...session.pinnedChannels.map((p) => p.id), ...session.publicChats])
	]);
	const pinnedRelays = $derived(
		Object.fromEntries(session.pinnedChannels.map((p) => [p.id, p.relays]))
	);

	let loadingList = $state(false);
	$effect(() => {
		if (!active || !session.ready) return;
		const ids = listIds;
		const hints = [...new Set(session.pinnedChannels.flatMap((p) => p.relays))];
		loadingList = true;
		void loadChannels(ids, { relays: hints }).finally(() => (loadingList = false));
	});

	// ---- 検索 ----
	let query = $state('');
	let searching = $state(false);
	let results = $state<string[] | null>(null);
	let resultRelays = $state<Record<string, string[]>>({});
	let error = $state('');

	/** nevent / note / 16進の ID ならそのチャンネル */
	function directPointer(raw: string): { id: string; relays: string[] } | undefined {
		const s = raw.trim();
		if (/^[0-9a-f]{64}$/.test(s)) return { id: s, relays: [] };
		const p = decodePointer(s);
		if (p?.type === 'event') return { id: p.id, relays: p.relays.filter((r) => r.startsWith('wss://')) };
		return undefined;
	}

	async function search(e: SubmitEvent) {
		e.preventDefault();
		const q = query.trim();
		if (!q || searching) return;
		searching = true;
		error = '';
		try {
			const direct = directPointer(q);
			if (direct) {
				const info = await loadChannel(direct.id, direct.relays);
				resultRelays = { [direct.id]: direct.relays };
				results = info ? [direct.id] : [];
			} else {
				resultRelays = {};
				results = await searchChannels(q);
			}
		} catch (err) {
			error = errorText(err);
		} finally {
			searching = false;
		}
	}

	function clearSearch() {
		results = null;
		query = '';
		error = '';
	}

	// アイコンは通信量を抑えるモードでは出さない（読み込めなかったものも出さない）
	const failedPictures = new SvelteSet<string>();
	function pictureOf(id: string): string | undefined {
		const url = channels.get(id)?.picture;
		if (settings.dataSaver || !isSafeUrl(url) || failedPictures.has(url)) return undefined;
		return url;
	}
</script>

{#snippet row(id: string, relays: string[])}
	{@const info = channels.get(id)}
	{@const picture = pictureOf(id)}
	<li class="row">
		<button type="button" class="open" onclick={() => openView({ type: 'channel', id, relays })}>
			<span class="pic" aria-hidden="true">
				{#if picture}
					<img
						src={picture}
						alt=""
						loading="lazy"
						referrerpolicy="no-referrer"
						onerror={() => failedPictures.add(picture)}
					/>
				{:else}#{/if}
			</span>
			<span class="text">
				<strong>{info?.name ?? (loadingList ? '読み込み中…' : `見つかりませんでした（${id.slice(0, 8)}…）`)}</strong>
				{#if info?.about}<small>{info.about}</small>{/if}
			</span>
		</button>
		<div class="acts"><ChannelActions {id} {relays} /></div>
	</li>
{/snippet}

<form class="search" onsubmit={search}>
	<input
		type="search"
		bind:value={query}
		placeholder="名前・nevent・ID で探す"
		aria-label="チャンネルを探す"
		enterkeyhint="search"
	/>
	<button type="submit" disabled={searching || !query.trim()}>検索</button>
</form>

{#if searching}
	<p class="msg">検索中…</p>
{:else if error}
	<p class="msg error">{error}</p>
{:else if results}
	<section aria-label="検索結果">
		<div class="head">
			<h3>検索結果（{results.length}件）</h3>
			<button type="button" class="ghost" onclick={clearSearch}>閉じる</button>
		</div>
		{#if results.length === 0}
			<p class="msg">見つかりませんでした</p>
		{:else}
			<ul>
				{#each results as id (id)}
					{@render row(id, resultRelays[id] ?? [])}
				{/each}
			</ul>
		{/if}
	</section>
{/if}

<section aria-label="チャンネル一覧">
	<div class="head">
		<h3>チャンネル一覧（{listIds.length}）</h3>
	</div>
	{#if listIds.length === 0}
		<p class="msg">参加中のチャンネル（kind:10005）もピン留めもまだありません。上の検索から探して追加できます。</p>
	{:else}
		<ul>
			{#each listIds as id (id)}
				{@render row(id, pinnedRelays[id] ?? [])}
			{/each}
		</ul>
	{/if}
	<p class="note">
		一覧は公開チャットリスト（NIP-51 kind:10005）とピン留めを合わせたものです。検索は検索リレー（NIP-50）でチャンネルの作成（kind:40）と更新（kind:41）から探します。
	</p>
</section>

<style>
	.search {
		display: flex;
		gap: 0.5rem;
		padding: 0.6rem 1rem;
		border-bottom: 1px solid var(--border);
	}
	.search input {
		flex: 1;
		min-width: 0;
		font: inherit;
		padding: 0.45rem 0.7rem;
		border-radius: 10px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
	}
	.search button {
		font: inherit;
		padding: 0.45rem 1rem;
		border-radius: 10px;
		border: none;
		background: var(--accent);
		color: var(--on-accent);
		font-weight: 600;
		cursor: pointer;
	}
	.search button:disabled {
		opacity: 0.5;
		cursor: default;
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0.6rem 1rem 0.2rem;
	}
	h3 {
		margin: 0;
		font-size: 0.85rem;
		color: var(--muted);
	}
	.ghost {
		font: inherit;
		font-size: 0.85rem;
		background: none;
		border: none;
		color: var(--link);
		cursor: pointer;
		padding: 0.25rem 0.5rem;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.row {
		display: grid;
		gap: 0.35rem;
		padding: 0.6rem 1rem;
		border-bottom: 1px solid var(--border);
	}
	.open {
		all: unset;
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-width: 0;
		cursor: pointer;
	}
	.open:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.pic {
		flex: none;
		width: 40px;
		height: 40px;
		border-radius: 10px;
		background: var(--surface-2);
		color: var(--muted);
		display: grid;
		place-items: center;
		font-weight: 600;
		overflow: hidden;
	}
	.pic img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.text {
		display: grid;
		min-width: 0;
	}
	.text strong,
	.text small {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.text small {
		color: var(--muted);
		font-size: 0.8rem;
	}
	.acts {
		padding-left: calc(40px + 0.6rem);
	}
	.msg {
		margin: 0;
		padding: 0.75rem 1rem;
		color: var(--muted);
		font-size: 0.9rem;
	}
	.error {
		color: var(--danger);
	}
	.note {
		margin: 0;
		padding: 0.75rem 1rem 6rem;
		color: var(--muted);
		font-size: 0.78rem;
	}
</style>
