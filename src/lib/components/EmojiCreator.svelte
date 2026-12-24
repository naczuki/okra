<script lang="ts">
	import { confirmNsec } from '../stores/nsecGuard';
	import Icon from './Icon.svelte';
	import { react } from '../nostr/reactions.svelte';
	import { addEmojiTo, session, type EmojiDestination } from '../nostr/session.svelte';
	import { dTag, eventTitle, SHORTCODE_RE } from '../nostr/tags';
	import type { CustomEmoji, NostrEvent } from '../nostr/types';
	import { uploadFile } from '../nostr/upload';
	import { settings } from '../stores/settings.svelte';
	import { loadJson, saveJson } from '../stores/storage';
	import { rememberReaction } from '../stores/recentReactions.svelte';
	import { closePicker, errorText, toast } from '../stores/ui.svelte';
	import { drawTextEmoji, loadEmojiFont, loadEmojiFontSample, shrinkEmojiImage, textEmojiFile } from '../emoji/render';
	import { t } from '../i18n';
	import {
		EXTRA_FONTS,
		FONTS,
		FONT_GROUPS,
		MAIN_FONTS,
		MAX_CHARS,
		PRESETS,
		defaultShortcode,
		layoutOf,
		sameStyle,
		styleOfPreset,
		textProblem,
		validStyle,
		visibleChars,
		withShape,
		type Align,
		type EmojiSpec,
		type EmojiStyle,
		type Fit,
		type Preset,
		type FontId,
		type Shape,
		type TextLayout
	} from '../emoji/textEmoji';

	let {
		target = null,
		initialText = '',
		onback,
		onpost
	}: {
		target?: NostrEvent | null;
		initialText?: string;
		onback: () => void;
		/** 投稿画面から開いたとき：作った絵文字でリアクションせず、これに渡して本文に入れる */
		onpost?: (emoji: CustomEmoji) => void;
	} = $props();
	/** 投稿に入れるために作る（リアクションしない） */
	const forPost = $derived(!!onpost);
	/** 「送る」の代わりの言葉 */
	const created = $derived(forPost ? t.emoji.toastCreatedInserted : t.emoji.toastCreatedSent);

	// ---- 前回使った見た目（端末ごと） ----
	const STYLE_KEY = 'okra.emojiMaker.v1';
	const lastStyle =
		typeof localStorage === 'undefined'
			? undefined
			: validStyle(loadJson<{ style?: unknown }>(STYLE_KEY, {}).style);

	// ---- 共通 ----
	let tab = $state<'text' | 'image'>('text');
	let shortcode = $state('');
	/** none＝追加しない（送るだけ）、10030＝自分の絵文字リスト、30030:d＝絵文字セット */
	let destination = $state('none');
	let busy = $state(false);
	let message = $state('');
	const sets = $derived(session.myEmojiSets);

	// ---- 文字から ----
	const PLACEHOLDER = t.emoji.previewPlaceholder;
	// svelte-ignore state_referenced_locally
	let text = $state(initialText);
	let autoBreak = $state(true);
	let style = $state<EmojiStyle>(lastStyle ?? styleOfPreset(PRESETS[0]));
	// svelte-ignore state_referenced_locally
	let pickedOutline = $state(style.outline && style.outline !== 'auto' ? style.outline : '#1b1b1f');
	let shapeSel = $state<'auto' | Shape>('auto');
	let fitSel = $state<'auto' | Fit>('auto');
	let alignSel = $state<'auto' | Align>('auto');

	const isEmpty = $derived(visibleChars(text).length === 0);
	const problem = $derived(isEmpty ? undefined : textProblem(text, autoBreak));
	/** 空のときは見本の文字でプレビューする */
	const layout = $derived(withOverrides(isEmpty ? layoutOf(PLACEHOLDER, true) : layoutOf(text, autoBreak)));
	const spec = $derived<EmojiSpec>({ ...style, ...layout });
	/** 「他」の書体を選んでいる */
	const otherFont = $derived(!MAIN_FONTS.includes(style.font));
	// svelte-ignore state_referenced_locally
	let showOthers = $state(otherFont);
	const outlineMode = $derived(style.outline === 'auto' ? 'auto' : style.outline === null ? 'none' : 'pick');

	function withOverrides(l: TextLayout): TextLayout {
		const fit = fitSel === 'auto' ? l.fit : fitSel;
		// 揃えは、自動で決まったものが無い（伸ばす）ときは中央にする
		const align = alignSel !== 'auto' ? alignSel : fit === 'keep' && l.fit === 'keep' ? l.align : 'center';
		const shaped = shapeSel === 'auto' ? l : withShape(l, shapeSel);
		return { lines: shaped.lines, shape: shaped.shape, fit, align };
	}

	function pickPreset(p: Preset) {
		style = styleOfPreset(p);
		pickedOutline = p.outline;
	}

	function setOutlineMode(mode: string) {
		style.outline = mode === 'auto' ? 'auto' : mode === 'none' ? null : pickedOutline;
	}

	function onTextInput(e: Event & { currentTarget: HTMLTextAreaElement }) {
		// 改行を打ったら、打った行のとおりに並べる
		if (autoBreak && e.currentTarget.value.includes('\n')) autoBreak = false;
	}

	// 書体（使う字の分だけ）を読み込んだら描き直す
	let fontTick = $state(0);
	let fontFailed = $state(false);
	let sampleTick = $state(0);
	const previewChars = $derived(layout.lines.join(''));
	$effect(() => {
		const chars = previewChars;
		const fonts: FontId[] = [...MAIN_FONTS];
		if (otherFont) fonts.push(style.font);
		// 「他」の一覧の見本は、使う字の分だけの小さな書体で描く
		const samples = showOthers ? EXTRA_FONTS : [];
		let cancelled = false;
		const t = setTimeout(() => {
			Promise.all(fonts.map((f) => loadEmojiFont(f, chars))).then((ok) => {
				if (cancelled) return;
				fontFailed = !ok.some(Boolean);
				fontTick++;
			});
			if (samples.length) {
				Promise.all(samples.map((f) => loadEmojiFontSample(f, chars))).then(() => {
					if (!cancelled) sampleTick++;
				});
			}
		}, 200);
		return () => {
			cancelled = true;
			clearTimeout(t);
		};
	});

	let previewUrl = $state('');
	let presetUrls = $state<string[]>([]);
	/** 「他」の一覧の見本（いまの色・縁取り・並べ方で描く） */
	let otherUrls = $state<Record<FontId, string>>({});
	$effect(() => {
		if (!showOthers) return;
		const s = style;
		const l = layout;
		void fontTick;
		void sampleTick;
		const t = setTimeout(() => {
			try {
				otherUrls = Object.fromEntries(
					EXTRA_FONTS.map((f) => [f, drawTextEmoji({ ...s, font: f, ...l }, 0.5, true).toDataURL('image/png')])
				);
			} catch (err) {
				message = errorText(err);
			}
		}, 150);
		return () => clearTimeout(t);
	});
	$effect(() => {
		const s = spec;
		const l = layout;
		void fontTick;
		const t = setTimeout(() => {
			try {
				previewUrl = drawTextEmoji(s).toDataURL('image/png');
				presetUrls = PRESETS.map((p) =>
					drawTextEmoji({ ...styleOfPreset(p), ...l }, 0.375).toDataURL('image/png')
				);
			} catch (err) {
				message = errorText(err);
			}
		}, 50);
		return () => clearTimeout(t);
	});

	let autoCode = $state('');
	$effect(() => {
		const s = spec;
		let cancelled = false;
		defaultShortcode(s).then((c) => {
			if (!cancelled) autoCode = c;
		});
		return () => {
			cancelled = true;
		};
	});

	// ---- 画像から ----
	let url = $state('');
	let file = $state<File | null>(null);
	const imagePreview = $derived(file ? URL.createObjectURL(file) : url.trim());
	$effect(() => {
		const p = imagePreview;
		return () => {
			if (p.startsWith('blob:')) URL.revokeObjectURL(p);
		};
	});

	// ---- 送る ----
	function parseDestination(): EmojiDestination | null {
		if (destination === 'none') return null;
		if (destination === '10030') return { kind: 10030 };
		return { kind: 30030, d: destination.slice('30030:'.length) };
	}

	function destinationEvent(dest: EmojiDestination): NostrEvent | undefined {
		return dest.kind === 10030 ? session.emojiList : session.myEmojiSets.find((e) => dTag(e) === dest.d);
	}

	function inDestination(dest: EmojiDestination, code: string): boolean {
		return !!destinationEvent(dest)?.tags.some((t) => t[0] === 'emoji' && t[1] === code);
	}

	// 設定の「投稿」のアップロード先に送る（前は eHagaki の uploadFile() だった。Lite には無い）
	async function upload(f: File): Promise<string> {
		message = t.emoji.uploading;
		return (await uploadFile(f, settings.uploadServer)).url;
	}

	/**
	 * リアクションを送り（投稿画面からなら本文に入れ）、選んだときは絵文字リスト／絵文字セットにも追加する。
	 * 投稿画面からのときは、追加してから本文に入れる（追加に失敗しても、作った絵文字は本文に入れる）
	 */
	async function sendAndSave(emoji: CustomEmoji, dest: EmojiDestination | null) {
		if (onpost) {
			let saveError: unknown;
			if (dest) {
				message = t.emoji.adding;
				try {
					await addEmojiTo(dest, emoji);
				} catch (err) {
					saveError = err;
				}
			}
			onpost(emoji);
			if (saveError) toast(t.emoji.toastAddFailed(errorText(saveError)), true);
			return;
		}
		if (!target) throw new Error(t.emoji.noReactionTarget);
		message = t.emoji.reacting;
		const choice = { content: `:${emoji.shortcode}:`, emoji };
		await react(target, choice);
		rememberReaction(choice);
		if (!dest) return;
		message = t.emoji.adding;
		try {
			await addEmojiTo(dest, emoji);
		} catch (err) {
			throw new Error(t.emoji.reactedButAddFailed(errorText(err)));
		}
	}

	async function submitText() {
		if (isEmpty || problem) {
			message = problem ?? t.emoji.needText;
			return;
		}
		// 打ちかけの文字で決めた名前が残らないよう、送るときに決め直す
		const code = shortcode.trim() || (await defaultShortcode(spec));
		if (!SHORTCODE_RE.test(code)) {
			message = t.emoji.badShortcode;
			return;
		}
		const dest = parseDestination();
		if (dest && inDestination(dest, code)) {
			message = t.emoji.shortcodeTaken(code);
			return;
		}
		if (!(await confirmNsec('publish', text, code))) return;
		busy = true;
		message = '';
		try {
			const s = $state.snapshot(spec) as EmojiSpec;
			message = t.emoji.drawing;
			const imageUrl = await upload(await textEmojiFile(s, code));
			const address = dest?.kind === 30030 ? `30030:${session.pubkey}:${dest.d}` : undefined;
			await sendAndSave({ shortcode: code, url: imageUrl, address }, dest);
			saveJson(STYLE_KEY, { style: $state.snapshot(style) });
			toast(dest ? t.emoji.toastAdded(code) : created(code));
			closePicker();
		} catch (err) {
			message = errorText(err);
		} finally {
			busy = false;
		}
	}

	async function submitImage() {
		const code = shortcode.trim();
		if (!SHORTCODE_RE.test(code)) {
			message = t.emoji.badShortcode;
			return;
		}
		if (!file && !/^https:\/\//.test(url.trim())) {
			message = t.emoji.needImage;
			return;
		}
		const dest = parseDestination();
		if (dest && inDestination(dest, code)) {
			message = t.emoji.shortcodeTaken(code);
			return;
		}
		if (!(await confirmNsec('publish', code, file ? undefined : url))) return;
		busy = true;
		message = '';
		try {
			let imageUrl = url.trim();
			if (file) {
				message = t.emoji.shrinking;
				imageUrl = await upload(await shrinkEmojiImage(file));
			}
			const address = dest?.kind === 30030 ? `30030:${session.pubkey}:${dest.d}` : undefined;
			await sendAndSave({ shortcode: code, url: imageUrl, address }, dest);
			toast(dest ? t.emoji.toastAdded(code) : created(code));
			closePicker();
		} catch (err) {
			message = errorText(err);
		} finally {
			busy = false;
		}
	}

	function submit(e: SubmitEvent) {
		e.preventDefault();
		if (busy) return;
		if (tab === 'text') submitText();
		else submitImage();
	}
</script>

<form class="creator" onsubmit={submit}>
	<div class="row head">
		<button type="button" class="ghost back" onclick={onback}><Icon name="arrow-left" size="1.1em" />{t.emoji.back}</button>
		<strong>{t.emoji.title}</strong>
	</div>

	<div class="tabs" role="group" aria-label={t.emoji.method}>
		<button type="button" aria-pressed={tab === 'text'} onclick={() => ((tab = 'text'), (message = ''))}>
			{t.emoji.fromText}
		</button>
		<button type="button" aria-pressed={tab === 'image'} onclick={() => ((tab = 'image'), (message = ''))}>
			{t.emoji.fromImage}
		</button>
	</div>

	{#if tab === 'text'}
		<label>
			<span>{t.emoji.textCount(visibleChars(text).length, MAX_CHARS)}</span>
			<textarea
				bind:value={text}
				oninput={onTextInput}
				rows="2"
				placeholder={t.emoji.textPlaceholder}
				autocomplete="off"
				spellcheck="false"
			></textarea>
		</label>
		<label class="check">
			<input type="checkbox" bind:checked={autoBreak} />
			<span>{t.emoji.autoBreak}</span>
		</label>
		{#if problem}<p class="warn">{problem}</p>{/if}

		<div class="preview-row" class:placeholder={isEmpty}>
			{#if previewUrl}
				<div class="tile light"><img src={previewUrl} alt={t.emoji.preview} /></div>
				<div class="tile dark"><img src={previewUrl} alt="" /></div>
				<div class="actual">
					<span>{t.emoji.actualSize}</span>
					<span>{t.emoji.inTextBefore} <img class="custom-emoji" src={previewUrl} alt="" /> {t.emoji.inTextAfter}</span>
					{#if !forPost}<span class="react">{t.emoji.inReaction} <img class="custom-emoji" src={previewUrl} alt="" /></span>{/if}
				</div>
			{/if}
		</div>
		{#if fontFailed}<p class="note">{t.emoji.fontFailed}</p>{/if}

		<fieldset>
			<legend>{t.emoji.presets}</legend>
			<div class="presets">
				{#each PRESETS as p, i (p.id)}
					<button
						type="button"
						class="preset"
						aria-pressed={sameStyle(style, styleOfPreset(p))}
						title={p.label}
						onclick={() => pickPreset(p)}
					>
						{#if presetUrls[i]}<img src={presetUrls[i]} alt="" />{/if}
						<span>{p.label}</span>
					</button>
				{/each}
			</div>
		</fieldset>

		<div class="row wrap" role="group" aria-labelledby="emoji-font-label">
			<span class="label" id="emoji-font-label">{t.emoji.font}</span>
			{#each MAIN_FONTS as id (id)}
				<button
					type="button"
					class="seg"
					aria-pressed={style.font === id}
					onclick={() => (style.font = id)}>{FONTS[id].label}</button
				>
			{/each}
			<button
				type="button"
				class="seg"
				aria-pressed={otherFont}
				aria-expanded={showOthers}
				aria-controls="emoji-other-fonts"
				aria-label={otherFont ? t.emoji.fontOtherChosen(FONTS[style.font].label) : t.emoji.fontOtherAria}
				onclick={() => (showOthers = !showOthers)}
				>{otherFont ? FONTS[style.font].label : t.emoji.fontOther}
				<Icon name={showOthers ? 'chevron-up' : 'chevron-down'} size="1em" /></button
			>
		</div>
		{#if showOthers}
			<div class="other-fonts" id="emoji-other-fonts">
				{#each FONT_GROUPS as g (g.id)}
					<div class="font-group" role="group" aria-labelledby="emoji-font-group-{g.id}">
						<span class="group-label" id="emoji-font-group-{g.id}">{g.label}</span>
						<div class="font-tiles">
							{#each EXTRA_FONTS.filter((f) => FONTS[f].group === g.id) as id (id)}
								<button
									type="button"
									class="font-tile"
									aria-pressed={style.font === id}
									onclick={() => (style.font = id)}
								>
									{#if otherUrls[id]}<img src={otherUrls[id]} alt="" />{:else}<span class="img-space"></span>{/if}
									<span>{FONTS[id].label}</span>
								</button>
							{/each}
						</div>
					</div>
				{/each}
				<p class="note">{t.emoji.fontMissingChars}</p>
			</div>
		{/if}

		<div class="row wrap">
			<label class="inline">
				<span>{t.emoji.color}</span>
				<input type="color" bind:value={style.color} />
			</label>
			<label class="inline">
				<span>{t.emoji.outline}</span>
				<select value={outlineMode} onchange={(e) => setOutlineMode(e.currentTarget.value)}>
					<option value="auto">{t.emoji.auto}</option>
					<option value="pick">{t.emoji.pickColor}</option>
					<option value="none">{t.emoji.none}</option>
				</select>
			</label>
			{#if outlineMode === 'pick'}
				<input
					type="color"
					aria-label={t.emoji.outlineColor}
					bind:value={pickedOutline}
					oninput={(e) => (style.outline = e.currentTarget.value)}
				/>
			{/if}
		</div>

		<details>
			<summary>{t.emoji.layout}</summary>
			<div class="details">
				<label class="inline">
					<span>{t.emoji.shape}</span>
					<select bind:value={shapeSel}>
						<option value="auto">{t.emoji.auto}</option>
						<option value="square">{t.emoji.shapeSquare}</option>
						<option value="wide">{t.emoji.shapeWide}</option>
						<option value="line">{t.emoji.shapeLine}</option>
					</select>
				</label>
				<label class="inline">
					<span>{t.emoji.fit}</span>
					<select bind:value={fitSel}>
						<option value="auto">{t.emoji.auto}</option>
						<option value="stretch">{t.emoji.fitStretch}</option>
						<option value="keep">{t.emoji.fitKeep}</option>
					</select>
				</label>
				{#if layout.fit === 'keep' && layout.lines.length > 1}
					<label class="inline">
						<span>{t.emoji.align}</span>
						<select bind:value={alignSel}>
							<option value="auto">{t.emoji.auto}</option>
							<option value="left">{t.emoji.alignLeft}</option>
							<option value="center">{t.emoji.alignCenter}</option>
							<option value="right">{t.emoji.alignRight}</option>
						</select>
					</label>
				{/if}
				{#if style.outline !== null}
					<label class="inline">
						<span>{t.emoji.outlineWidth(style.outlineWidth)}</span>
						<input type="range" min="1" max="12" step="1" bind:value={style.outlineWidth} />
					</label>
				{/if}
			</div>
		</details>

		<label>
			<span>{t.emoji.shortcode}</span>
			<input
				type="text"
				bind:value={shortcode}
				placeholder={autoCode || 'erai'}
				autocomplete="off"
				autocapitalize="off"
				spellcheck="false"
				pattern="[a-zA-Z0-9_\-]+"
			/>
		</label>
	{:else}
		<label>
			<span>{t.emoji.shortcode}</span>
			<input
				type="text"
				bind:value={shortcode}
				placeholder={t.emoji.shortcodePlaceholder}
				autocomplete="off"
				autocapitalize="off"
				spellcheck="false"
				pattern="[a-zA-Z0-9_\-]+"
				required
			/>
		</label>

		<fieldset>
			<legend>{t.emoji.image}</legend>
			<label class="file">
				<span>{t.emoji.uploadFile}</span>
				<input
					type="file"
					accept="image/*"
					onchange={(e) => {
						file = e.currentTarget.files?.[0] ?? null;
						if (file) url = '';
					}}
				/>
			</label>
			<label>
				<span>{t.emoji.imageUrl}</span>
				<input
					type="url"
					bind:value={url}
					placeholder="https://…"
					disabled={!!file}
					inputmode="url"
				/>
			</label>
			{#if file}
				<button type="button" class="ghost small" onclick={() => (file = null)}>{t.emoji.clearFile}</button>
			{/if}
		</fieldset>

		{#if imagePreview}
			<div class="image-preview">
				<img src={imagePreview} alt={t.emoji.preview} referrerpolicy="no-referrer" />
				<code>:{shortcode || 'shortcode'}:</code>
			</div>
		{/if}
	{/if}

	<label>
		<span>{t.emoji.destination}</span>
		<select bind:value={destination}>
			<option value="none">{forPost ? t.emoji.destNoneInsert : t.emoji.destNoneReact}</option>
			<option value="10030">{t.emoji.destList}</option>
			{#each sets as s (dTag(s))}
				<option value="30030:{dTag(s)}">{t.emoji.destSet(eventTitle(s))}</option>
			{/each}
		</select>
	</label>

	{#if message}<p class="message" role="status">{message}</p>{/if}

	<button type="submit" class="primary" disabled={busy || (tab === 'text' && (isEmpty || !!problem))}>
		{#if forPost}
			{destination === 'none' ? t.emoji.submitInsert : t.emoji.submitInsertAdd}
		{:else}
			{destination === 'none' ? t.emoji.submitReact : t.emoji.submitReactAdd}
		{/if}
	</button>
</form>

<style>
	.creator {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		padding: 0.75rem;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.wrap {
		flex-wrap: wrap;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		font-size: 0.85rem;
		color: var(--muted);
	}
	label.inline {
		flex-direction: row;
		align-items: center;
		gap: 0.4rem;
	}
	label.check {
		flex-direction: row;
		align-items: center;
		gap: 0.4rem;
		color: var(--text);
	}
	.label {
		font-size: 0.85rem;
		color: var(--muted);
	}
	fieldset {
		border: 1px solid var(--border);
		border-radius: var(--r-s);
		padding: 0.5rem 0.65rem 0.65rem;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		margin: 0;
		min-width: 0;
	}
	legend {
		font-size: 0.85rem;
		color: var(--muted);
		padding: 0 0.25rem;
	}
	input,
	select,
	textarea {
		font: inherit;
		color: var(--text);
		padding: 0.4rem 0.6rem;
		border-radius: var(--r-s);
		border: 1px solid var(--border-strong);
		background: var(--surface);
	}
	textarea {
		resize: vertical;
	}
	input[type='file'] {
		padding: 0.3rem;
	}
	input[type='checkbox'] {
		width: 1.1rem;
		height: 1.1rem;
		margin: 0;
	}
	input[type='color'] {
		width: 2.6rem;
		height: 2.1rem;
		padding: 0.15rem;
		cursor: pointer;
	}
	input[type='range'] {
		padding: 0;
		border: none;
		background: none;
	}
	button {
		font: inherit;
		padding: 0.4rem 0.8rem;
		border-radius: var(--r-s);
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		min-height: 36px;
	}
	button[aria-pressed='true'] {
		border-color: var(--accent);
		box-shadow: inset 0 0 0 1px var(--accent);
		font-weight: 600;
	}
	.tabs {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.4rem;
	}
	.ghost {
		border-color: transparent;
	}
	.small {
		align-self: flex-start;
		font-size: 0.85rem;
	}
	.primary {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--on-accent);
		font-weight: 600;
	}
	.primary:disabled {
		opacity: 0.6;
		cursor: default;
	}
	.preview-row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		flex-wrap: wrap;
		min-width: 0;
	}
	.preview-row.placeholder .tile img,
	.preview-row.placeholder .actual img {
		opacity: 0.4;
	}
	/* 長い横長は高さを変えずに、枠の中で横にスクロールして見る */
	.tile {
		height: 72px;
		padding: 6px;
		border-radius: var(--r-s);
		border: 1px solid var(--border);
		display: flex;
		align-items: center;
		max-width: 100%;
		box-sizing: border-box;
		overflow-x: auto;
		overflow-y: hidden;
	}
	.tile.light {
		background: #ffffff;
	}
	.tile.dark {
		background: #1c1b1a;
	}
	.tile img {
		height: 60px;
		width: auto;
		max-width: none;
		flex: none;
	}
	.actual {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		font-size: 0.85rem;
		color: var(--text);
	}
	.actual > span:first-child {
		color: var(--muted);
		font-size: 0.75rem;
	}
	.actual .react :global(.custom-emoji) {
		height: 1.25em;
	}
	.presets {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 0.35rem;
	}
	.preset {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.15rem;
		padding: 0.3rem;
		background: var(--surface-2);
		font-size: 0.75rem;
		min-width: 0;
	}
	.preset img {
		height: 36px;
		width: auto;
		max-width: 100%;
	}
	.seg {
		padding: 0.3rem 0.65rem;
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
	}
	.other-fonts {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		padding: 0.5rem 0 0.25rem;
		border-top: 1px solid var(--border);
	}
	.group-label {
		display: block;
		font-size: 0.8rem;
		font-weight: 600;
		color: var(--muted);
		margin-bottom: 0.2rem;
	}
	.font-tiles {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr));
		gap: 0.35rem;
	}
	.font-tile {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.15rem;
		padding: 0.3rem;
		background: var(--surface-2);
		font-size: 0.7rem;
		line-height: 1.25;
		min-width: 0;
		overflow-wrap: anywhere;
		text-align: center;
	}
	.font-tile img,
	.font-tile .img-space {
		height: 44px;
		width: auto;
		max-width: 100%;
	}
	.font-tile[aria-pressed='true']::after {
		content: '✓';
		position: absolute;
		top: 0.1rem;
		right: 0.3rem;
		font-weight: 700;
		color: var(--accent);
	}
	details summary {
		cursor: pointer;
		font-size: 0.85rem;
		color: var(--muted);
	}
	.details {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		padding-top: 0.45rem;
	}
	.image-preview {
		display: flex;
		align-items: center;
		gap: 0.6rem;
	}
	.image-preview img {
		max-width: 48px;
		max-height: 48px;
		border-radius: 6px;
		background: var(--surface-2);
	}
	.message,
	.warn,
	.note {
		margin: 0;
		font-size: 0.85rem;
		color: var(--text);
	}
	.warn {
		color: var(--danger);
	}
	.note {
		color: var(--muted);
	}
	.back {
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
	}
</style>
