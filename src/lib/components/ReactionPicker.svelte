<script lang="ts">
	import CloseButton from './CloseButton.svelte';
	import { emojiLabel } from '../nostr/content';
	import { confirmNsec } from '../stores/nsecGuard';
	import { react, reactionGroupKey, type ReactionChoice } from '../nostr/reactions.svelte';
	import { customEmojis, session, updateAppSettings } from '../nostr/session.svelte';
	import ReactionContent from './ReactionContent.svelte';
	import Icon from './Icon.svelte';
	import { closePicker, errorText, picker, toast } from '../stores/ui.svelte';
	import EmojiCreator from './EmojiCreator.svelte';
	import { showCustomEmoji } from '../stores/settings.svelte';
	import { recentReactions, rememberReaction } from '../stores/recentReactions.svelte';
	import { graphemes } from '../emoji/textEmoji';
	import type { CustomEmoji } from '../nostr/types';
	import { t } from '../i18n';

	let { where = 'main' }: {
		/** どこのピッカーか：main＝okra のページ、popout＝別ウィンドウに出した投稿欄の中（開いた側のものだけ出す） */
		where?: 'main' | 'popout';
	} = $props();

	let dialog = $state<HTMLDialogElement>();
	const mine = $derived(picker.open && picker.where === where);
	let query = $state('');
	let text = $state('');
	let sending = $state(false);

	// 上に並べるのは最近使ったもの（端末ごと。まだ何も送っていなければ前の固定の並び）。
	// 2文字以上の文字のリアクションと、画像を止めているときのカスタム絵文字は、横に長いボタンで出す
	const recent = $derived(recentReactions.items);
	const wide = (c: ReactionChoice) =>
		c.emoji ? !emojiImages : c.content !== '+' && graphemes(c.content).length > 1;

	$effect(() => {
		if (!dialog) return;
		if (mine && !dialog.open) {
			query = '';
			text = '';
			dialog.showModal();
		} else if (!mine && dialog.open) {
			dialog.close();
		}
	});

	const emojis = $derived(customEmojis());
	// モバイル用でカスタム絵文字を止めているときは、画像の代わりにショートコードを並べる
	const emojiImages = $derived(showCustomEmoji());
	const filtered = $derived(
		query ? emojis.filter((e) => e.shortcode.toLowerCase().includes(query.toLowerCase())) : emojis
	);

	// closedby="any" 未対応のブラウザ（Safari）向け：枠の外（::backdrop）をタップしたら閉じる
	function lightDismissFallback(e: MouseEvent) {
		if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;
		if (e.target !== dialog) return;
		const r = dialog.getBoundingClientRect();
		const inside =
			r.top <= e.clientY && e.clientY <= r.bottom && r.left <= e.clientX && e.clientX <= r.right;
		if (!inside) dialog.close();
	}

	const isDefault = $derived(picker.purpose === 'default');
	/** 投稿画面から開いたとき：選んだカスタム絵文字を本文に入れる（端末の絵文字・文字の入力欄は出さない） */
	const isPost = $derived(picker.purpose === 'post');
	// 投稿画面からのときは、最近使ったもののうちカスタム絵文字だけ出す
	const quick = $derived(isPost ? recent.filter((c) => c.emoji) : recent);

	function pickForPost(emoji: CustomEmoji) {
		picker.onPost?.(emoji);
		closePicker();
	}
	const current = $derived(session.appSettings.defaultReaction);

	async function send(choice: ReactionChoice) {
		if (sending) return;
		const target = picker.target;
		if (!isDefault && !target) return;
		sending = true;
		try {
			if (isDefault) {
				// デフォルトのリアクションを変える（NIP-78 に保存して端末間で同期）
				await updateAppSettings((s) => ({ ...s, defaultReaction: choice }));
				toast(t.reaction.toastDefaultChanged);
			} else if (target) {
				await react(target, choice);
				rememberReaction(choice);
			}
			closePicker();
		} catch (e) {
			toast(errorText(e), true);
		} finally {
			sending = false;
		}
	}
</script>

<dialog
	bind:this={dialog}
	class="picker"
	aria-label={t.reaction.picker}
	{...{ closedby: 'any' }}
	onclose={() => mine && closePicker()}
	onclick={lightDismissFallback}
>
	{#if mine}
		{#if picker.mode === 'create' && (picker.target || isPost)}
			<EmojiCreator
				target={picker.target}
				initialText={query.trim()}
				onback={() => (picker.mode = 'pick')}
				onpost={isPost ? (e) => picker.onPost?.(e) : undefined}
			/>
		{:else}
			<div class="inner">
				<div class="row head">
					<strong>
						{#if isDefault}
							{t.reaction.pickerTitleDefault}
						{:else if isPost}
							{t.reaction.pickerTitleInsert}
						{:else}
							{picker.target?.kind === 7
								? t.reaction.pickerTitleToReaction
								: picker.target?.kind === 6 || picker.target?.kind === 16
									? t.reaction.pickerTitleToRepost
									: t.reaction.pickerTitle}
						{/if}
					</strong>
					<CloseButton onclick={closePicker} />
				</div>
				{#if isDefault}
					<p class="current">
						{t.reaction.pickerCurrentDefault}<ReactionContent content={current.content} emojiUrl={current.emoji?.url} />
					</p>
				{/if}

				{#if quick.length > 0}
				<ul class="row quick" aria-label={t.reaction.recent}>
					{#each quick as c (reactionGroupKey(c.content, c.emoji?.url))}
						<li>
							<button
								type="button"
								class={wide(c) ? 'code-btn' : 'emoji-btn'}
								title={c.content}
								disabled={sending}
								onclick={() => (isPost && c.emoji ? pickForPost(c.emoji) : send(c))}
							>
								<ReactionContent content={c.content} emojiUrl={c.emoji?.url} />
							</button>
						</li>
					{/each}
				</ul>
				{/if}
				{#if !isPost}
				<form
					class="row"
					onsubmit={async (e) => {
						e.preventDefault();
						const content = text.trim();
						if (content && (await confirmNsec('publish', content))) send({ content });
					}}
				>
					<input
						type="text"
						bind:value={text}
						placeholder={t.reaction.textPlaceholder}
						aria-label={t.reaction.textLabel}
						maxlength="64"
					/>
					<button type="submit" disabled={sending || !text.trim()}>{t.common.send}</button>
				</form>
				{/if}
				<div class="row">
					<input type="search" bind:value={query} placeholder={t.reaction.search} aria-label={t.reaction.search} />
					{#if !isDefault}
						<button
							type="button"
							class="create"
							title={query.trim() ? t.reaction.createFromTextTip(query.trim()) : t.reaction.createTip}
							onclick={() => (picker.mode = 'create')}
							><Icon name="plus" size="1.05em" />{query.trim() ? t.reaction.createFromText : t.reaction.create}</button
						>
					{/if}
				</div>
				<ul class="grid">
					{#each filtered as e (e.shortcode + e.url)}
						<li>
							<button
								type="button"
								class={emojiImages ? 'emoji-btn' : 'code-btn'}
								title=":{e.shortcode}:"
								disabled={sending}
								onclick={() => (isPost ? pickForPost(e) : send({ content: `:${e.shortcode}:`, emoji: e }))}
							>
								{#if emojiImages}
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
	{/if}
</dialog>

<style>
	.picker {
		width: min(440px, calc(100vw - 24px));
		max-height: min(560px, 85dvh);
		padding: 0;
		border: 1px solid var(--border);
		border-radius: var(--r-l);
		background: var(--surface);
		color: var(--text);
		overscroll-behavior: contain;
	}
	.picker::backdrop {
		background: rgb(0 0 0 / 0.35);
	}
	.inner {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		padding: 0.75rem;
	}
	.row {
		display: flex;
		gap: 0.4rem;
		align-items: center;
	}
	.head {
		justify-content: space-between;
	}
	.quick {
		flex-wrap: wrap;
		list-style: none;
		margin: 0;
		padding: 0;
	}
	/* カスタム絵文字は高さをそろえ、横長は幅のまま並べる（一覧の幅より長いものは縮める） */
	.emoji-btn :global(.custom-emoji) {
		height: 28px;
		width: auto;
		max-width: 100%;
		object-fit: contain;
	}
	.code-btn :global(.reaction-text) {
		max-width: 10em;
	}
	input {
		flex: 1;
		min-width: 0;
		font: inherit;
		padding: 0.4rem 0.6rem;
		border-radius: var(--r-s);
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
	}
	button {
		font: inherit;
		padding: 0.35rem 0.75rem;
		border-radius: var(--r-s);
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		min-height: 36px;
	}
	button:disabled {
		opacity: 0.5;
		cursor: default;
	}
	.create {
		white-space: nowrap;
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
	}
	.emoji-btn {
		min-width: 44px;
		max-width: 100%;
		height: 44px;
		padding: 0 6px;
		display: grid;
		place-items: center;
		font-size: 1.3rem;
		border-color: var(--border);
	}
	.emoji-btn img {
		height: 28px;
		width: auto;
		max-width: 100%;
		object-fit: contain;
	}
	.grid {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		align-content: flex-start;
		gap: 0.3rem;
		max-height: 240px;
		overflow-y: auto;
	}
	.grid > li,
	.quick > li {
		max-width: 100%;
		min-width: 0;
	}
	.code-btn {
		font-size: 0.82rem;
		padding: 0.2rem 0.55rem;
		min-height: 34px;
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		border-color: var(--border);
	}
	.current {
		margin: 0;
		font-size: 0.9rem;
		color: var(--muted);
		display: flex;
		align-items: center;
		gap: 0.3rem;
	}
	.muted {
		flex-basis: 100%;
		color: var(--muted);
		font-size: 0.85rem;
		margin: 0.25rem 0;
	}
</style>
