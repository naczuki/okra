<script lang="ts">
	import { emojiLabel } from '../nostr/content';
	import { confirmNsec } from '../stores/nsecGuard';
	// 自分のステータス（NIP-38 kind:30315、d = general）を編集する
	import { customEmojis, session } from '../nostr/session.svelte';
	import {
		expiryTime,
		isActiveStatus,
		STATUS_EXPIRY_LABEL,
		type StatusExpiry
	} from '../nostr/status';
	import { setMyStatus, statuses } from '../nostr/statuses.svelte';
	import { isSafeUrl } from '../nostr/tags';
	import { showCustomEmoji } from '../stores/settings.svelte';
	import { clock, errorText, toast } from '../stores/ui.svelte';
	import EmojiText from './EmojiText.svelte';
	import Icon from './Icon.svelte';
	import { t } from '../i18n';

	let { open = $bindable(false) }: { open?: boolean } = $props();

	let dialog = $state<HTMLDialogElement>();
	let input = $state<HTMLInputElement>();
	let content = $state('');
	let url = $state('');
	let expiry = $state<StatusExpiry | 'keep'>('none');
	let busy = $state(false);
	let emojiOpen = $state(false);
	let emojiQuery = $state('');

	const current = $derived.by(() => {
		const pk = session.pubkey;
		const s = pk ? statuses.get(pk)?.general : undefined;
		return isActiveStatus(s, clock.now) ? s : undefined;
	});
	const emojis = $derived(customEmojis());
	const emojiMap = $derived(Object.fromEntries(emojis.map((e) => [e.shortcode, e.url])));
	const filteredEmojis = $derived(
		(emojiQuery
			? emojis.filter((e) => e.shortcode.toLowerCase().includes(emojiQuery.toLowerCase()))
			: emojis
		).slice(0, 120)
	);
	const urlError = $derived(url.trim() !== '' && !isSafeUrl(url.trim()));
	const expiryChoices = $derived<(StatusExpiry | 'keep')[]>([
		...(current?.expiration ? (['keep'] as const) : []),
		'none',
		'30m',
		'1h',
		'4h',
		'today',
		'1w'
	]);

	$effect(() => {
		if (!dialog) return;
		if (open && !dialog.open) {
			// 今のステータスを入れて開く
			content = current?.content ?? '';
			url = current?.link?.type === 'url' ? current.link.url : '';
			expiry = current?.expiration ? 'keep' : 'none';
			emojiOpen = false;
			emojiQuery = '';
			dialog.showModal();
		} else if (!open && dialog.open) {
			dialog.close();
		}
	});

	function insertEmoji(shortcode: string) {
		const el = input;
		const code = `:${shortcode}:`;
		if (!el) {
			content += code;
			return;
		}
		const start = el.selectionStart ?? content.length;
		const end = el.selectionEnd ?? content.length;
		content = content.slice(0, start) + code + content.slice(end);
		const pos = start + code.length;
		requestAnimationFrame(() => {
			el.focus();
			el.setSelectionRange(pos, pos);
		});
	}

	function expirationValue(): number | undefined {
		if (expiry === 'keep') return current?.expiration;
		return expiryTime(expiry);
	}

	async function save(clear = false) {
		if (busy) return;
		if (!clear && urlError) return;
		if (!clear && !(await confirmNsec('publish', content, url))) return;
		busy = true;
		try {
			const sentTo = await setMyStatus(
				clear
					? { content: '' }
					: { content, url: url.trim() || undefined, expiration: content.trim() ? expirationValue() : undefined }
			);
			if (clear || !content.trim()) toast(t.status.toastCleared);
			else if (sentTo) toast(t.status.toastChangedSome(sentTo.length));
			else toast(t.status.toastChanged);
			open = false;
		} catch (e) {
			toast(errorText(e), true);
		} finally {
			busy = false;
		}
	}

	function expiryLabel(c: StatusExpiry | 'keep'): string {
		if (c === 'keep' && current?.expiration) {
			return t.status.expiryKeep(new Date(current.expiration * 1000).toLocaleString('ja-JP'));
		}
		return STATUS_EXPIRY_LABEL[c as StatusExpiry];
	}
</script>

<dialog
	bind:this={dialog}
	class="editor"
	aria-labelledby="status-editor-title"
	onclose={() => (open = false)}
>
	{#if open}
		<form
			onsubmit={(e) => {
				e.preventDefault();
				void save();
			}}
		>
			<h2 id="status-editor-title">{t.status.title}</h2>

			<div class="field">
				<label for="status-editor-text">{t.status.text}</label>
				<div class="row">
					<input
						bind:this={input}
						id="status-editor-text"
						type="text"
						bind:value={content}
						maxlength="280"
						placeholder={t.status.textPlaceholder}
						enterkeyhint="done"
					/>
					<button
						type="button"
						class="ghost"
						aria-expanded={emojiOpen}
						title={t.status.insertEmoji}
						aria-label={t.status.insertEmoji}
						onclick={() => (emojiOpen = !emojiOpen)}><Icon name="smile" size={20} /></button
					>
				</div>
			</div>

			{#if emojiOpen}
				<div class="emoji-box">
					<input type="search" bind:value={emojiQuery} placeholder={t.reaction.search} aria-label={t.reaction.search} />
					<ul class="emoji-grid" class:codes={!showCustomEmoji()}>
						{#each filteredEmojis as e (e.shortcode + e.url)}
							<li>
								<button type="button" title=":{e.shortcode}:" onclick={() => insertEmoji(e.shortcode)}>
									{#if showCustomEmoji()}
										<img src={e.url} alt=":{e.shortcode}:" aria-label={emojiLabel(e.shortcode)} loading="lazy" referrerpolicy="no-referrer" />
									{:else}
										:{e.shortcode}:
									{/if}
								</button>
							</li>
						{:else}
							<li class="muted">
								{emojis.length === 0 ? t.reaction.noCustomEmoji : t.common.notFound}
							</li>
						{/each}
					</ul>
				</div>
			{/if}

			{#if content.trim()}
				<p class="preview"><Icon name="status" size="1.05em" /> <EmojiText text={content.trim()} emojis={emojiMap} /></p>
			{/if}

			<label class="field">
				<span>{t.status.link}</span>
				<input type="url" bind:value={url} placeholder="https://…" inputmode="url" />
				{#if urlError}<small class="error">{t.status.linkError}</small>{/if}
			</label>

			<label class="field">
				<span>{t.status.expiry}</span>
				<select bind:value={expiry}>
					{#each expiryChoices as c (c)}
						<option value={c}>{expiryLabel(c)}</option>
					{/each}
				</select>
				<small>{t.status.expiryHint}</small>
			</label>

			<div class="actions">
				{#if current}
					<button type="button" class="danger" disabled={busy} onclick={() => save(true)}>{t.status.clear}</button>
				{/if}
				<span class="spacer"></span>
				<button type="button" disabled={busy} onclick={() => (open = false)}>{t.common.cancel}</button>
				<button type="submit" class="ok" disabled={busy || urlError}>{busy ? t.common.sending : t.status.save}</button>
			</div>
		</form>
	{/if}
</dialog>

<style>
	.editor {
		width: min(440px, calc(100vw - 24px));
		max-height: 90dvh;
		padding: 1rem;
		border: 1px solid var(--border);
		border-radius: var(--r-l);
		background: var(--surface);
		color: var(--text);
		overscroll-behavior: contain;
	}
	.editor::backdrop {
		background: rgb(0 0 0 / 0.4);
	}
	form {
		display: grid;
		gap: 0.75rem;
	}
	h2 {
		margin: 0;
		font-size: 1.05rem;
	}
	.field {
		display: grid;
		gap: 0.3rem;
		font-size: 0.9rem;
	}
	.field > span,
	.field > label {
		font-weight: 600;
	}
	small {
		color: var(--muted);
		font-size: 0.8rem;
		line-height: 1.5;
	}
	small.error {
		color: var(--danger);
	}
	.row {
		display: flex;
		gap: 0.4rem;
	}
	input,
	select {
		flex: 1;
		min-width: 0;
		font: inherit;
		padding: 0.45rem 0.6rem;
		border-radius: var(--r-s);
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
	}
	button {
		font: inherit;
		padding: 0.4rem 0.9rem;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		min-height: 38px;
	}
	button:disabled {
		opacity: 0.5;
		cursor: default;
	}
	.ghost {
		display: inline-grid;
		place-items: center;
		border-radius: var(--r-s);
		padding: 0.3rem 0.7rem;
	}
	.ok {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--on-accent);
		font-weight: 600;
	}
	.danger {
		color: var(--danger);
		border-color: var(--danger);
	}
	.actions {
		display: flex;
		gap: 0.5rem;
		align-items: center;
	}
	.spacer {
		flex: 1;
	}
	.preview {
		margin: 0;
		padding: 0.4rem 0.6rem;
		border-radius: var(--r-s);
		background: var(--surface-2);
		font-size: 0.85rem;
		color: var(--muted);
		overflow-wrap: anywhere;
		line-height: 1.45;
	}
	/* 実際の表示（ステータスの行）と同じく、絵文字の高さを行の高さと同じにして上にそろえる */
	.preview :global(.custom-emoji) {
		height: 1.45em;
		vertical-align: top;
	}
	.emoji-box {
		display: grid;
		gap: 0.4rem;
	}
	.emoji-grid {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(40px, 1fr));
		gap: 0.25rem;
		max-height: 180px;
		overflow-y: auto;
	}
	.emoji-grid.codes {
		display: flex;
		flex-wrap: wrap;
	}
	.emoji-grid button {
		width: 100%;
		min-height: 40px;
		padding: 0.2rem;
		border-radius: var(--r-s);
		border-color: var(--border);
		display: grid;
		place-items: center;
	}
	.emoji-grid.codes button {
		width: auto;
		font-size: 0.8rem;
		padding: 0.2rem 0.5rem;
	}
	.emoji-grid img {
		max-width: 28px;
		max-height: 28px;
	}
	.muted {
		grid-column: 1 / -1;
		color: var(--muted);
		font-size: 0.85rem;
	}
</style>
