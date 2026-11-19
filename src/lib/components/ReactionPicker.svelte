<script lang="ts">
	import { react, type ReactionChoice } from '../nostr/reactions.svelte';
	import { customEmojis } from '../nostr/session.svelte';
	import { closePicker, errorText, picker, toast } from '../stores/ui.svelte';
	import EmojiCreator from './EmojiCreator.svelte';

	let dialog = $state<HTMLDialogElement>();
	let query = $state('');
	let text = $state('');
	let sending = $state(false);

	const QUICK = ['+', '❤️', '😂', '🥰', '🎉', '🙏', '👀', '😭'];

	$effect(() => {
		if (!dialog) return;
		if (picker.target && !dialog.open) {
			query = '';
			text = '';
			dialog.showModal();
		} else if (!picker.target && dialog.open) {
			dialog.close();
		}
	});

	const emojis = $derived(customEmojis());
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

	async function send(choice: ReactionChoice) {
		const target = picker.target;
		if (!target || sending) return;
		sending = true;
		try {
			await react(target, choice);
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
	{#if picker.target}
		{#if picker.mode === 'create'}
			<EmojiCreator target={picker.target} onback={() => (picker.mode = 'pick')} />
		{:else}
			<div class="inner">
				<div class="row head">
					<strong>リアクション{picker.target.kind === 7 ? '（リアクションへ）' : ''}</strong>
					<button type="button" class="ghost" onclick={closePicker}>閉じる</button>
				</div>
				<div class="row quick">
					{#each QUICK as q (q)}
						<button type="button" class="emoji-btn" disabled={sending} onclick={() => send({ content: q })}>
							{q === '+' ? '👍' : q}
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
					<button type="button" onclick={() => (picker.mode = 'create')}>＋ 作る</button>
				</div>
				<ul class="grid">
					{#each filtered as e (e.shortcode + e.url)}
						<li>
							<button
								type="button"
								class="emoji-btn"
								title=":{e.shortcode}:"
								disabled={sending}
								onclick={() => send({ content: `:${e.shortcode}:`, emoji: e })}
							>
								<img src={e.url} alt=":{e.shortcode}:" loading="lazy" referrerpolicy="no-referrer" />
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
	.muted {
		grid-column: 1 / -1;
		color: var(--muted);
		font-size: 0.85rem;
		margin: 0.25rem 0;
	}
</style>
