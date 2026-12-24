<script lang="ts">
	// 設定画面の「文字」：アプリの文字の大きさ（1px ずつ）と書体（端末の標準か Google Fonts の日本語対応の書体）
	import { onDestroy, untrack } from 'svelte';
	import { settings } from '../stores/settings.svelte';
	import { toast } from '../stores/ui.svelte';
	import { t } from '../i18n';
	import {
		clearFontCache,
		fetchFontList,
		fontCacheBytes,
		fontExists,
		formatBytes,
		loadFontSample,
		setFontLink
	} from '../fonts/appFont';
	import {
		FONT_SIZE_DEFAULT,
		FONT_SIZE_MAX,
		FONT_SIZE_MIN,
		fontCssUrl,
		fontFamilyCss,
		SAMPLE_TEXT,
		sampleFamily,
		searchFonts,
		validFamily,
		type WebFont
	} from '../fonts/webFonts';

	const PREVIEW_LINK = 'okra-font-preview';

	// ---- 大きさ（すぐ効かせる） ----
	function stepSize(d: number) {
		settings.fontSize = Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, settings.fontSize + d));
	}

	// ---- 書体（見本で確かめてから「この書体にする」で効かせる） ----
	let mode = $state<'system' | 'google'>(untrack(() => (settings.appFont ? 'google' : 'system')));
	let candidate = $state<WebFont | null>(untrack(() => settings.appFont));
	let query = $state('');
	let list = $state<WebFont[] | null>(null);
	let listFailed = $state(false);
	let checking = $state(false);
	let checkMessage = $state('');

	$effect(() => {
		if (mode !== 'google' || list) return;
		let cancelled = false;
		fetchFontList().then((l) => {
			if (cancelled) return;
			list = l;
			listFailed = l.length === 0;
		});
		return () => {
			cancelled = true;
		};
	});

	const results = $derived(list ? searchFonts(list, query) : []);

	// ---- 候補の見本（一覧で見えている候補の分だけ読み込む。モバイル用の間も出す） ----
	let listEl = $state<HTMLUListElement>();
	let sampleReady = $state<Record<string, boolean>>({});

	function lazySample(node: HTMLElement, family: string) {
		if (typeof IntersectionObserver === 'undefined') {
			void showSample(family);
			return;
		}
		const io = new IntersectionObserver(
			(entries) => {
				if (!entries.some((e) => e.isIntersecting)) return;
				io.disconnect();
				void showSample(family);
			},
			{ root: listEl, rootMargin: '80px 0px' }
		);
		io.observe(node);
		return { destroy: () => io.disconnect() };
	}

	async function showSample(family: string) {
		if (await loadFontSample(family)) sampleReady[family] = true;
	}
	/** 見本に使う書体（null は端末の標準） */
	const previewFont = $derived(mode === 'google' ? candidate : null);
	const current = $derived(settings.appFont);
	const unchanged = $derived((previewFont?.family ?? null) === (current?.family ?? null));

	// 見本の書体を読み込む（アプリ全体には効かせない）
	$effect(() => {
		setFontLink(PREVIEW_LINK, previewFont ? fontCssUrl(previewFont) : null);
	});
	onDestroy(() => setFontLink(PREVIEW_LINK, null));

	/** 一覧が読めなかったとき：入れた書体名が Google Fonts にあるか確かめる */
	async function checkTyped() {
		const family = query.trim().replace(/\s+/g, ' ');
		checkMessage = '';
		if (!validFamily(family)) {
			checkMessage = t.font.badFamily;
			return;
		}
		checking = true;
		const font = { family, weights: [] };
		const ok = await fontExists(font);
		checking = false;
		if (ok) candidate = font;
		else checkMessage = t.font.notFound(family);
	}

	function apply() {
		settings.appFont = previewFont ? { ...previewFont, weights: [...previewFont.weights] } : null;
		toast(previewFont ? t.font.toastChanged(previewFont.family) : t.font.toastReset);
		void refreshCache();
	}

	// ---- 書体のキャッシュ ----
	let cacheInfo = $state<{ files: number; bytes: number } | null>(null);
	let clearing = $state(false);
	async function refreshCache() {
		cacheInfo = await fontCacheBytes();
	}
	$effect(() => {
		void refreshCache();
	});
	async function clearCache() {
		clearing = true;
		try {
			await clearFontCache();
			toast(t.font.toastCacheCleared);
		} finally {
			clearing = false;
			await refreshCache();
		}
	}
</script>

<p class="muted small">{t.font.deviceOnly}</p>

<h3 id="font-size-heading">{t.font.size}</h3>
<div class="size" role="group" aria-labelledby="font-size-heading">
	<button type="button" aria-label={t.font.smaller} disabled={settings.fontSize <= FONT_SIZE_MIN} onclick={() => stepSize(-1)}
		>−</button
	>
	<input
		type="range"
		min={FONT_SIZE_MIN}
		max={FONT_SIZE_MAX}
		step="1"
		aria-label={t.font.sizeLabel}
		aria-valuetext="{settings.fontSize}px"
		bind:value={settings.fontSize}
	/>
	<button type="button" aria-label={t.font.larger} disabled={settings.fontSize >= FONT_SIZE_MAX} onclick={() => stepSize(1)}
		>＋</button
	>
	<output>{settings.fontSize}px</output>
</div>
{#if settings.fontSize !== FONT_SIZE_DEFAULT}
	<button type="button" class="ghost small-button" onclick={() => (settings.fontSize = FONT_SIZE_DEFAULT)}
		>{t.font.resetSize(FONT_SIZE_DEFAULT)}</button
	>
{/if}
<p class="muted small">{t.font.sizeHint(FONT_SIZE_MIN, FONT_SIZE_MAX)}</p>

<h3>{t.font.font}</h3>
<p class="muted small">
	{t.font.current(current ? current.family : t.font.system)}{#if current && settings.dataSaver}{t.font.currentInSaver}{/if}
</p>
<fieldset class="mode">
	<legend class="visually-hidden">{t.font.mode}</legend>
	<label class="radio"><input type="radio" name="font-mode" value="system" bind:group={mode} /> {t.font.system}</label>
	<label class="radio"><input type="radio" name="font-mode" value="google" bind:group={mode} /> {t.font.google}</label>
</fieldset>

{#if mode === 'google'}
	<input
		type="search"
		class="search"
		placeholder={t.font.searchPlaceholder}
		autocomplete="off"
		autocapitalize="off"
		spellcheck="false"
		aria-label={t.font.familyLabel}
		bind:value={query}
		oninput={() => (checkMessage = '')}
	/>
	{#if !list}
		<p class="muted small">{t.font.listLoading}</p>
	{:else if listFailed}
		<p class="muted small">{t.font.listFailed}</p>
		<button type="button" disabled={checking || !query.trim()} onclick={checkTyped}
			>{checking ? t.font.checking : t.font.check}</button
		>
		{#if checkMessage}<p class="error small" role="status">{checkMessage}</p>{/if}
	{:else}
		<p class="muted small">{t.font.listCount(list.length, results.length)}</p>
		<ul class="fonts" aria-label={t.font.list} bind:this={listEl}>
			{#each results as f (f.family)}
				<li>
					<button
						type="button"
						class="font"
						aria-pressed={candidate?.family === f.family}
						onclick={() => (candidate = f)}
						use:lazySample={f.family}
					>
						<span class="family">{f.family}</span>
						<span
							class="sample"
							class:ready={sampleReady[f.family]}
							aria-hidden="true"
							style:font-family="'{sampleFamily(f.family)}', var(--font-system)">{SAMPLE_TEXT}</span
						>
					</button>
				</li>
			{:else}
				<li class="muted small">{t.common.notFound}</li>
			{/each}
		</ul>
	{/if}
{/if}

<div class="preview-label muted small">
	{t.font.sample(previewFont ? previewFont.family : t.font.system, settings.fontSize)}
</div>
<div
	class="preview"
	style:font-size="{settings.fontSize}px"
	style:font-family={previewFont ? `${fontFamilyCss(previewFont.family)}, var(--font-system)` : 'var(--font-system)'}
>
	<p><b>okra</b> <span class="muted">{t.font.sampleMeta}</span></p>
	<p>{t.font.sampleText}</p>
	<p><b>{t.font.sampleBold}</b><span class="muted">{t.font.sampleMuted}</span></p>
</div>
{#if mode === 'google' && !candidate}
	<p class="muted small">{t.font.sampleHint}</p>
{/if}
{#if settings.dataSaver && previewFont}
	<p class="muted small">{t.font.sampleInSaver}</p>
{/if}
<div class="actions">
	<button type="button" class="primary" disabled={unchanged || (mode === 'google' && !candidate)} onclick={apply}
		>{mode === 'google' ? t.font.apply : t.font.reset}</button
	>
</div>

<h3>{t.font.cache}</h3>
<p class="muted small">
	{t.font.cacheHint}
</p>
<p class="small">
	{#if cacheInfo}
		{t.font.cacheSize(cacheInfo.files, formatBytes(cacheInfo.bytes))}
	{:else}
		{t.font.cacheUnknown}
	{/if}
</p>
<button type="button" disabled={clearing || cacheInfo?.files === 0} onclick={clearCache}>{t.font.clearCache}</button>

<style>
	h3 {
		margin: 0.8rem 0 0.4rem;
		font-size: 0.9rem;
	}
	.muted {
		color: var(--muted);
	}
	.small {
		font-size: 0.8rem;
		overflow-wrap: anywhere;
	}
	.error {
		color: var(--danger);
	}
	p {
		margin: 0.4rem 0;
	}
	button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.25rem;
		font: inherit;
		padding: 0.35rem 0.8rem;
		border-radius: var(--r-s);
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		min-height: 36px;
	}
	button:disabled {
		opacity: 0.45;
		cursor: default;
	}
	.ghost {
		border-color: transparent;
	}
	.small-button {
		font-size: 0.85rem;
		padding-left: 0.4rem;
		padding-right: 0.4rem;
	}
	.primary {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--on-accent);
		font-weight: 600;
	}
	.size {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.size button {
		flex: none;
		width: 44px;
		min-height: 44px;
		padding: 0;
		font-size: 1.1rem;
	}
	.size input {
		flex: 1;
		min-width: 0;
		accent-color: var(--accent);
	}
	.size output {
		flex: none;
		min-width: 3.2em;
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
	.mode {
		border: none;
		margin: 0.2rem 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1.2rem;
	}
	.radio {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		min-height: 44px;
	}
	.radio input {
		width: 1.1rem;
		height: 1.1rem;
		accent-color: var(--accent);
	}
	.search {
		font: inherit;
		font-size: 0.9rem;
		padding: 0.4rem 0.6rem;
		border-radius: var(--r-s);
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		width: 100%;
		box-sizing: border-box;
	}
	.fonts {
		list-style: none;
		margin: 0.4rem 0;
		padding: 0.25rem;
		display: grid;
		gap: 0.25rem;
		max-height: 14rem;
		overflow-y: auto;
		border: 1px solid var(--border);
		border-radius: var(--r-s);
	}
	.font {
		width: 100%;
		justify-content: space-between;
		gap: 0.6rem;
		text-align: left;
		border-color: transparent;
	}
	.family {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.sample {
		flex: none;
		font-size: 1.15em;
		font-weight: 400;
		/* 読み込むまでは薄くして、端末の書体の見本と見分ける */
		opacity: 0.25;
		transition: opacity 0.2s;
	}
	.sample.ready {
		opacity: 1;
	}
	.font[aria-pressed='true'] {
		background: var(--accent-soft);
		border-color: var(--accent);
		font-weight: 600;
	}
	.preview-label {
		margin-top: 0.8rem;
	}
	.preview {
		margin-top: 0.3rem;
		padding: 0.6rem 0.8rem;
		border: 1px solid var(--border);
		border-radius: var(--r-s);
		background: var(--surface);
		line-height: 1.5;
	}
	.preview p {
		margin: 0.2rem 0;
	}
	.actions {
		margin-top: 0.6rem;
	}
</style>
