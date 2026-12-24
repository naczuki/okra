<script lang="ts">
	// プロフィールの「その他」→「イベントの JSON」。そのユーザーのイベントを並べ、押すと「JSON」の画面（EventInfoDialog）を開く。
	// 最初に並べるのはプロフィール（kind:0）・フォローリスト（kind:3）・リレーリスト（kind:10002）だけ。
	// ほかの kind は番号を入れて探す（ミュートやブックマークなどまで並べると、その人の様子を詮索しているようになるので。2026-12-05）
	import { fetchEvents } from '../nostr/client';
	import { profileEvent, profiles } from '../nostr/cache.svelte';
	import type { NostrEvent } from '../nostr/types';
	import { showEventInfo } from '../stores/eventInfo.svelte';
	import { absoluteTime, clock } from '../stores/ui.svelte';
	import { t } from '../i18n';
	import Icon from './Icon.svelte';
	import Sheet from './Sheet.svelte';

	let {
		open = $bindable(false),
		pubkey,
		name,
		follows,
		followsReady,
		relayList,
		relayListReady,
		relays
	}: {
		open?: boolean;
		pubkey: string;
		name: string;
		/** フォローリスト（kind:3）。プロフィール画面で読んだもの */
		follows: NostrEvent | undefined;
		followsReady: boolean;
		/** リレーリスト（kind:10002）。プロフィール画面で読んだもの */
		relayList: NostrEvent | undefined;
		relayListReady: boolean;
		/** 番号で探すときに問い合わせるリレー（その人の書き込みリレー・インデックスリレー）。既定の読み込みリレーも使う */
		relays: () => string[];
	} = $props();

	const uid = $props.id();
	/** 新しい順に出す件数の上限（ふつうのイベントの kind で、たくさんあるとき） */
	const MAX = 20;

	// プロフィールの元のイベントはふつうの Map にあるので、profiles（SvelteMap）を読んで変わったら読み直す
	const kind0 = $derived.by(() => {
		void profiles.get(pubkey);
		return profileEvent(pubkey);
	});

	type Row = { key: string; name: string; kind: number; title: string; event: NostrEvent | undefined; ready: boolean };
	const rows = $derived<Row[]>([
		{ key: '0', name: t.profile.eventsProfile, kind: 0, title: t.profile.profileJsonTitle, event: kind0, ready: true },
		{ key: '3', name: t.profile.eventsFollows, kind: 3, title: t.profile.eventsFollowsTitle, event: follows, ready: followsReady },
		{
			key: '10002',
			name: t.profile.eventsRelayList,
			kind: 10002,
			title: t.profile.relayListJsonTitle,
			event: relayList,
			ready: relayListReady
		}
	]);

	// ---- 番号で探す ----
	let kindInput = $state('');
	let invalid = $state(false);
	let searching = $state(false);
	let searchedKind = $state<number | undefined>();
	let found = $state.raw<NostrEvent[]>([]);
	let abort: AbortController | undefined;

	/** 置き換えられるイベント（kind:0・3・10000〜19999）は最新の1件、アドレスで指すもの（30000〜39999）は d ごとに最新 */
	function latestOnly(kind: number, events: NostrEvent[]): NostrEvent[] {
		const sorted = [...events].sort((a, b) => b.created_at - a.created_at);
		const replaceable = kind === 0 || kind === 3 || (kind >= 10000 && kind < 20000);
		const addressable = kind >= 30000 && kind < 40000;
		if (!replaceable && !addressable) return sorted.slice(0, MAX);
		const seen = new Set<string>();
		return sorted
			.filter((e) => {
				const k = addressable ? dTag(e) : '';
				if (seen.has(k)) return false;
				seen.add(k);
				return true;
			})
			.slice(0, MAX);
	}

	function dTag(e: NostrEvent): string {
		return e.tags.find((x) => x[0] === 'd')?.[1] ?? '';
	}

	const ephemeral = (kind: number) => kind >= 20000 && kind < 30000;

	async function find(e: SubmitEvent) {
		e.preventDefault();
		const text = kindInput.trim();
		const kind = Number(text);
		invalid = !/^\d+$/.test(text) || kind > 65535;
		if (invalid) return;
		abort?.abort();
		const ctrl = new AbortController();
		abort = ctrl;
		searchedKind = kind;
		found = [];
		if (ephemeral(kind)) return;
		searching = true;
		const events = await fetchEvents(
			{ kinds: [kind], authors: [pubkey], limit: MAX },
			{ relays: relays(), withDefault: true, timeout: 5000, signal: ctrl.signal }
		);
		if (abort !== ctrl) return;
		found = latestOnly(
			kind,
			events.filter((ev) => ev.pubkey === pubkey && ev.kind === kind)
		);
		searching = false;
	}

	// 閉じたら探している途中のものを止める
	$effect(() => {
		if (open) return;
		abort?.abort();
		abort = undefined;
		searching = false;
	});

	/** 見つかったイベントの行の名前（アドレスで指すものは d、ふつうのものは本文の頭） */
	function foundLabel(e: NostrEvent): string {
		if (e.kind >= 30000 && e.kind < 40000) return `d：${dTag(e) || '（空）'}`;
		const head = e.content.replace(/\s+/g, ' ').trim();
		if (!head || e.kind === 0 || e.kind === 3 || (e.kind >= 10000 && e.kind < 20000)) return `kind:${e.kind}`;
		return head.length > 40 ? `${head.slice(0, 40)}…` : head;
	}
</script>

<Sheet bind:open title={t.profile.eventsTitle(name)}>
	<ul class="rows">
		{#each rows as r (r.key)}
			{@const state = r.event
				? t.profile.eventsUpdated(absoluteTime(r.event.created_at, clock.now))
				: r.ready
					? t.profile.eventsNotFound
					: t.profile.eventsLoading}
			<li>
				{#if r.event}
					{@const ev = r.event}
					<button
						type="button"
						class="row"
						aria-label={t.profile.eventsRowAria(r.name, r.kind, state)}
						onclick={() => showEventInfo(ev, r.title)}
					>
						<span class="name">{r.name}<span class="kind">kind:{r.kind}</span></span>
						<span class="when">{state}</span>
						<Icon name="code" size="1.05em" />
					</button>
				{:else}
					<div class="row none">
						<span class="name">{r.name}<span class="kind">kind:{r.kind}</span></span>
						<span class="when">{state}</span>
					</div>
				{/if}
			</li>
		{/each}
	</ul>

	<form class="find" onsubmit={find}>
		<h3 id="{uid}-find">{t.profile.eventsFindHeading}</h3>
		<div class="find-row">
			<label for="{uid}-kind" class="prefix">kind:</label>
			<input
				id="{uid}-kind"
				type="text"
				inputmode="numeric"
				autocomplete="off"
				enterkeyhint="search"
				aria-label={t.profile.eventsFindLabel}
				aria-invalid={invalid}
				aria-describedby="{uid}-find-note"
				bind:value={kindInput}
			/>
			<button type="submit" class="go" disabled={searching}
				><Icon name="search" size="1em" />{t.profile.eventsFindButton}</button
			>
		</div>
		<p class="note" id="{uid}-find-note">{t.profile.eventsFindNote}</p>
		<p class="note" role="status">
			{#if invalid}
				{t.profile.eventsFindInvalid}
			{:else if searchedKind !== undefined && ephemeral(searchedKind)}
				{t.profile.eventsFindEphemeral}
			{:else if searching}
				{t.profile.eventsLoading}
			{:else if searchedKind !== undefined}
				{found.length === 0
					? t.profile.eventsFindNone(searchedKind)
					: t.profile.eventsFindCount(searchedKind, found.length, MAX)}
			{/if}
		</p>
		{#if found.length > 0}
			<ul class="rows">
				{#each found as ev (ev.id)}
					{@const state = t.profile.eventsUpdated(absoluteTime(ev.created_at, clock.now))}
					<li>
						<button
							type="button"
							class="row"
							aria-label={t.profile.eventsRowAria(foundLabel(ev), ev.kind, state)}
							onclick={() => showEventInfo(ev)}
						>
							<span class="name">{foundLabel(ev)}<span class="kind">kind:{ev.kind}</span></span>
							<span class="when">{state}</span>
							<Icon name="code" size="1.05em" />
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</form>
</Sheet>

<style>
	.rows {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.3rem;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		width: 100%;
		font: inherit;
		font-size: 0.9rem;
		text-align: left;
		padding: 0.45rem 0.7rem;
		border-radius: var(--r-s);
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text);
		min-height: 44px;
	}
	button.row {
		cursor: pointer;
	}
	button.row:hover {
		background: var(--surface-2);
	}
	.row.none {
		color: var(--muted);
	}
	.name {
		flex: 1;
		min-width: 0;
		display: grid;
		overflow-wrap: anywhere;
	}
	.kind {
		font-size: 0.75rem;
		color: var(--muted);
	}
	.when {
		flex: none;
		font-size: 0.78rem;
		color: var(--muted);
		white-space: nowrap;
	}
	.find {
		margin-top: 1rem;
		padding-top: 0.8rem;
		border-top: 1px solid var(--border);
		display: grid;
		gap: 0.45rem;
	}
	h3 {
		margin: 0;
		font-size: 0.85rem;
	}
	.find-row {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		flex-wrap: wrap;
	}
	.prefix {
		font-size: 0.9rem;
		color: var(--muted);
	}
	input {
		width: 7.5em;
		font: inherit;
		font-size: 16px;
		padding: 0.35rem 0.55rem;
		border: 1px solid var(--border-strong);
		border-radius: var(--r-s);
		background: var(--surface);
		color: var(--text);
		min-height: 40px;
	}
	input[aria-invalid='true'] {
		border-color: var(--danger, var(--border-strong));
		border-width: 2px;
	}
	.go {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		font: inherit;
		font-size: 0.85rem;
		padding: 0.3rem 0.9rem;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		min-height: 40px;
	}
	.go:disabled {
		opacity: 0.6;
		cursor: default;
	}
	.note {
		margin: 0;
		color: var(--muted);
		font-size: 0.8rem;
		line-height: 1.6;
	}
	.note:empty {
		display: none;
	}
</style>
