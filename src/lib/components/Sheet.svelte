<script lang="ts">
	// 画面の上に重ねて出すダイアログの枠（見出し・閉じるボタン・中身）。
	// 枠の外をタップしても Esc でも閉じる（closedby="any"。未対応の Safari では onclick で同じことをする）
	import type { Snippet } from 'svelte';
	import { t } from '../i18n';

	let {
		open = $bindable(false),
		title,
		wide = false,
		children
	}: {
		open?: boolean;
		title: string;
		/** 横に広く取る（JSON など） */
		wide?: boolean;
		children: Snippet;
	} = $props();

	let dialog = $state<HTMLDialogElement>();
	const uid = $props.id();

	$effect(() => {
		if (!dialog) return;
		if (open && !dialog.open) dialog.showModal();
		else if (!open && dialog.open) dialog.close();
	});

	function lightDismissFallback(e: MouseEvent) {
		if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;
		if (e.target !== dialog) return;
		const r = dialog.getBoundingClientRect();
		const inside = r.top <= e.clientY && e.clientY <= r.bottom && r.left <= e.clientX && e.clientX <= r.right;
		if (!inside) dialog.close();
	}
</script>

<dialog
	bind:this={dialog}
	class="sheet"
	class:wide
	aria-labelledby="{uid}-title"
	{...{ closedby: 'any' }}
	onclose={() => (open = false)}
	onclick={lightDismissFallback}
>
	{#if open}
		<div class="head">
			<h2 id="{uid}-title">{title}</h2>
			<button type="button" class="close" onclick={() => (open = false)}>{t.common.close}</button>
		</div>
		<div class="content">
			{@render children()}
		</div>
	{/if}
</dialog>

<style>
	.sheet {
		width: min(440px, calc(100vw - 24px));
		max-height: 88dvh;
		padding: 0;
		border: 1px solid var(--border);
		border-radius: 14px;
		background: var(--surface);
		color: var(--text);
		overscroll-behavior: contain;
	}
	.sheet.wide {
		width: min(640px, calc(100vw - 24px));
	}
	.sheet[open] {
		display: flex;
		flex-direction: column;
	}
	.sheet::backdrop {
		background: rgb(0 0 0 / 0.4);
	}
	.head {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.75rem 0.75rem 0.5rem 1rem;
		border-bottom: 1px solid var(--border);
	}
	h2 {
		flex: 1;
		min-width: 0;
		margin: 0;
		font-size: 1rem;
		overflow-wrap: anywhere;
		/* 見出しに長い名前などが入っても、中身が見えなくならないよう3行までにする */
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		overflow: hidden;
	}
	.close {
		font: inherit;
		font-size: 0.85rem;
		padding: 0.3rem 0.9rem;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		min-height: 34px;
		flex: none;
	}
	.content {
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 0.75rem 1rem 1rem;
	}
</style>
