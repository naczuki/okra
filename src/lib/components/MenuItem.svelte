<script lang="ts">
	// PopupMenu の1項目：アイコンと文字。押すとメニューを閉じてから動く。
	// href があれば、ほかのサイト（njump など）を新しいタブで開くリンクにする
	import type { Snippet } from 'svelte';
	import Icon, { type IconName } from './Icon.svelte';
	import { popupMenuCloser } from './PopupMenu.svelte';

	let {
		icon,
		danger = false,
		disabled = false,
		keepOpen = false,
		chevron = false,
		popovertarget,
		expanded,
		el = $bindable(),
		onclick,
		href,
		children
	}: {
		icon: IconName;
		/** 削除など（赤い文字） */
		danger?: boolean;
		disabled?: boolean;
		/** 押してもメニューを閉じない（メニューの中身を切り替える項目） */
		keepOpen?: boolean;
		/** 右端に「›」（押すとメニューの中が切り替わる項目） */
		chevron?: boolean;
		/** 押すと開く、重ねて出すメニュー（PopupMenu の side）の id */
		popovertarget?: string;
		/** 重ねて出すメニューが開いているか（読み上げ用） */
		expanded?: boolean;
		el?: HTMLElement;
		onclick?: () => void;
		/** 新しいタブで開くリンク（onclick の代わり） */
		href?: string;
		children: Snippet;
	} = $props();

	const close = popupMenuCloser();
</script>

{#if href}
	<a class="item" class:danger {href} target="_blank" rel="noopener noreferrer" onclick={close}>
		<Icon name={icon} size={20} />
		<span class="label">{@render children()}</span>
	</a>
{:else}
	<button
		bind:this={el}
		type="button"
		class="item"
		class:danger
		{disabled}
		{popovertarget}
		aria-expanded={expanded}
		onclick={() => {
			if (!keepOpen && !popovertarget) close();
			onclick?.();
		}}
	>
		<Icon name={icon} size={20} />
		<span class="label">{@render children()}</span>
		{#if chevron}<span class="chevron"><Icon name="chevron-right" size={16} /></span>{/if}
	</button>
{/if}

<style>
	.item {
		display: flex;
		align-items: center;
		gap: 0.85rem;
		width: 100%;
		min-height: 44px;
		padding: 0.5rem 1.1rem;
		border: none;
		background: none;
		color: var(--text);
		font: inherit;
		font-size: 0.95rem;
		text-align: left;
		text-decoration: none;
		box-sizing: border-box;
		cursor: pointer;
	}
	.item:hover,
	.item:focus-visible {
		background: var(--surface-2);
		outline: none;
	}
	.item:disabled {
		opacity: 0.5;
		cursor: default;
	}
	/* 赤い項目は太字にもする（色が見分けにくくても目立つように） */
	.item.danger {
		color: var(--danger);
		font-weight: 700;
	}
	.chevron {
		display: flex;
		margin-left: auto;
		color: var(--muted);
	}
	.label {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
