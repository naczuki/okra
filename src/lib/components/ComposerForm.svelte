<script lang="ts">
	/**
	 * okra の投稿画面（eHagaki の代わり。作っている途中なので、設定の「新しい投稿画面」で切り替える）。
	 * 今あるもの：本文・リプライ・引用・チャンネル・CW・ハッシュタグ・画像の添付（縮めてアップロード）・
	 * カスタム絵文字（: の候補・ピッカー・入力欄の下のプレビュー）。
	 * 組み立て・署名・送信は eHagaki のときと同じ（submitComposerPost）
	 */
	import { tick } from 'svelte';
	import { displayName } from '../nostr/cache.svelte';
	import {
		emojiAlias,
		emojiQueryAt,
		insertEmojiText,
		previewTokens,
		resolveEmojis,
		searchEmojis,
		type ComposerEmoji
	} from '../nostr/compose';
	import { emojiTags, eventTitle } from '../nostr/tags';
	import type { NostrEvent } from '../nostr/types';
	import {
		addFiles,
		composer,
		composerEmojis,
		draft,
		removeAttachment,
		removeQuote,
		submitDraft,
		target
	} from '../stores/composer.svelte';
	import { showCustomEmoji } from '../stores/settings.svelte';
	import Avatar from './Avatar.svelte';
	import EmojiImage from './EmojiImage.svelte';
	import EmojiText from './EmojiText.svelte';
	import Icon from './Icon.svelte';

	let textarea = $state<HTMLTextAreaElement>();
	let fileInput = $state<HTMLInputElement>();

	// 開くたびに入力欄へ（開いた直後はまだ見えていないことがあるので、描き終わってから）
	$effect(() => {
		if (draft.focusRequest === 0) return;
		const el = textarea;
		requestAnimationFrame(() => el?.focus({ preventScroll: true }));
	});

	const pending = $derived(draft.media.some((m) => m.status === 'processing' || m.status === 'uploading'));
	const failed = $derived(draft.media.some((m) => m.status === 'error'));
	const empty = $derived(!draft.text.trim() && draft.media.length === 0 && target.quotes.length === 0);
	const canSend = $derived(!draft.sending && !pending && !failed && !empty);

	/** 返信先・引用元の一行の説明 */
	function summary(e: NostrEvent): string {
		const text = e.kind === 30023 ? eventTitle(e) : e.content;
		return text.replace(/\s+/g, ' ').trim();
	}

	function emojiMap(e: NostrEvent): Record<string, string> {
		return Object.fromEntries(emojiTags(e).map((t) => [t.shortcode, t.url]));
	}

	function send() {
		if (canSend) void submitDraft();
	}

	// ---- カスタム絵文字 ----

	const catalog = $derived(composerEmojis());
	/** 画像で出すか（モバイル用で止めているときはショートコードの文字で出す） */
	const emojiImages = $derived(showCustomEmoji());
	/** 本文の絵文字（選んだもの・自分の絵文字のショートコード）と、入力欄の下のプレビュー */
	const resolved = $derived(resolveEmojis(draft.text, draft.emojis, catalog));
	const preview = $derived(emojiImages && resolved.size > 0 ? previewTokens(draft.text, resolved) : null);

	/** 最後のカーソルの位置（ピッカーで入れるときに使う。入力欄から離れても覚えておく） */
	let caret = { start: 0, end: 0 };
	/** 入力中の :xx（候補を出している範囲） */
	let suggest = $state<{ start: number; end: number; query: string } | null>(null);
	let active = $state(0);
	const candidates = $derived(suggest ? searchEmojis(catalog, suggest.query) : []);
	let suggestList = $state<HTMLElement>();

	function readCaret() {
		if (textarea) caret = { start: textarea.selectionStart, end: textarea.selectionEnd };
	}

	/** カーソルの直前が :xx なら候補を出す（変換中は出さない） */
	function updateSuggest(composing = false) {
		readCaret();
		if (composing || !textarea || caret.start !== caret.end) {
			suggest = null;
			return;
		}
		const q = emojiQueryAt(textarea.value, caret.start);
		if (!q) {
			suggest = null;
			return;
		}
		if (!suggest || suggest.start !== q.start || suggest.query !== q.query) active = 0;
		suggest = { start: q.start, end: caret.start, query: q.query };
	}

	// 選んでいる候補が見えるように横にずらす
	$effect(() => {
		void active;
		suggestList?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
	});

	/** from〜to を絵文字にする。同じ名前の違う絵文字がもう本文にあれば _2 などの名前で入れる */
	async function insertEmoji(emoji: ComposerEmoji, from: number, to: number, refocus: boolean) {
		const name = emojiAlias(emoji, draft.emojis, draft.text);
		const r = insertEmojiText(draft.text, from, to, name);
		draft.emojis[name] = { ...emoji };
		draft.text = r.text;
		caret = { start: r.caret, end: r.caret };
		suggest = null;
		if (refocus) {
			await tick();
			textarea?.setSelectionRange(r.caret, r.caret);
		}
	}

	function pickSuggestion(emoji: ComposerEmoji) {
		if (suggest) void insertEmoji(emoji, suggest.start, suggest.end, true);
	}

	/** ピッカーを開くときはキーボードを閉じて、シートを縦に伸ばす。入力欄をタップすると閉じる */
	function togglePicker() {
		if (composer.picker) {
			composer.picker = false;
			textarea?.focus();
			textarea?.setSelectionRange(caret.start, caret.end);
			return;
		}
		if (document.activeElement === textarea) readCaret();
		textarea?.blur();
		suggest = null;
		composer.picker = true;
	}

	let pickerQuery = $state('');
	const pickerItems = $derived(pickerQuery.trim() ? searchEmojis(catalog, pickerQuery.trim(), 1000) : catalog);

	function onKeydown(e: KeyboardEvent) {
		const composing = e.isComposing || e.keyCode === 229;
		// 候補を出しているとき：↑↓で選び、Enter・Tab で入れる、Esc で候補だけ閉じる（変換中のキーは使わない）
		if (suggest && candidates.length > 0 && !composing) {
			const n = candidates.length;
			if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
				e.preventDefault();
				active = (active + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
				return;
			}
			if ((e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.shiftKey) || e.key === 'Tab') {
				e.preventDefault();
				pickSuggestion(candidates[active]);
				return;
			}
			if (e.key === 'Escape') {
				e.preventDefault();
				e.stopPropagation();
				suggest = null;
				return;
			}
		}
		// Ctrl＋Enter（Mac は ⌘＋Enter）で投稿。変換中の Enter は使わない
		if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !composing) {
			e.preventDefault();
			send();
		}
	}

	/** 1行の欄（CW の注意書き・絵文字の検索）の Enter で投稿してしまわないようにする（フォームの暗黙の送信） */
	function noImplicitSubmit(e: KeyboardEvent, next?: () => void) {
		if (e.key !== 'Enter') return;
		e.preventDefault();
		if (!e.isComposing && e.keyCode !== 229) next?.();
	}

	function onFiles(e: Event & { currentTarget: HTMLInputElement }) {
		const files = e.currentTarget.files;
		if (files) addFiles([...files]);
		e.currentTarget.value = '';
	}

	// サムネイルの幅に収まる短い言葉にする（長い説明は title に出す）
	const statusLabel = { processing: '縮小中', uploading: '送信中', done: '', error: '失敗' } as const;
</script>

<form
	class="form"
	onsubmit={(e) => {
		e.preventDefault();
		send();
	}}
>
	<div class="body">
		{#if target.reply}
			<div class="context">
				<Icon name="reply-to" size={16} />
				<Avatar pubkey={target.reply.pubkey} size={18} />
				<span class="who">{displayName(target.reply.pubkey)}</span>
				<span class="text"><EmojiText text={summary(target.reply)} emojis={emojiMap(target.reply)} /></span>
			</div>
		{/if}
		{#each target.quotes as q (q.id)}
			<div class="context">
				<Icon name="quote" size={16} />
				<Avatar pubkey={q.pubkey} size={18} />
				<span class="who">{displayName(q.pubkey)}</span>
				<span class="text"><EmojiText text={summary(q)} emojis={emojiMap(q)} /></span>
				<button type="button" class="remove" aria-label="引用をやめる" title="引用をやめる" onclick={() => removeQuote(q.id)}
					><Icon name="close" size={16} /></button
				>
			</div>
		{/each}

		{#if draft.contentWarning}
			<input
				class="cw"
				type="text"
				bind:value={draft.contentWarningReason}
				placeholder="注意書き（なくてもよい）"
				aria-label="CW の注意書き"
				enterkeyhint="next"
				onkeydown={(e) => noImplicitSubmit(e, () => textarea?.focus())}
			/>
		{/if}

		<textarea
			bind:this={textarea}
			bind:value={draft.text}
			onkeydown={onKeydown}
			oninput={(e) => updateSuggest(e instanceof InputEvent && e.isComposing)}
			oncompositionend={() => updateSuggest()}
			onkeyup={(e) => {
				if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) updateSuggest();
			}}
			onclick={() => updateSuggest()}
			onfocus={() => (composer.picker = false)}
			onblur={() => {
				readCaret();
				suggest = null;
			}}
			placeholder="いまどうしてる？"
			aria-label="本文"
			rows="3"
		></textarea>

		{#if preview}
			<p class="preview" aria-label="絵文字のプレビュー">
				{#each preview as t, i (i)}{#if t.type === 'emoji'}<EmojiImage
							shortcode={t.name}
							url={t.emoji.url}
							address={t.emoji.address}
						/>{:else}{t.text}{/if}{/each}
			</p>
		{/if}

		{#if draft.media.length > 0}
			<ul class="media" aria-label="添付した画像">
				{#each draft.media as a (a.id)}
					<li
						class:error={a.status === 'error'}
						title={a.error ?? (a.status === 'processing' ? `${a.name}（縮めています）` : a.status === 'uploading' ? `${a.name}（アップロード中）` : a.name)}
					>
						<img src={a.preview} alt={a.name} />
						{#if a.status !== 'done'}
							<span class="status" role="status">{statusLabel[a.status]}</span>
						{/if}
						<button type="button" class="remove" aria-label="{a.name} を外す" onclick={() => removeAttachment(a.id)}
							><Icon name="close" size={14} /></button
						>
					</li>
				{/each}
			</ul>
		{/if}
	</div>

	{#if composer.picker}
		<div class="picker" role="group" aria-label="カスタム絵文字">
			<input
				type="search"
				bind:value={pickerQuery}
				placeholder="絵文字を探す"
				aria-label="カスタム絵文字を探す"
				enterkeyhint="search"
				onkeydown={(e) => noImplicitSubmit(e)}
			/>
			{#if catalog.length === 0}
				<p class="note">カスタム絵文字がありません。絵文字リスト（kind:10030）に入れた絵文字と、そこから参照している絵文字セットが出ます。</p>
			{:else if pickerItems.length === 0}
				<p class="note">見つかりませんでした</p>
			{:else}
				<ul class="grid" class:codes={!emojiImages}>
					{#each pickerItems as e (`${e.shortcode}|${e.url}`)}
						<li>
							<button
								type="button"
								title=":{e.shortcode}:"
								aria-label=":{e.shortcode}:"
								onclick={() => void insertEmoji(e, caret.start, caret.end, false)}
								>{#if emojiImages}<img src={e.url} alt="" loading="lazy" referrerpolicy="no-referrer" />{:else}:{e.shortcode}:{/if}</button
							>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	{/if}

	{#if suggest && candidates.length > 0}
		<div class="suggest" role="group" aria-label="絵文字の候補" bind:this={suggestList}>
			{#each candidates as e, i (`${e.shortcode}|${e.url}`)}
				<!-- 押しても入力欄からフォーカスを外さない（キーボードを閉じない） -->
				<button
					type="button"
					aria-current={i === active ? 'true' : undefined}
					title=":{e.shortcode}:"
					onpointerdown={(ev) => ev.preventDefault()}
					onclick={() => pickSuggestion(e)}
					>{#if emojiImages}<img src={e.url} alt="" loading="lazy" referrerpolicy="no-referrer" />{/if}<span
						>:{e.shortcode}:</span
					></button
				>
			{/each}
		</div>
	{/if}

	<div class="tools">
		<button
			type="button"
			class="tool"
			aria-label="画像を添付"
			title="画像を添付"
			disabled={draft.sending}
			onclick={() => fileInput?.click()}><Icon name="image" size={20} /></button
		>
		<button
			type="button"
			class="tool cw-toggle"
			class:on={draft.contentWarning}
			aria-pressed={draft.contentWarning}
			title="CW（閲覧注意）"
			onclick={() => (draft.contentWarning = !draft.contentWarning)}>CW</button
		>
		<button
			type="button"
			class="tool"
			class:on-accent={composer.picker}
			aria-label="カスタム絵文字"
			aria-pressed={composer.picker}
			title="カスタム絵文字"
			onclick={togglePicker}><Icon name="smile" size={20} /></button
		>
		<span class="spacer"></span>
		{#if failed}
			<span class="hint error">失敗した画像を外してください</span>
		{:else if pending}
			<span class="hint">アップロード中…</span>
		{/if}
		<button type="submit" class="send" disabled={!canSend}>{draft.sending ? '送信中…' : '投稿'}</button>
	</div>

	<input bind:this={fileInput} type="file" accept="image/*" multiple hidden onchange={onFiles} />
</form>

<style>
	.form {
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 0;
	}
	.body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		padding: 0.5rem 0.75rem;
	}
	.context {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		min-width: 0;
		padding: 0.3rem 0.5rem;
		border: 1px solid var(--border);
		border-radius: 8px;
		color: var(--muted);
		font-size: 0.85rem;
		flex: none;
	}
	.context .who {
		flex: none;
		max-width: 40%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--text);
		font-weight: 600;
	}
	.context .text {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.context .text :global(img) {
		height: 1.2em;
		vertical-align: middle;
	}
	.cw,
	textarea {
		font: inherit;
		/* 16px 未満だと iPhone で入力欄に入ったときに拡大される */
		font-size: max(16px, 1rem);
		color: var(--text);
		background: var(--surface);
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		padding: 0.45rem 0.6rem;
		width: 100%;
		box-sizing: border-box;
	}
	textarea {
		/* シートは画面の約1/3と低いので、CW の欄や添付があるときは本文の欄を縮めて、添付が隠れないようにする */
		flex: 1 1 4.5em;
		min-height: 2.8em;
		resize: none;
		line-height: 1.5;
		/* 本文の欄の中のスクロールが端まで来ても、下の画面に伝えない */
		overflow-y: auto;
		overscroll-behavior: contain;
	}
	.cw {
		flex: none;
		border-color: var(--warn);
	}
	.media {
		display: flex;
		gap: 0.4rem;
		margin: 0;
		padding: 0;
		list-style: none;
		overflow-x: auto;
		overscroll-behavior: contain;
		flex: none;
	}
	.media li {
		position: relative;
		flex: none;
		width: 60px;
		height: 60px;
		border-radius: 8px;
		overflow: hidden;
		border: 1px solid var(--border);
	}
	.media li.error {
		border-color: var(--danger);
	}
	.media img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}
	.media .status {
		position: absolute;
		inset: auto 0 0 0;
		padding: 0.1rem 0.2rem;
		font-size: 0.65rem;
		text-align: center;
		color: #fff;
		background: rgb(0 0 0 / 0.6);
	}
	.media li.error .status {
		background: var(--danger);
	}
	.remove {
		display: inline-grid;
		place-items: center;
		padding: 0.15rem;
		border: none;
		border-radius: 999px;
		background: none;
		color: var(--muted);
		cursor: pointer;
		flex: none;
	}
	.media .remove {
		position: absolute;
		top: 2px;
		right: 2px;
		color: #fff;
		background: rgb(0 0 0 / 0.55);
	}
	.tools {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.4rem 0.75rem;
		border-top: 1px solid var(--border);
		flex: none;
	}
	.tool {
		display: inline-grid;
		place-items: center;
		min-width: 36px;
		height: 36px;
		padding: 0 0.4rem;
		font: inherit;
		font-size: 0.85rem;
		font-weight: 600;
		border: 1px solid transparent;
		border-radius: 8px;
		background: none;
		color: var(--muted);
		cursor: pointer;
	}
	.tool:disabled {
		opacity: 0.5;
		cursor: default;
	}
	.tool.on {
		color: var(--warn-text);
		background: var(--warn-soft);
		border-color: var(--warn);
	}
	.tool.on-accent {
		color: var(--accent);
		background: var(--accent-soft);
		border-color: var(--accent);
	}
	.preview {
		flex: none;
		margin: 0;
		max-height: 4.6em;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 0.3rem 0.6rem;
		border: 1px dashed var(--border-strong);
		border-radius: 8px;
		font-size: 0.9rem;
		line-height: 1.5;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		color: var(--text);
	}
	.preview :global(.custom-emoji) {
		height: 1.5em;
		vertical-align: top;
	}
	.suggest {
		display: flex;
		gap: 0.3rem;
		padding: 0.3rem 0.75rem;
		overflow-x: auto;
		overscroll-behavior: contain;
		border-top: 1px solid var(--border);
		flex: none;
	}
	.suggest button {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		flex: none;
		max-width: 12rem;
		min-height: 36px;
		padding: 0.15rem 0.5rem;
		font: inherit;
		font-size: 0.8rem;
		border: 1px solid var(--border);
		border-radius: 999px;
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
	}
	.suggest button[aria-current='true'] {
		border-color: var(--accent);
		background: var(--accent-soft);
	}
	.suggest img {
		height: 24px;
		width: auto;
		max-width: 48px;
		object-fit: contain;
	}
	.suggest span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.picker {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		/* 縦に伸ばしたシートの下半分くらい（残りは本文の欄） */
		flex: 0 0 55%;
		min-height: 0;
		padding: 0.4rem 0.75rem;
		border-top: 1px solid var(--border);
	}
	.picker input {
		flex: none;
		font: inherit;
		font-size: max(16px, 1rem);
		padding: 0.35rem 0.6rem;
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		background: var(--surface);
		color: var(--text);
	}
	.picker .note {
		margin: 0;
		font-size: 0.85rem;
		color: var(--muted);
	}
	.grid {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(44px, 1fr));
		align-content: start;
		gap: 0.2rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.grid.codes {
		grid-template-columns: repeat(auto-fill, minmax(7rem, 1fr));
	}
	.grid button {
		display: grid;
		place-items: center;
		width: 100%;
		min-height: 44px;
		padding: 0.2rem;
		font: inherit;
		font-size: 0.75rem;
		border: none;
		border-radius: 8px;
		background: none;
		color: var(--text);
		cursor: pointer;
		overflow-wrap: anywhere;
	}
	.grid button:hover {
		background: var(--accent-soft);
	}
	.grid img {
		width: 32px;
		height: 32px;
		object-fit: contain;
	}
	.spacer {
		flex: 1;
	}
	.hint {
		font-size: 0.8rem;
		color: var(--muted);
		white-space: nowrap;
	}
	.hint.error {
		color: var(--danger);
	}
	.send {
		font: inherit;
		font-weight: 600;
		min-height: 36px;
		padding: 0.3rem 1.1rem;
		border-radius: 999px;
		border: 1px solid var(--accent);
		background: var(--accent);
		color: var(--on-accent);
		cursor: pointer;
	}
	.send:disabled {
		opacity: 0.5;
		cursor: default;
	}
</style>
