<script lang="ts">
	/**
	 * 投稿欄の「並べる」画面（2026-12-04）。本文を1行ずつ並べ、そのあいだへ画像・引用を動かす。
	 * 文章はここでは直さない（「完了」で書く画面に戻って直す）。動かすたびに、何行目のあとかを draft.placements に覚える。
	 * つまみをつまんで動かす（指でもすぐ動く。長押しは要らない）、↑↓ のボタン、つまみにフォーカスして Alt+↑↓
	 */
	import { tick } from 'svelte';
	import { displayName } from '../nostr/cache.svelte';
	import {
		arrangeItems,
		draft,
		placementsOf,
		quoteEvent,
		quoteMissing,
		quoteProfile,
		mediaName,
		unplace,
		setPlacements,
		type ArrangeItem
	} from '../stores/composer.svelte';
	import Avatar from './Avatar.svelte';
	import EmojiText from './EmojiText.svelte';
	import Icon from './Icon.svelte';
	import { emojiTags } from '../nostr/tags';
	import type { NostrEvent } from '../nostr/types';
	import { quoteParts, quotePartsText } from '../nostr/quoteLine';
	import QuoteKind from './QuoteKind.svelte';
	import { t } from '../i18n';

	let {
		ondone,
		onalt,
		focusKey = null
	}: {
		ondone: () => void;
		/** 画像・動画の説明（ALT）を書く */
		onalt: (id: number) => void;
		/** 開いたときにフォーカスするもの（書く画面の印から来たとき） */
		focusKey?: string | null;
	} = $props();

	const items = $derived(arrangeItems());
	const isDefault = $derived(Object.keys(draft.placements).length === 0);
	let list = $state<HTMLElement>();
	let message = $state('');
	let drag = $state<{ key: string; to: number; y: number } | null>(null);

	function nameOf(item: ArrangeItem): string {
		if (item.type === 'media') return mediaName(item.attachment);
		if (item.type === 'quote') {
			const event = quoteEvent(item.quote);
			const pubkey = event?.pubkey ?? item.quote.author;
			return pubkey ? t.composer.arrangeQuoteName(displayName(pubkey)) : t.composer.arrangeQuoteNoName;
		}
		return item.text;
	}

	/** i 番目に置いたときの場所の言い方（「〇〇」のあと） */
	function whereAt(next: readonly ArrangeItem[], i: number): string {
		for (let k = i - 1; k >= 0; k--) {
			const it = next[k];
			if (it.type === 'line') return t.composer.arrangeAfter(it.text.length > 12 ? `${it.text.slice(0, 12)}…` : it.text);
		}
		return t.composer.arrangeTop;
	}

	async function commit(next: ArrangeItem[], key: string, to: number, focus: 'grip' | 'up' | 'down' = 'grip') {
		setPlacements(placementsOf(next));
		const moved = next[to];
		message = t.composer.arrangeMoved(nameOf(moved), whereAt(next, to));
		await tick();
		const row = list?.querySelector<HTMLElement>(`[data-key="${key}"]`);
		const target = row?.querySelector<HTMLButtonElement>(`.${focus}`);
		(target && !target.disabled ? target : row?.querySelector<HTMLElement>('.grip'))?.focus();
	}

	function move(key: string, dir: -1 | 1, focus: 'grip' | 'up' | 'down') {
		const i = items.findIndex((x) => x.type !== 'line' && x.key === key);
		const j = i + dir;
		if (i < 0 || j < 0 || j >= items.length) return;
		const next = [...items];
		[next[i], next[j]] = [next[j], next[i]];
		void commit(next, key, j, focus);
	}

	function moveTo(key: string, to: number) {
		const i = items.findIndex((x) => x.type !== 'line' && x.key === key);
		if (i < 0 || to === i || to === i + 1) return;
		const next = [...items];
		const [item] = next.splice(i, 1);
		const at = to > i ? to - 1 : to;
		next.splice(at, 0, item);
		void commit(next, key, at);
	}

	function onGripKey(e: KeyboardEvent, key: string) {
		if (!e.altKey || e.ctrlKey || e.metaKey) return;
		const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
		if (!d) return;
		e.preventDefault();
		move(key, d, 'grip');
	}

	/** つまみでドラッグ。指でもすぐ動かす（つまみは touch-action: none なのでスクロールにならない） */
	function startDrag(e: PointerEvent, key: string) {
		if (!list || (e.pointerType === 'mouse' && e.button !== 0)) return;
		e.preventDefault();
		const grip = e.currentTarget as HTMLElement;
		grip.setPointerCapture(e.pointerId);
		const box = () => list!.getBoundingClientRect();
		const update = (ev: PointerEvent) => {
			if (!list) return;
			const rows = [...list.querySelectorAll<HTMLElement>(':scope > li')];
			const top = box().top - list.scrollTop;
			let to = rows.length;
			let y = 0;
			for (let k = 0; k < rows.length; k++) {
				const r = rows[k].getBoundingClientRect();
				if (ev.clientY < r.top + r.height / 2) {
					to = k;
					y = r.top - top - 3;
					break;
				}
			}
			if (to === rows.length && rows.length > 0) y = rows[rows.length - 1].getBoundingClientRect().bottom - top + 1;
			drag = { key, to, y };
		};
		const end = () => {
			grip.removeEventListener('pointermove', update);
			grip.removeEventListener('pointerup', end);
			grip.removeEventListener('pointercancel', end);
			const d = drag;
			drag = null;
			if (d) moveTo(d.key, d.to);
		};
		grip.addEventListener('pointermove', update);
		grip.addEventListener('pointerup', end);
		grip.addEventListener('pointercancel', end);
		update(e);
	}

	/** 配置を解除する（最後の、画像 → 引用の順の位置に戻る。添付・引用そのものは消さない） */
	async function release(item: ArrangeItem) {
		if (item.type === 'line') return;
		unplace(item.key);
		message = t.composer.arrangeRemoved(nameOf(item));
		await tick();
		list?.querySelector<HTMLElement>(`[data-key="${item.key}"] .grip`)?.focus();
	}

	function reset() {
		setPlacements({});
		message = t.composer.arrangeResetDone;
	}

	const altOf = (a: (typeof draft.media)[number]) => (a.alt !== undefined ? a.alt : (a.media?.alt ?? ''));

	$effect(() => {
		const key = focusKey;
		if (!key || !list) return;
		list.querySelector<HTMLElement>(`[data-key="${key}"] .grip`)?.focus();
	});
</script>

<!-- Esc は投稿欄を閉じずに、書く画面に戻る -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	class="arrange"
	onkeydown={(e) => {
		if (e.key === 'Escape' && !e.isComposing && !e.defaultPrevented) {
			e.preventDefault();
			ondone();
		}
	}}
>
	<div class="head">
		<p class="hint">{t.composer.arrangeHint}</p>
		<button type="button" class="done" onclick={ondone}>{t.composer.arrangeDone}</button>
	</div>
	<ul class="list" bind:this={list} aria-label={t.composer.arrangeList}>
		{#each items as item, i (item.type === 'line' ? `l${item.n}` : item.key)}
			{#if item.type === 'line'}
				<li class="line">{item.text}</li>
			{:else}
				{@const name = nameOf(item)}
				<li class="item" class:dragging={drag?.key === item.key} data-key={item.key}>
					<button
						type="button"
						class="grip"
						aria-label={t.composer.arrangeGrip(name)}
						aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
						onpointerdown={(e) => startDrag(e, item.key)}
						onkeydown={(e) => onGripKey(e, item.key)}><Icon name="grip" size={18} /></button
					>
					{#if item.type === 'media'}
						{@const a = item.attachment}
						{@const hasAlt = altOf(a) !== ''}
						<span class="thumb" aria-hidden="true">
							{#if a.kind === 'video'}
								<video src={a.preview} muted playsinline preload="metadata"></video>
							{:else if a.kind === 'audio'}
								<Icon name="music" size={20} />
							{:else}
								<img src={a.preview} alt="" draggable="false" />
							{/if}
						</span>
						<span class="name">{mediaName(a)}</span>
						<button
							type="button"
							class="small alt"
							class:on={hasAlt}
							aria-label={hasAlt ? t.composer.altEdit(mediaName(a)) : t.composer.altWrite(mediaName(a))}
							title={hasAlt ? altOf(a) : t.composer.altWriteTip}
							onclick={() => onalt(a.id)}>{hasAlt ? 'ALT✓' : 'ALT'}</button
						>
					{:else}
						{@const event = quoteEvent(item.quote)}
						{@const profile = quoteProfile(item.quote)}
						{@const who = profile ?? event?.pubkey}
						{@const parts = !profile && event ? quoteParts(event) : undefined}
						{@const kind = profile ? t.embed.kindProfile : parts?.kind}
						<span class="quote">
							<span class="qhead"
								><Icon name="quote" size={14} />{#if who}<Avatar pubkey={who} size={16} /><span class="who">{displayName(who)}</span
									>{/if}{#if kind}<QuoteKind label={kind} />{/if}</span
							>
							{#if parts}<span class="text"
									><EmojiText text={quotePartsText(parts)} emojis={Object.fromEntries(emojiTags(event!).map((e) => [e.shortcode, e.url]))} /></span
								>{:else if !profile}<span class="text">{quoteMissing(item.quote) ? t.note.notFound : t.common.loading}</span>{/if}
						</span>
					{/if}
					{#if item.key in draft.placements}
						<button
							type="button"
							class="small remove"
							aria-label={t.composer.arrangeRemove(name)}
							title={t.composer.arrangeRemove(name)}
							onclick={() => release(item)}><Icon name="close" size={14} /></button
						>
					{/if}
					<button type="button" class="small up" aria-label={t.composer.arrangeUp(name)} disabled={i === 0} onclick={() => move(item.key, -1, 'up')}
						><Icon name="arrow-up" size={16} /></button
					>
					<button
						type="button"
						class="small down"
						aria-label={t.composer.arrangeDown(name)}
						disabled={i === items.length - 1}
						onclick={() => move(item.key, 1, 'down')}><Icon name="arrow-down" size={16} /></button
					>
				</li>
			{/if}
		{/each}
		{#if drag}<span class="drop" style:top="{drag.y}px" aria-hidden="true"></span>{/if}
	</ul>
	{#if !isDefault}
		<button type="button" class="reset" onclick={reset}>{t.composer.arrangeReset}</button>
	{/if}
	<p class="visually-hidden" role="status">{message}</p>
</div>

<style>
	.arrange {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		flex: none;
	}
	.head {
		display: flex;
		align-items: flex-start;
		gap: 0.5rem;
	}
	.hint {
		flex: 1;
		margin: 0;
		font-size: var(--fs-s);
		color: var(--muted);
	}
	.done {
		flex: none;
		font: inherit;
		font-weight: 700;
		min-height: 32px;
		padding: 0.2rem 0.9rem;
		border: 0;
		border-radius: 999px;
		background: var(--accent);
		color: var(--on-accent);
		cursor: pointer;
	}
	.list {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		margin: 0;
		padding: 0.4rem;
		list-style: none;
		border: 1px solid var(--border);
		border-radius: var(--r-s);
	}
	.line {
		padding: 0.1rem 0.4rem;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		line-height: 1.5;
	}
	.item {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		min-width: 0;
		padding: 0.2rem 0.25rem 0.2rem 0;
		border: 1px solid var(--border-strong);
		border-radius: var(--r-s);
		background: var(--surface-2);
	}
	.item.dragging {
		opacity: 0.5;
	}
	.grip {
		flex: none;
		display: grid;
		place-items: center;
		width: 32px;
		height: 44px;
		padding: 0;
		border: 0;
		border-radius: var(--r-s);
		background: none;
		color: var(--muted);
		cursor: grab;
		/* 指でつまんだら、スクロールではなく動かす */
		touch-action: none;
	}
	.thumb {
		flex: none;
		width: 40px;
		height: 40px;
		border-radius: var(--media-radius);
		overflow: hidden;
		border: 1px solid var(--border);
		display: grid;
		place-items: center;
		background: var(--surface-2);
	}
	.thumb img,
	.thumb video {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}
	.name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: var(--fs-s);
	}
	.quote {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		font-size: var(--fs-s);
	}
	.qhead {
		display: flex;
		align-items: center;
		gap: 0.3rem;
		min-width: 0;
		color: var(--muted);
	}
	.who {
		color: var(--text);
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.quote .text {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--muted);
	}
	.quote .text :global(img) {
		height: 1.2em;
		vertical-align: middle;
	}
	.small {
		flex: none;
		display: grid;
		place-items: center;
		min-width: 32px;
		height: 32px;
		padding: 0 0.3rem;
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		background: var(--surface);
		color: var(--text);
		font: 700 0.7rem/1 var(--app-font);
		cursor: pointer;
	}
	.small:disabled {
		opacity: 0.35;
		cursor: default;
	}
	.alt.on {
		color: var(--accent);
		border-color: var(--accent);
	}
	.remove {
		color: var(--muted);
	}
	.drop {
		position: absolute;
		left: 0.4rem;
		right: 0.4rem;
		height: 3px;
		border-radius: 2px;
		background: var(--accent);
		pointer-events: none;
	}
	.reset {
		align-self: flex-start;
		font: inherit;
		font-size: var(--fs-s);
		padding: 0.1rem 0;
		border: 0;
		background: none;
		color: var(--link);
		text-decoration: underline;
		cursor: pointer;
	}
</style>
