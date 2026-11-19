<script lang="ts">
	import { react } from '../nostr/reactions.svelte';
	import { addEmojiTo, session, type EmojiDestination } from '../nostr/session.svelte';
	import { dTag, eventTitle, SHORTCODE_RE } from '../nostr/tags';
	import type { CustomEmoji, NostrEvent } from '../nostr/types';
	import { ensureComposer } from '../stores/composer.svelte';
	import { closePicker, errorText, toast } from '../stores/ui.svelte';

	let { target, onback }: { target: NostrEvent; onback: () => void } = $props();

	let shortcode = $state('');
	let url = $state('');
	let file = $state<File | null>(null);
	let destination = $state('10030');
	let busy = $state(false);
	let message = $state('');

	const preview = $derived(file ? URL.createObjectURL(file) : url.trim());
	$effect(() => {
		const p = preview;
		return () => {
			if (p.startsWith('blob:')) URL.revokeObjectURL(p);
		};
	});

	const validCode = $derived(SHORTCODE_RE.test(shortcode));
	const sets = $derived(session.myEmojiSets);

	function parseDestination(): EmojiDestination {
		if (destination === '10030') return { kind: 10030 };
		return { kind: 30030, d: destination.slice('30030:'.length) };
	}

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (!validCode) {
			message = 'ショートコードは半角英数字・ハイフン・アンダースコアだけ使えます';
			return;
		}
		if (!file && !/^https:\/\//.test(url.trim())) {
			message = '画像ファイルを選ぶか、https の画像URLを入れてください';
			return;
		}
		busy = true;
		message = '';
		try {
			// 1. 画像（ファイルなら eHagaki の uploadFile でアップロード）
			let imageUrl = url.trim();
			if (file) {
				message = '投稿画面（eHagaki）を準備しています…';
				const composer = await ensureComposer();
				if (typeof composer.uploadFile !== 'function') {
					throw new Error('この版の eHagaki では画像のアップロードを使えません');
				}
				message = 'アップロード中…';
				imageUrl = (await composer.uploadFile(file)).url;
			}

			const dest = parseDestination();
			const emoji: CustomEmoji = {
				shortcode,
				url: imageUrl,
				address: dest.kind === 30030 ? `30030:${session.pubkey}:${dest.d}` : undefined
			};

			// 2. その場でリアクションとして送る
			message = 'リアクションを送信中…';
			await react(target, { content: `:${shortcode}:`, emoji });

			// 3. そのまま絵文字リスト／絵文字セットにも追加（最新版を取ってから追記）
			message = '絵文字を登録中…';
			try {
				await addEmojiTo(dest, emoji);
			} catch (err) {
				throw new Error(`リアクションは送りましたが、絵文字の登録に失敗しました：${errorText(err)}`);
			}
			toast(`:${shortcode}: を作って送りました`);
			closePicker();
		} catch (err) {
			message = errorText(err);
		} finally {
			busy = false;
		}
	}
</script>

<form class="creator" onsubmit={submit}>
	<div class="row head">
		<button type="button" class="ghost" onclick={onback}>← 戻る</button>
		<strong>絵文字をその場で作る</strong>
	</div>

	<label>
		<span>ショートコード</span>
		<input
			type="text"
			bind:value={shortcode}
			placeholder="例：nosmado_ok"
			autocomplete="off"
			autocapitalize="off"
			spellcheck="false"
			pattern="[a-zA-Z0-9_\-]+"
			required
		/>
	</label>

	<fieldset>
		<legend>画像</legend>
		<label class="file">
			<span>ファイルからアップロード（eHagaki）</span>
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
			<span>または画像URL</span>
			<input
				type="url"
				bind:value={url}
				placeholder="https://…"
				disabled={!!file}
				inputmode="url"
			/>
		</label>
		{#if file}
			<button type="button" class="ghost small" onclick={() => (file = null)}>ファイルの選択をやめる</button>
		{/if}
	</fieldset>

	{#if preview}
		<div class="preview">
			<img src={preview} alt="プレビュー" referrerpolicy="no-referrer" />
			<code>:{shortcode || 'shortcode'}:</code>
		</div>
	{/if}

	<label>
		<span>追加先</span>
		<select bind:value={destination}>
			<option value="10030">自分の絵文字リスト（kind:10030）</option>
			{#each sets as s (dTag(s))}
				<option value="30030:{dTag(s)}">絵文字セット「{eventTitle(s)}」（kind:30030）</option>
			{/each}
		</select>
	</label>

	{#if message}<p class="message" role="status">{message}</p>{/if}

	<button type="submit" class="primary" disabled={busy}>作ってリアクションする</button>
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
	label {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		font-size: 0.85rem;
		color: var(--muted);
	}
	fieldset {
		border: 1px solid var(--border);
		border-radius: 10px;
		padding: 0.5rem 0.65rem 0.65rem;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	legend {
		font-size: 0.85rem;
		color: var(--muted);
		padding: 0 0.25rem;
	}
	input,
	select {
		font: inherit;
		color: var(--text);
		padding: 0.4rem 0.6rem;
		border-radius: 8px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
	}
	input[type='file'] {
		padding: 0.3rem;
	}
	button {
		font: inherit;
		padding: 0.4rem 0.8rem;
		border-radius: 8px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		min-height: 36px;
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
	}
	.preview {
		display: flex;
		align-items: center;
		gap: 0.6rem;
	}
	.preview img {
		max-width: 48px;
		max-height: 48px;
		border-radius: 6px;
		background: var(--surface-2);
	}
	.message {
		margin: 0;
		font-size: 0.85rem;
		color: var(--text);
	}
</style>
