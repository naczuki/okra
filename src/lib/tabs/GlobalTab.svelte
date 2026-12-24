<script lang="ts">
	import { hasNsec } from '../nostr/links';
	import { revealOpened, tabHead } from '../components/tabHead';
	import Icon from '../components/Icon.svelte';
	import FeedList from '../components/FeedList.svelte';
	import Note from '../components/Note.svelte';
	import PeekTimeline from '../components/PeekTimeline.svelte';
	import { globalFeed } from '../nostr/feeds.svelte';
	import { normalizeRelayUrl, relayKey } from '../nostr/relays';
	import { session } from '../nostr/session.svelte';
	import type { NostrEvent } from '../nostr/types';
	import { settings } from '../stores/settings.svelte';
	import { toast } from '../stores/ui.svelte';
	import { provideTimelineSource } from '../stores/timelineSource';
	import { t } from '../i18n';

	// shown：今このタブを出しているか。グローバルは読み込みリレー全部の投稿が流れ込むので、離れたら読み込みを止める
	let { shown }: { shown: boolean } = $props();

	// 「前後のタイムライン」も、そのとき選んでいるリレーで出す
	provideTimelineSource(() => ({ type: 'global', relays: [...settings.globalRelays] }));

	// 出している間だけ読み込む。離れたら止めて（新着の購読も外す）、戻ったら読み直す。
	// 一度開いたあとずっと流れ込み続けて、1分に約140KB（ホームだけなら約3KB）受け取っていた（2026-12-04）
	const japanese = $derived(settings.globalView === 'japanese');
	let aboutOpen = $state(false);

	$effect(() => {
		if (!shown || !session.ready || japanese) return;
		void globalFeed.start();
		return () => globalFeed.stop();
	});

	const short = (url: string) => url.replace(/^wss:\/\//, '').replace(/\/+$/, '');

	// 読み込みリレー（設定でリレーリストを変えたらすぐ反映する）
	const reading = $derived(session.relays.filter((r) => r.read).map((r) => r.url));
	// 候補：読み込みリレー＋自分で足したリレー（選んでいるものも必ず入れる）
	const candidates = $derived.by(() => {
		const out: string[] = [];
		const seen = new Set<string>();
		for (const url of [...reading, ...settings.globalExtraRelays, ...settings.globalRelays]) {
			const key = relayKey(url);
			if (seen.has(key)) continue;
			seen.add(key);
			out.push(url);
		}
		return out;
	});
	const selectedKeys = $derived(new Set(settings.globalRelays.map(relayKey)));
	const readingKeys = $derived(new Set(reading.map(relayKey)));
	const label = $derived(
		settings.globalRelays.length === 0
			? t.nav.globalAll
			: settings.globalRelays.map(short).join('、')
	);

	let open = $state(false);
	let input = $state('');

	function reload() {
		if (globalFeed.started) void globalFeed.restart();
	}

	function selectAll() {
		if (settings.globalRelays.length === 0) return;
		settings.globalRelays = [];
		reload();
	}

	function toggle(url: string) {
		const key = relayKey(url);
		settings.globalRelays = selectedKeys.has(key)
			? settings.globalRelays.filter((r) => relayKey(r) !== key)
			: [...settings.globalRelays, url];
		reload();
	}

	function add(e: SubmitEvent) {
		e.preventDefault();
		const text = input.trim();
		if (!text) return;
		// https のページからは ws:// につなげないので wss:// だけ。wss:// を省いたときは補う
		const url = normalizeRelayUrl(/^[a-z]+:\/\//i.test(text) ? text : `wss://${text}`);
		// 秘密鍵（nsec）を貼ったときに wss:// を補ってリレーとしてつながないよう、nsec が入っていたら弾く
		if (!url || !url.startsWith('wss://') || hasNsec(text)) {
			toast(t.nav.toastRelayUrl, true);
			return;
		}
		const key = relayKey(url);
		if (!readingKeys.has(key) && !settings.globalExtraRelays.some((r) => relayKey(r) === key)) {
			settings.globalExtraRelays = [...settings.globalExtraRelays, url];
		}
		if (!selectedKeys.has(key)) {
			settings.globalRelays = [...settings.globalRelays, url];
			reload();
		}
		input = '';
	}

	function removeExtra(url: string) {
		const key = relayKey(url);
		settings.globalExtraRelays = settings.globalExtraRelays.filter((r) => relayKey(r) !== key);
		if (selectedKeys.has(key)) {
			settings.globalRelays = settings.globalRelays.filter((r) => relayKey(r) !== key);
			reload();
		}
	}
</script>

<!-- 見出し（すべて｜日本語・ⓘ・リレーの選択の行）はスクロールしても上に固定する。
	開いたときだけ出る説明・リレーの選択は大きいので、固定せず後ろに置く（開いたら見える所までスクロールする） -->
<div class="tab-head" {@attach tabHead}>
	<div class="views-row">
		<div class="views" role="group" aria-label={t.peek.globalViewLabel}>
			<button type="button" aria-pressed={!japanese} onclick={() => (settings.globalView = 'all')}>{t.peek.globalAll}</button>
			<button type="button" aria-pressed={japanese} onclick={() => (settings.globalView = 'japanese')}
				>{t.peek.globalJapanese}</button
			>
		</div>
		<!-- 日本語TL の説明は、毎日見る人には要らないので ⓘ を押したときだけ出す（開いたかは覚えない） -->
		<button
			type="button"
			class="about-btn"
			aria-label={t.peek.globalAbout}
			title={t.peek.globalAbout}
			aria-expanded={aboutOpen}
			aria-controls="global-peek-about"
			onclick={() => (aboutOpen = !aboutOpen)}><Icon name="info" size="1.25em" /></button
		>
	</div>
	{#if !japanese}
		<button
			type="button"
			class="summary"
			aria-expanded={open}
			aria-controls="global-relays-pick"
			onclick={() => (open = !open)}
		>
			<span class="label">{t.nav.globalLabel(label)}</span>
			<Icon name={open ? 'chevron-up' : 'chevron-down'} size="1.1em" />
		</button>
	{/if}
</div>
{#if aboutOpen}
	<div class="about" id="global-peek-about" {@attach revealOpened}>
		<h2>{t.peek.title}</h2>
		<p>{t.peek.explain}</p>
	</div>
{/if}

{#if japanese}
	<!-- のぞく TL と同じ中身。ログイン中に毎日見る場所なので画像はぼかさない（紹介前の確かめは /nozoku で、そちらはぼかす） -->
	<PeekTimeline active={shown} blur={false} about={false} />
{:else}
{#if open}
<div class="relays" id="global-relays-pick" {@attach revealOpened}>
	<div class="chips" role="group" aria-label={t.nav.globalRelays}>
		<button type="button" class="chip" aria-pressed={settings.globalRelays.length === 0} onclick={selectAll}>
			{t.nav.globalAll}
		</button>
		{#each candidates as url (relayKey(url))}
			{@const extra = !readingKeys.has(relayKey(url))}
			<span class="chip-wrap">
				<button
					type="button"
					class="chip"
					aria-pressed={selectedKeys.has(relayKey(url))}
					onclick={() => toggle(url)}>{short(url)}</button
				>
				{#if extra}
					<button
						type="button"
						class="remove"
						aria-label={t.nav.globalRemove(short(url))}
						title={t.nav.globalRemoveTip}
						onclick={() => removeExtra(url)}><Icon name="close" size="0.95em" /></button
					>
				{/if}
			</span>
		{/each}
	</div>
	<form class="add" onsubmit={add}>
		<input
			type="text"
			bind:value={input}
			placeholder={t.nav.globalOtherPlaceholder}
			aria-label={t.nav.globalOtherLabel}
			autocapitalize="off"
			autocomplete="off"
			spellcheck="false"
			enterkeyhint="done"
		/>
		<button type="submit">{t.nav.globalAdd}</button>
	</form>
</div>
{/if}

<FeedList
	feed={globalFeed}
	items={globalFeed.items}
	loading={globalFeed.loading}
	exhausted={globalFeed.exhausted}
	onmore={() => globalFeed.loadMore()}
>
	{#snippet item(event: NostrEvent)}
		<Note {event} />
	{/snippet}
</FeedList>
{/if}

<style>
	/* リレーTL｜日本語TL。選んでいる方は白く浮かせ、太字・枠でも分かるように（色だけに頼らない） */
	.tab-head {
		border-bottom: 1px solid var(--border);
	}
	.views-row {
		display: flex;
		align-items: center;
		gap: 0.25rem;
		margin: 0.5rem 0.5rem 0.5rem 1rem;
	}
	.views {
		flex: 1;
		display: flex;
		gap: 2px;
		padding: 3px;
		border-radius: var(--r-s);
		background: var(--bg);
		border: 1px solid var(--border);
	}
	.views button {
		flex: 1;
		font: inherit;
		font-size: 0.85rem;
		min-height: 32px;
		padding: 0.2rem 0.6rem;
		border-radius: 4px;
		border: 1px solid transparent;
		background: none;
		color: var(--muted);
		cursor: pointer;
	}
	.views button[aria-pressed='true'] {
		background: var(--surface);
		border-color: var(--border-strong);
		color: var(--text);
		font-weight: 700;
		box-shadow: 0 1px 2px rgb(0 0 0 / 0.12);
	}
	.about-btn {
		flex: none;
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		border: none;
		border-radius: 50%;
		background: none;
		color: var(--muted);
		cursor: pointer;
	}
	.about-btn[aria-expanded='true'] {
		color: var(--text);
		background: var(--surface-2);
	}
	.about-btn:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	.about {
		padding: 0.6rem 1rem;
		border-bottom: 1px solid var(--border);
	}
	.about h2 {
		margin: 0;
		font-size: var(--fs-m);
	}
	.about p {
		margin: 0.15rem 0 0;
		color: var(--muted);
		font-size: var(--fs-s);
		line-height: 1.6;
	}
	.views button:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}
	.relays {
		padding-top: 0.5rem;
		border-bottom: 1px solid var(--border);
		font-size: 0.85rem;
	}
	.summary {
		all: unset;
		box-sizing: border-box;
		border-top: 1px solid var(--border);
		font-size: 0.85rem;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		width: 100%;
		padding: 0.5rem 1rem;
		color: var(--muted);
		cursor: pointer;
	}
	.summary:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	.label {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		padding: 0 1rem 0.5rem;
	}
	.chip-wrap {
		display: inline-flex;
		align-items: center;
	}
	.chip {
		font: inherit;
		font-size: 0.82rem;
		padding: 0.25rem 0.7rem;
		border-radius: 999px;
		border: 1px solid var(--border);
		background: none;
		color: var(--text);
		cursor: pointer;
		min-height: 32px;
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.chip[aria-pressed='true'] {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--on-accent);
	}
	.remove {
		font: inherit;
		border: none;
		background: none;
		color: var(--muted);
		cursor: pointer;
		min-width: 28px;
		min-height: 32px;
	}
	.add {
		display: flex;
		gap: 0.4rem;
		padding: 0 1rem 0.4rem;
	}
	.add input {
		flex: 1;
		min-width: 0;
		/* iPhone で入力欄が拡大されないよう 16px 以上 */
		font: inherit;
		font-size: 16px;
		padding: 0.3rem 0.6rem;
		border-radius: var(--r-s);
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
	}
	.add button {
		font: inherit;
		padding: 0.3rem 0.8rem;
		border-radius: var(--r-s);
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
	}
</style>
