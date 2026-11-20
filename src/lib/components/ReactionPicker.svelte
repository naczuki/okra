<script lang="ts">
	import { react, type ReactionChoice } from '../nostr/reactions.svelte';
	import { customEmojis, session, updateAppSettings } from '../nostr/session.svelte';
	import ReactionContent from './ReactionContent.svelte';
	import Icon from './Icon.svelte';
	import { closePicker, errorText, picker, toast } from '../stores/ui.svelte';
	import EmojiCreator from './EmojiCreator.svelte';
	import { showCustomEmoji } from '../stores/settings.svelte';

	let dialog = $state<HTMLDialogElement>();
	let query = $state('');
	let text = $state('');
	let sending = $state(false);

	const QUICK = ['+', '❤️', '😂', '🥰', '🎉', '🙏', '👀', '😭'];

	$effect(() => {
		if (!dialog) return;
		if (picker.open && !dialog.open) {
			query = '';
			text = '';
			dialog.showModal();
		} else if (!picker.open && dialog.open) {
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
				toast('デフォルトのリアクションを変えました');
			} else if (target) {
				await react(target, choice);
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
	aria-label="リアクション"
	{...{ closedby: 'any' }}
	onclose={closePicker}
	onclick={lightDismissFallback}
>
	{#if picker.open}
		{#if picker.mode === 'create' && picker.target}
			<EmojiCreator
				target={picker.target}
				initialText={query.trim()}
				onback={() => (picker.mode = 'pick')}
			/>
		{:else}
			<div class="inner">
				<div class="row head">
					<strong>
						{#if isDefault}
							デフォルトのリアクションを選ぶ
						{:else}
							リアクション{picker.target?.kind === 7 ? '（リアクションへ）' : ''}
						{/if}
					</strong>
					<button type="button" class="ghost" onclick={closePicker}>閉じる</button>
				</div>
				{#if isDefault}
					<p class="current">
						今のデフォルト：<ReactionContent content={current.content} emojiUrl={current.emoji?.url} />
					</p>
				{/if}

				<div class="row quick">
					{#each QUICK as q (q)}
						<button type="button" class="emoji-btn" disabled={sending} onclick={() => send({ content: q })}>
							{#if q === '+'}<ReactionContent content="+" />{:else}{q}{/if}
						</button>
					{/each}
				</div>
				<form
					class="row"
					onsubmit={(e) => {
						e.preventDefault();
						if (text.trim()) send({ content: text.trim() });
					}}
				>
					<input
						type="text"
						bind:value={text}
						placeholder="絵文字や文字を入力"
						aria-label="リアクションの内容"
						maxlength="64"
					/>
					<button type="submit" disabled={sending || !text.trim()}>送る</button>
				</form>
				<div class="row">
					<input type="search" bind:value={query} placeholder="カスタム絵文字を探す" aria-label="カスタム絵文字を探す" />
					{#if !isDefault}
						<button
							type="button"
							class="create"
							title={query.trim() ? `「${query.trim()}」から絵文字を作る` : 'カスタム絵文字を作る'}
							onclick={() => (picker.mode = 'create')}
							><Icon name="plus" size="1.05em" />{query.trim() ? 'この文字で作る' : '作る'}</button
						>
					{/if}
				</div>
				<ul class="grid" class:codes={!emojiImages}>
					{#each filtered as e (e.shortcode + e.url)}
						<li>
							<button
								type="button"
								class={emojiImages ? 'emoji-btn' : 'code-btn'}
								title=":{e.shortcode}:"
								disabled={sending}
								onclick={() => send({ content: `:${e.shortcode}:`, emoji: e })}
							>
								{#if emojiImages}
									<img src={e.url} alt=":{e.shortcode}:" loading="lazy" referrerpolicy="no-referrer" />
								{:else}
									:{e.shortcode}:
								{/if}
							</button>
						</li>
					{:else}
						<li class="muted">
							{emojis.length === 0 ? 'カスタム絵文字（kind:10030）が見つかりません' : '見つかりません'}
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
		border-radius: 14px;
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
	}
	input {
		flex: 1;
		min-width: 0;
		font: inherit;
		padding: 0.4rem 0.6rem;
		border-radius: 8px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
	}
	button {
		font: inherit;
		padding: 0.35rem 0.75rem;
		border-radius: 8px;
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
	.ghost {
		border-color: transparent;
	}
	.create {
		white-space: nowrap;
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
	}
	.emoji-btn {
		width: 44px;
		height: 44px;
		padding: 0;
		display: grid;
		place-items: center;
		font-size: 1.3rem;
		border-color: var(--border);
	}
	.emoji-btn img {
		max-width: 32px;
		max-height: 32px;
	}
	.grid {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(44px, 1fr));
		gap: 0.3rem;
		max-height: 240px;
		overflow-y: auto;
	}
	.grid.codes {
		display: flex;
		flex-wrap: wrap;
		align-content: flex-start;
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
		grid-column: 1 / -1;
		color: var(--muted);
		font-size: 0.85rem;
		margin: 0.25rem 0;
	}
</style>
