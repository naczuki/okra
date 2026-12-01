<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import Note from '../components/Note.svelte';
	import ProfileResult from '../components/ProfileResult.svelte';
	import { dateToUnix, parseKinds, SEARCH_KINDS, searchNotes, todayInput } from '../nostr/search';
	import { session } from '../nostr/session.svelte';
	import type { NostrEvent } from '../nostr/types';
	import { settings } from '../stores/settings.svelte';
	import { errorText } from '../stores/ui.svelte';
	import { isMuted } from '../nostr/mutes.svelte';
	import { parseInput } from '../nostr/links';
	import { openInput } from '../stores/openTarget';
	import { confirmNsec } from '../stores/nsecGuard';
	import ViewFrame from './ViewFrame.svelte';

	let { query: initial = '' }: { query?: string } = $props();

	// 開いたときの値だけを初期値に使う
	const start = untrack(() => initial);
	let query = $state(start);
	let scope = $state<'follows' | 'all'>(start.startsWith('#') ? 'all' : 'follows');
	let results = $state<NostrEvent[]>([]);
	let searching = $state(false);
	let searched = $state(false);
	let error = $state('');

	// ---- 絞り込み（kind・期間） ----
	let kinds = $state<number[]>([1]);
	let otherKindsText = $state('');
	let sinceDate = $state('');
	let untilDate = $state('');
	const today = todayInput();

	const otherKinds = $derived(parseKinds(otherKindsText));
	const allKinds = $derived([...new Set([...kinds, ...otherKinds])]);

	const filterSummary = $derived.by(() => {
		const names = [
			...SEARCH_KINDS.filter((k) => kinds.includes(k.kind)).map((k) => k.label),
			...otherKinds.filter((k) => !SEARCH_KINDS.some((s) => s.kind === k)).map((k) => `kind:${k}`)
		];
		const kindText = names.length ? names.join('・') : '種類なし';
		const dateText =
			sinceDate && untilDate
				? `${sinceDate}〜${untilDate}`
				: sinceDate
					? `${sinceDate}から`
					: untilDate
						? `${untilDate}まで`
						: '期間指定なし';
		return `${kindText}／${dateText}`;
	});

	function clearDates() {
		sinceDate = '';
		untilDate = '';
	}

	// 新しく検索したら、前の検索の結果が後から届いても使わない
	let runId = 0;

	async function run(e?: SubmitEvent) {
		e?.preventDefault();
		if (!query.trim()) return;
		// ID（npub・nevent・note・naddr・16 進 64 桁、nostr: 付きや URL の中のものも）なら、検索せずにそれを開く。
		const target = parseInput(query);
		if (target) {
			const id = ++runId;
			error = '';
			searching = true;
			try {
				await openInput(target);
			} finally {
				if (id === runId) searching = false;
			}
			return;
		}
		const since = dateToUnix(sinceDate);
		const until = dateToUnix(untilDate, true);
		if (allKinds.length === 0) {
			error = '種類を1つ以上選択してください';
			return;
		}
		if (since !== undefined && until !== undefined && since > until) {
			error = '期間の始まりが終わりより後になっています';
			return;
		}
		if (!(await confirmNsec('search', query))) return;
		const id = ++runId;
		searching = true;
		error = '';
		results = [];
		try {
			const authors =
				scope === 'follows' && session.pubkey
					? [...new Set([...session.follows, session.pubkey])]
					: undefined;
			const found = await searchNotes(query, authors, {
				kinds: allKinds,
				since,
				until,
				onUpdate: (events) => {
					if (id === runId) results = events;
				}
			});
			if (id !== runId) return;
			results = found;
			searched = true;
		} catch (err) {
			if (id === runId) error = errorText(err);
		} finally {
			if (id === runId) searching = false;
		}
	}

	onMount(() => {
		if (start) void run();
	});
</script>

<!-- 検索したあとは、引っ張って更新で同じ検索をやり直す（「検索」を押したのと同じ） -->
<ViewFrame title="検索" onrefresh={searched ? () => run() : undefined}>
	<div>
		<!-- 期間の前後などは run() で確かめて文字で知らせる（折りたたんだ欄はブラウザの吹き出しが出せないため） -->
		<form onsubmit={run} novalidate>
			<div class="bar">
				<input type="search" bind:value={query} placeholder="キーワード・npub・nevent など" aria-label="キーワード・npub・nevent など" enterkeyhint="search" autocapitalize="off" spellcheck="false" />
				<button type="submit" disabled={searching}>検索</button>
			</div>
			<div class="scope" role="radiogroup" aria-label="検索する範囲">
				<label><input type="radio" bind:group={scope} value="follows" /> フォロー内</label>
				<label><input type="radio" bind:group={scope} value="all" /> 全体</label>
			</div>
			<details class="disclosure filters">
				<summary><span class="filters-title">絞り込み</span><span class="filters-summary">{filterSummary}</span></summary>
				<fieldset>
					<legend>種類（kind）</legend>
					<div class="kinds">
						{#each SEARCH_KINDS as k (k.kind)}
							<label><input type="checkbox" bind:group={kinds} value={k.kind} /> {k.label}<span class="no">{k.kind}</span></label>
						{/each}
					</div>
					<label class="other">
						<span>ほかの kind</span>
						<input
							type="text"
							bind:value={otherKindsText}
							placeholder="例：40 41"
							inputmode="numeric"
							autocomplete="off"
							enterkeyhint="search"
						/>
					</label>
					<p class="hint">空白かカンマで区切って複数入力できます。</p>
				</fieldset>
				<fieldset>
					<legend>期間</legend>
					<div class="dates">
						<label><input type="date" bind:value={sinceDate} max={untilDate || today} aria-label="この日から" /> から</label>
						<label><input type="date" bind:value={untilDate} min={sinceDate || undefined} max={today} aria-label="この日まで" /> まで</label>
						<button type="button" class="ghost" disabled={!sinceDate && !untilDate} onclick={clearDates}>期間をクリア</button>
					</div>
					<p class="hint">期間は、この端末の時刻で開始日の0時から終了日の23時59分までです。片方のみの指定も可能です。</p>
				</fieldset>
			</details>
		</form>
		<p class="relays">検索リレー：{settings.searchRelays.join('、')}</p>

		{#if error}<p class="msg error">{error}</p>{/if}
		{#if searching}
			<p class="msg">検索中…</p>
		{:else if searched && results.length === 0}
			<p class="msg">見つかりませんでした</p>
		{/if}
		{#each results as event (event.id)}
			{#if isMuted(event)}
				<!-- ミュートしているものは出さない -->
			{:else if event.kind === 0}
				<ProfileResult {event} />
			{:else}
				<Note {event} />
			{/if}
		{/each}
	</div>
</ViewFrame>

<style>
	.bar {
		display: flex;
		gap: 0.5rem;
		padding: 0.75rem 1rem 0.25rem;
	}
	input[type='search'],
	input[type='text'],
	input[type='date'] {
		font: inherit;
		padding: 0.5rem 0.75rem;
		border-radius: 10px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		min-width: 0;
	}
	input[type='search'] {
		flex: 1;
	}
	input[type='text'],
	input[type='date'] {
		font-size: 0.9rem;
		padding: 0.35rem 0.6rem;
		border-radius: 8px;
	}
	button {
		font: inherit;
		padding: 0.5rem 1rem;
		border-radius: 10px;
		border: none;
		background: var(--accent);
		color: var(--on-accent);
		font-weight: 600;
		cursor: pointer;
	}
	button:disabled {
		opacity: 0.45;
		cursor: default;
	}
	button.ghost {
		background: none;
		color: var(--text);
		font-weight: normal;
		font-size: 0.85rem;
		padding: 0.35rem 0.6rem;
	}
	.scope {
		display: flex;
		gap: 1rem;
		padding: 0.4rem 1rem;
		font-size: 0.9rem;
	}
	.filters {
		margin: 0 1rem 0.4rem;
		font-size: 0.9rem;
	}
	.filters > summary {
		padding: 0.3rem 0;
		min-height: 36px;
	}
	.filters-title {
		flex: none;
	}
	.filters-summary {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--muted);
		font-size: 0.8rem;
	}
	fieldset {
		margin: 0.3rem 0 0.6rem;
		padding: 0.5rem 0.75rem;
		border: 1px solid var(--border);
		border-radius: 10px;
		min-width: 0;
	}
	legend {
		padding: 0 0.3rem;
		font-size: 0.8rem;
		color: var(--muted);
	}
	.kinds {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem 1rem;
	}
	.kinds label,
	.dates label {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
	}
	.kinds input {
		accent-color: var(--accent);
	}
	.no {
		color: var(--muted);
		font-size: 0.75rem;
	}
	.other {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin-top: 0.5rem;
	}
	.other span {
		flex: none;
	}
	.other input {
		flex: 1;
	}
	.dates {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem 0.75rem;
	}
	.hint {
		margin: 0.4rem 0 0;
		font-size: 0.75rem;
		color: var(--muted);
	}
	.relays {
		margin: 0;
		padding: 0 1rem 0.5rem;
		font-size: 0.75rem;
		color: var(--muted);
		border-bottom: 1px solid var(--border);
		overflow-wrap: anywhere;
	}
	.msg {
		padding: 1rem;
		margin: 0;
		color: var(--muted);
	}
	.error {
		color: var(--danger);
	}
</style>
