<script lang="ts">
	/**
	 * okra の投稿画面（eHagaki の代わり。作っている途中なので、設定の「新しい投稿画面」で切り替える）。
	 * 今あるもの：本文・リプライ・引用・チャンネル・CW・ハッシュタグ・画像の添付（縮めてアップロード）。
	 * 組み立て・署名・送信は eHagaki のときと同じ（submitComposerPost）
	 */
	import { displayName } from '../nostr/cache.svelte';
	import { emojiTags, eventTitle } from '../nostr/tags';
	import type { NostrEvent } from '../nostr/types';
	import {
		addFiles,
		draft,
		removeAttachment,
		removeQuote,
		submitDraft,
		target
	} from '../stores/composer.svelte';
	import Avatar from './Avatar.svelte';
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

	function onKeydown(e: KeyboardEvent) {
		// Ctrl＋Enter（Mac は ⌘＋Enter）で投稿。変換中の Enter は使わない
		if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing) {
			e.preventDefault();
			send();
		}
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
			/>
		{/if}

		<textarea
			bind:this={textarea}
			bind:value={draft.text}
			onkeydown={onKeydown}
			placeholder="いまどうしてる？"
			aria-label="本文"
			rows="3"
		></textarea>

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
