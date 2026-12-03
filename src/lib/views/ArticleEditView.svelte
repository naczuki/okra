<script lang="ts">
	// 記事（長文記事 NIP-23 kind:30023）を書く・書き直す画面。2026-12-03 にユーザーと決めた形：
	// - 入口は自分のプロフィールの記事タブの「記事を書く」と、自分の記事の「その他」の「書き直す」
	// - 本文は Markdown。広い画面では本文と見た目を左右に並べ、狭い画面では「書く」「見た目」のタブで切り替える
	// - 書いている間はこの端末に下書きを自動で残す（リレーには送らない。stores/articleDrafts）
	// - 「公開する…」は一度確かめてから送る。書き直しでは最初に公開した日（published_at）を引き継ぐ
	import { onDestroy } from 'svelte';
	import ViewFrame from './ViewFrame.svelte';
	import Icon from '../components/Icon.svelte';
	import MarkdownBody from '../components/MarkdownBody.svelte';
	import { auth } from '../stores/auth.svelte';
	import { closeView, replaceView } from '../stores/nav.svelte';
	import { confirmAction } from '../stores/confirm.svelte';
	import { confirmNsec } from '../stores/nsecGuard';
	import { settings } from '../stores/settings.svelte';
	import { errorText, toast } from '../stores/ui.svelte';
	import {
		draftOfAddress,
		findDraft,
		isBlankForm,
		newDraftId,
		removeDraft,
		saveDraft
	} from '../stores/articleDrafts.svelte';
	import {
		ARTICLE_KIND,
		articleFormOf,
		buildArticle,
		emptyArticleForm,
		isValidD,
		newArticleD,
		type ArticleForm
	} from '../nostr/articleEdit';
	import { parseAddress } from '../nostr/article';
	import { addressCache, addressKey, putAddressable, requestAddress } from '../nostr/cache.svelte';
	import { fetchEvents, publish, withClientTag, writeRelays } from '../nostr/client';
	import { uploadFile } from '../nostr/upload';
	import { isSafeUrl } from '../nostr/tags';
	import { t } from '../i18n';

	let { draft, address }: { draft?: string; address?: string } = $props();

	const uid = $props.id();
	const pubkey = $derived(auth.pubkey);
	// 書き直せるのは自分の記事だけ
	const target = $derived.by(() => {
		const a = address ? parseAddress(address) : undefined;
		return a && a.kind === ARTICLE_KIND && a.pubkey === pubkey ? a : undefined;
	});
	const rewriting = $derived(!!address);
	const prev = $derived(address ? addressCache.get(address) : undefined);

	// ---- 開いたときの中身：下書き → 書き直す記事 → 空 ----
	// 開いたあとに props が変わることは無い（変わるときは画面ごと作り直す。nav の viewKey）
	// svelte-ignore state_referenced_locally
	const initialDraft = auth.pubkey
		? draft
			? findDraft(auth.pubkey, draft)
			: address
				? draftOfAddress(auth.pubkey, address)
				: undefined
		: undefined;
	// svelte-ignore state_referenced_locally
	const draftId = initialDraft?.id ?? draft ?? newDraftId();
	let form = $state<ArticleForm>(initialDraft ? { ...emptyArticleForm(), ...initialDraft.form } : emptyArticleForm());
	/** 書き直す記事を読み込んで入力欄に入れたか（下書きから始めたときは入れない） */
	// svelte-ignore state_referenced_locally
	let filled = $state(!address || !!initialDraft);
	let savedAt = $state<number | undefined>(initialDraft?.updatedAt);

	$effect(() => {
		if (target) requestAddress(target.kind, target.pubkey, target.identifier);
	});
	$effect(() => {
		if (filled || !prev) return;
		form = articleFormOf(prev);
		// 開いただけでは下書きを残さない
		lastSaved = JSON.stringify(form);
		filled = true;
	});

	// ---- 下書きを自動で残す（打つのが止まって少ししたら） ----
	const AUTOSAVE_MS = 1500;
	let timer: ReturnType<typeof setTimeout> | undefined;
	// svelte-ignore state_referenced_locally
	let lastSaved = JSON.stringify(form);

	function flush(force = false) {
		clearTimeout(timer);
		timer = undefined;
		const pk = auth.pubkey;
		if (!pk || !filled) return false;
		const snap = $state.snapshot(form);
		const json = JSON.stringify(snap);
		if (!force && json === lastSaved) return false;
		if (isBlankForm(snap)) return false;
		const now = Date.now();
		saveDraft(pk, { id: draftId, address, form: snap, updatedAt: now });
		lastSaved = json;
		savedAt = now;
		return true;
	}

	$effect(() => {
		void JSON.stringify(form);
		if (!filled) return;
		clearTimeout(timer);
		timer = setTimeout(() => flush(), AUTOSAVE_MS);
	});
	onDestroy(() => {
		if (!published) flush();
	});

	function saveNow() {
		flush(true);
		toast(t.articleEdit.toastDraftSaved);
	}

	function back() {
		flush();
		closeView();
	}

	const savedText = $derived(
		savedAt
			? t.articleEdit.savedAt(new Date(savedAt).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }))
			: ''
	);

	// ---- 書く／見た目：広い画面では左右に並べる ----
	/**
	 * 書く画面の幅がこれ以上なら左右に並べる（文字の大きさの倍数。文字 15px で 870px）。
	 * 端末の種類ではなく、今の画面の幅で決める（ウィンドウを狭めればタブに戻る）。
	 * 文字を大きくしたときに本文の欄が狭くなりすぎないよう、文字の大きさに合わせる
	 */
	const SIDE_EM = 58;
	let width = $state(0);
	let rem = $state(16);
	$effect(() => {
		void width;
		rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
	});
	const side = $derived(width >= SIDE_EM * rem);
	let mode = $state<'write' | 'view'>('write');

	function onTabKey(e: KeyboardEvent) {
		if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
		e.preventDefault();
		mode = mode === 'write' ? 'view' : 'write';
		if (e.key === 'Home') mode = 'write';
		if (e.key === 'End') mode = 'view';
		document.getElementById(`${uid}-tab-${mode}`)?.focus();
	}

	// ---- 書式の道具 ----
	let textarea = $state<HTMLTextAreaElement>();

	/** 選んでいる所を前後の文字で囲む。行の頭に付けるもの（見出し・引用）は行の頭に入れる */
	function wrap(before: string, after = '', lineStart = false) {
		const el = textarea;
		if (!el) return;
		const s = el.selectionStart;
		const e = el.selectionEnd;
		const value = form.content;
		if (lineStart) {
			const head = value.lastIndexOf('\n', s - 1) + 1;
			form.content = value.slice(0, head) + before + value.slice(head);
			const caret = e + before.length;
			queueMicrotask(() => {
				el.focus();
				el.setSelectionRange(caret, caret);
			});
			return;
		}
		const picked = value.slice(s, e);
		form.content = value.slice(0, s) + before + picked + after + value.slice(e);
		queueMicrotask(() => {
			el.focus();
			// 何も選んでいなければ囲みの中に、選んでいれば囲みのうしろに置く
			const caret = picked ? s + before.length + picked.length + after.length : s + before.length;
			el.setSelectionRange(caret, caret);
		});
	}

	/** 見出し：押すたびに、カーソルのある行を ## → ### → 見出しなし の順に変える */
	function cycleHeading() {
		const el = textarea;
		if (!el) return;
		const s = el.selectionStart;
		const value = form.content;
		const head = value.lastIndexOf('\n', s - 1) + 1;
		const mark = /^#{1,6} /.exec(value.slice(head))?.[0] ?? '';
		const next = mark === '## ' ? '### ' : mark === '### ' ? '' : '## ';
		form.content = value.slice(0, head) + next + value.slice(head + mark.length);
		const caret = Math.max(head, s + next.length - mark.length);
		queueMicrotask(() => {
			el.focus();
			el.setSelectionRange(caret, caret);
		});
	}

	function insertLink() {
		const el = textarea;
		if (!el) return;
		const s = el.selectionStart;
		const e = el.selectionEnd;
		const picked = form.content.slice(s, e) || t.articleEdit.fmtLink;
		const text = `[${picked}](https://)`;
		form.content = form.content.slice(0, s) + text + form.content.slice(e);
		// URL の所を選んでおく
		const urlStart = s + picked.length + 3;
		queueMicrotask(() => {
			el.focus();
			el.setSelectionRange(urlStart, urlStart + 'https://'.length);
		});
	}

	// ---- 画像（本文に貼る・見出し画像） ----
	let uploading = $state(false);
	let bodyFile = $state<HTMLInputElement>();

	async function upload(e: Event): Promise<string | undefined> {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		uploading = true;
		try {
			return (await uploadFile(file, settings.uploadServer)).url;
		} catch (err) {
			toast(errorText(err), true);
		} finally {
			uploading = false;
		}
	}

	async function pickBodyImage(e: Event) {
		const el = textarea;
		const at = el ? el.selectionEnd : form.content.length;
		const url = await upload(e);
		if (!url) return;
		const text = `![](${url})`;
		const head = at > 0 && form.content[at - 1] !== '\n' ? '\n' : '';
		form.content = form.content.slice(0, at) + head + text + '\n' + form.content.slice(at);
		const caret = at + head.length + text.length + 1;
		queueMicrotask(() => {
			el?.focus();
			el?.setSelectionRange(caret, caret);
		});
	}

	async function pickHeaderImage(e: Event) {
		const url = await upload(e);
		if (url) form.image = url;
	}

	const headerPreview = $derived(isSafeUrl(form.image.trim()) ? form.image.trim() : undefined);

	// ---- 公開 ----
	let busy = $state(false);
	let published = false;
	let showErrors = $state(false);
	/** 送る前に確かめて、もう使われていた記事の名前（直すとエラーを消す） */
	let takenD = $state<string>();
	const dTaken = $derived(takenD !== undefined && takenD === form.d.trim());
	const titleMissing = $derived(!form.title.trim());
	const bodyMissing = $derived(!form.content.trim());
	const dAuto = $derived(newArticleD(form.title));
	const dBad = $derived(!rewriting && form.d !== '' && !isValidD(form.d));
	let detailsOpen = $state(false);

	async function publishArticle() {
		const pk = auth.pubkey;
		if (!pk || busy || uploading) return;
		if (titleMissing || bodyMissing || dBad) {
			showErrors = true;
			if (dBad) detailsOpen = true;
			queueMicrotask(() =>
				document.getElementById(titleMissing ? `${uid}-title` : bodyMissing ? `${uid}-body` : `${uid}-d`)?.focus()
			);
			return;
		}
		if (rewriting && !prev) {
			toast(t.articleEdit.notFound, true);
			return;
		}
		const ok = await confirmAction({
			title: rewriting ? t.articleEdit.confirmRepublishTitle : t.articleEdit.confirmPublishTitle,
			message: t.articleEdit.confirmPublishMessage,
			okLabel: t.articleEdit.confirmPublishOk
		});
		if (!ok) return;
		if (!(await confirmNsec('publish', form.title, form.content, form.summary))) return;
		busy = true;
		try {
			const snap = $state.snapshot(form);
			if (!rewriting) {
				const typed = snap.d.trim();
				snap.d = typed || dAuto;
				// 自分で決めた名前は、同じ名前の自分の記事があると上書きしてしまうので、送る前に確かめる
				// （自動で決めた名前は時刻入りなので確かめない）
				const key = addressKey(ARTICLE_KIND, pk, snap.d);
				let taken = addressCache.has(key);
				if (typed && !taken) {
					const found = await fetchEvents([{ kinds: [ARTICLE_KIND], authors: [pk], '#d': [snap.d] }], {
						relays: writeRelays(),
						withDefault: true,
						timeout: 4000
					});
					taken = found.length > 0;
				}
				if (taken) {
					form.d = snap.d;
					takenD = snap.d;
					showErrors = true;
					detailsOpen = true;
					queueMicrotask(() => document.getElementById(`${uid}-d`)?.focus());
					return;
				}
			}
			const params = buildArticle(snap, prev);
			params.tags = withClientTag(params.tags);
			const event = await publish(params);
			putAddressable(event);
			published = true;
			clearTimeout(timer);
			removeDraft(pk, draftId);
			toast(t.articleEdit.toastPublished);
			replaceView({ type: 'article', address: addressKey(ARTICLE_KIND, pk, snap.d) });
		} catch (err) {
			toast(errorText(err), true);
		} finally {
			busy = false;
		}
	}
</script>

<ViewFrame title={rewriting ? t.articleEdit.titleEdit : t.articleEdit.titleNew} onback={back} wide>
	{#if !pubkey}
		<p class="note">{t.articleEdit.loginToWrite}</p>
	{:else if rewriting && !target}
		<p class="note">{t.articleEdit.notFound}</p>
	{:else if !filled}
		<p class="note">{t.articleEdit.loading}</p>
	{:else}
		<form
			class="form"
			bind:clientWidth={width}
			onsubmit={(e) => {
				e.preventDefault();
				void publishArticle();
			}}
		>
			<div class="field">
				<label class="label" for="{uid}-title">{t.articleEdit.title}</label>
				<input
					id="{uid}-title"
					class="title"
					type="text"
					bind:value={form.title}
					aria-invalid={showErrors && titleMissing}
					aria-describedby={showErrors && titleMissing ? `${uid}-title-error` : undefined}
				/>
				{#if showErrors && titleMissing}<p class="error" id="{uid}-title-error">{t.articleEdit.titleRequired}</p>{/if}
			</div>

			{#if !side}
				<div class="tabs" role="tablist" aria-label={t.articleEdit.modeTabs}>
					{#each ['write', 'view'] as const as m (m)}
						<button
							type="button"
							role="tab"
							id="{uid}-tab-{m}"
							aria-selected={mode === m}
							aria-controls="{uid}-pane-{m}"
							tabindex={mode === m ? 0 : -1}
							onclick={() => (mode = m)}
							onkeydown={onTabKey}>{m === 'write' ? t.articleEdit.modeWrite : t.articleEdit.modeView}</button
						>
					{/each}
				</div>
			{/if}

			<div class="split" class:side>
				<div
					class="pane"
					id="{uid}-pane-write"
					hidden={!side && mode !== 'write'}
					role={side ? undefined : 'tabpanel'}
					aria-labelledby={side ? undefined : `${uid}-tab-write`}
				>
					<div class="mdbar" role="toolbar" aria-label={t.articleEdit.format}>
						<button type="button" title={t.articleEdit.fmtHeadingTip} onclick={cycleHeading}>{t.articleEdit.fmtHeading}</button>
						<button type="button" aria-label={t.articleEdit.fmtBold} title={t.articleEdit.fmtBold} onclick={() => wrap('**', '**')}
							><b aria-hidden="true">B</b></button
						>
						<button type="button" onclick={() => wrap('> ', '', true)}>{t.articleEdit.fmtQuote}</button>
						<button type="button" onclick={insertLink}>{t.articleEdit.fmtLink}</button>
						<button type="button" title={t.articleEdit.fmtImageTip} disabled={uploading} onclick={() => bodyFile?.click()}
							><Icon name="image" size={16} />{uploading ? t.articleEdit.uploading : t.articleEdit.fmtImage}</button
						>
						<input class="file" type="file" accept="image/*" tabindex="-1" aria-hidden="true" bind:this={bodyFile} onchange={pickBodyImage} />
					</div>
					<label class="visually-hidden" for="{uid}-body">{t.articleEdit.body}</label>
					<textarea
						id="{uid}-body"
						bind:this={textarea}
						bind:value={form.content}
						placeholder={t.articleEdit.bodyPlaceholder}
						aria-invalid={showErrors && bodyMissing}
						aria-describedby={showErrors && bodyMissing ? `${uid}-body-error` : undefined}
					></textarea>
					{#if showErrors && bodyMissing}<p class="error" id="{uid}-body-error">{t.articleEdit.bodyRequired}</p>{/if}
				</div>
				<div
					class="pane"
					id="{uid}-pane-view"
					hidden={!side && mode !== 'view'}
					role={side ? 'region' : 'tabpanel'}
					aria-label={side ? t.articleEdit.previewHeading : undefined}
					aria-labelledby={side ? undefined : `${uid}-tab-view`}
				>
					{#if side}<p class="label">{t.articleEdit.previewHeading}</p>{/if}
					<div class="preview">
						{#if headerPreview}<img class="header-img" src={headerPreview} alt="" referrerpolicy="no-referrer" />{/if}
						<h1>{form.title.trim() || t.common.untitled}</h1>
						{#if form.content.trim()}
							<MarkdownBody content={form.content} />
						{:else}
							<p class="label">{t.articleEdit.previewEmpty}</p>
						{/if}
					</div>
				</div>
			</div>

			<details class="details" bind:open={detailsOpen}>
				<summary>{t.articleEdit.details}</summary>
				<div class="details-body">
					<div class="field">
						<label class="label" for="{uid}-summary">{t.articleEdit.summary}</label>
						<textarea id="{uid}-summary" class="small" rows="2" bind:value={form.summary} placeholder={t.articleEdit.summaryPlaceholder}
						></textarea>
					</div>
					<div class="field">
						<span class="label" id="{uid}-image-label">{t.articleEdit.image}</span>
						<div class="img-row">
							{#if headerPreview}<img class="thumb" src={headerPreview} alt="" referrerpolicy="no-referrer" />{/if}
							<input
								type="url"
								bind:value={form.image}
								placeholder="https://…"
								aria-label={t.articleEdit.imageUrlLabel}
								inputmode="url"
								autocapitalize="off"
							/>
							<label class="btn" class:disabled={uploading}>
								<input type="file" accept="image/*" disabled={uploading} onchange={pickHeaderImage} />
								{uploading ? t.articleEdit.uploading : t.articleEdit.pickImage}
							</label>
						</div>
					</div>
					<div class="field">
						<label class="label" for="{uid}-topics">{t.articleEdit.topics}</label>
						<input id="{uid}-topics" type="text" bind:value={form.topics} placeholder={t.articleEdit.topicsPlaceholder} />
					</div>
					<div class="field">
						<label class="label" for="{uid}-d">{t.articleEdit.d}</label>
						<input
							id="{uid}-d"
							class="mono"
							type="text"
							bind:value={form.d}
							placeholder={dAuto}
							readonly={rewriting}
							autocapitalize="off"
							spellcheck="false"
							aria-invalid={showErrors && (dBad || dTaken)}
							aria-describedby={showErrors && (dBad || dTaken) ? `${uid}-d-error` : undefined}
						/>
						{#if showErrors && (dBad || dTaken)}
							<p class="error" id="{uid}-d-error">{dTaken ? t.articleEdit.dTaken : t.articleEdit.dInvalid}</p>
						{/if}
					</div>
				</div>
			</details>
		</form>
	{/if}

	{#snippet footer()}
		{#if pubkey && filled && (!rewriting || target)}
			<div class="bar">
				<span class="meta">
					<span>{t.articleEdit.chars(form.content.length)}</span>
					{#if savedText}<span>{savedText}</span>{/if}
				</span>
				<button type="button" class="ghost" disabled={busy} onclick={saveNow}>{t.articleEdit.saveDraft}</button>
				<button type="button" class="primary" disabled={busy || uploading} onclick={publishArticle}
					>{busy ? t.articleEdit.publishing : t.articleEdit.publish}</button
				>
			</div>
		{/if}
	{/snippet}
</ViewFrame>

<style>
	.form {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.8rem;
		padding: 0.9rem 1rem 2rem;
	}
	.field {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.3rem;
		min-width: 0;
	}
	.label {
		margin: 0;
		font-size: 0.78rem;
		color: var(--muted);
	}
	input[type='text'],
	input[type='url'],
	textarea {
		font: inherit;
		font-size: 0.95rem;
		padding: 0.45rem 0.6rem;
		border-radius: 8px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		width: 100%;
		min-width: 0;
		box-sizing: border-box;
	}
	input.title {
		font-size: var(--fs-l);
		font-weight: 700;
	}
	input.mono {
		font-family: ui-monospace, 'SFMono-Regular', Consolas, monospace;
		font-size: 0.85rem;
	}
	input[readonly] {
		background: var(--surface-2);
		color: var(--muted);
	}
	textarea {
		resize: vertical;
		min-height: 22rem;
		line-height: 1.75;
	}
	textarea.small {
		min-height: 0;
	}
	.tabs {
		display: flex;
		gap: 0.25rem;
		border-bottom: 1px solid var(--border);
	}
	.tabs button {
		font: inherit;
		font-size: 0.9rem;
		background: none;
		border: 0;
		border-bottom: 3px solid transparent;
		color: var(--muted);
		padding: 0.35rem 0.8rem;
		cursor: pointer;
		min-height: 36px;
	}
	/* 選んでいるタブは色だけでなく太字と下線でも示す */
	.tabs button[aria-selected='true'] {
		color: var(--text);
		font-weight: 700;
		border-bottom-color: var(--accent);
	}
	.split {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 1rem;
	}
	.split.side {
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		align-items: start;
	}
	.pane {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.5rem;
		min-width: 0;
	}
	.pane[hidden] {
		display: none;
	}
	.split.side .pane:last-child {
		position: sticky;
		top: 0.5rem;
	}
	.mdbar {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
	}
	.mdbar button {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		font: inherit;
		font-size: 0.82rem;
		min-width: 36px;
		min-height: 32px;
		padding: 0 0.6rem;
		border-radius: 8px;
		border: 1px solid var(--border-strong);
		background: var(--surface-2);
		color: var(--text);
		cursor: pointer;
		justify-content: center;
	}
	.mdbar button:disabled {
		opacity: 0.5;
		cursor: default;
	}
	.file {
		display: none;
	}
	.preview {
		border: 1px solid var(--border);
		border-radius: 8px;
		padding: 0.2rem 1rem 1rem;
		background: var(--bg);
		min-height: 22rem;
		max-height: calc(100dvh - 14rem);
		overflow-y: auto;
		min-width: 0;
	}
	.split:not(.side) .preview {
		max-height: none;
	}
	.preview h1 {
		font-size: 1.35rem;
		line-height: 1.4;
		margin: 0.8rem 0 0.6rem;
	}
	.header-img {
		display: block;
		width: 100%;
		max-height: 220px;
		object-fit: cover;
		border-radius: 8px;
		margin-top: 0.8rem;
	}
	.details {
		border: 1px solid var(--border);
		border-radius: 8px;
		padding: 0.4rem 0.8rem;
	}
	.details summary {
		cursor: pointer;
		font-size: 0.9rem;
		min-height: 32px;
		display: flex;
		align-items: center;
	}
	.details summary::before {
		content: '';
		width: 0.45em;
		height: 0.45em;
		border-right: 2px solid currentColor;
		border-bottom: 2px solid currentColor;
		transform: rotate(-45deg);
		margin-right: 0.6em;
	}
	.details[open] summary::before {
		transform: rotate(45deg);
	}
	.details summary::-webkit-details-marker {
		display: none;
	}
	.details-body {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.8rem;
		padding: 0.4rem 0 0.6rem;
	}
	.img-row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		align-items: center;
		min-width: 0;
	}
	.img-row input[type='url'] {
		flex: 1 1 10rem;
		font-size: 0.85rem;
	}
	.thumb {
		width: 48px;
		height: 32px;
		object-fit: cover;
		border-radius: 6px;
		flex: none;
	}
	.btn {
		flex: none;
		font-size: 0.82rem;
		padding: 0.4rem 0.7rem;
		border-radius: 8px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		white-space: nowrap;
	}
	.btn.disabled {
		opacity: 0.5;
		cursor: default;
	}
	.btn input {
		position: absolute;
		width: 1px;
		height: 1px;
		opacity: 0;
		pointer-events: none;
	}
	.btn:focus-within {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.error {
		margin: 0;
		font-size: 0.78rem;
		color: var(--danger);
	}
	.error::before {
		content: '⚠ ';
	}
	.note {
		margin: 0;
		font-size: 0.85rem;
		color: var(--muted);
		padding: 0.9rem 1rem 0;
	}
	.bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		padding: 0.5rem 1rem;
	}
	.meta {
		flex: 1;
		display: flex;
		flex-wrap: wrap;
		gap: 0 0.8rem;
		font-size: 0.75rem;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
		min-width: 0;
	}
	.bar button {
		font: inherit;
		font-size: 0.88rem;
		border-radius: 999px;
		padding: 0.3rem 1rem;
		min-height: 36px;
		cursor: pointer;
	}
	.ghost {
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
	}
	.primary {
		border: 1px solid var(--accent);
		background: var(--accent);
		color: var(--on-accent);
		font-weight: 700;
	}
	.bar button:disabled {
		opacity: 0.5;
		cursor: default;
	}
</style>
