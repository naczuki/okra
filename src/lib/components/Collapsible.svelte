<script lang="ts">
	import type { Snippet } from 'svelte';
	import { t } from '../i18n';

	// 投稿の本文（引用カードやリンクのカード、画像も含む）が長いときは途中まで出して「続きを見る」で開く。
	// full のときは畳まない（スレッド画面で開いた投稿そのもの）。一度開いたら畳み直さない
	let { full = false, children }: { full?: boolean; children: Snippet } = $props();

	/** 畳んだときに見せる高さ（約15行分） */
	const LIMIT_EM = 30;
	/** 隠れる分がわずかなら畳まない（この高さを超えたときだけ畳む） */
	const COLLAPSE_EM = 36;

	let expanded = $state(false);
	let long = $state(false);
	let inner: HTMLDivElement | undefined = $state();

	// 画像や埋め込みが後から読み込まれて高さが変わるので、そのたびに測り直す
	$effect(() => {
		if (full || expanded || !inner) return;
		const el = inner;
		const check = () => {
			const em = parseFloat(getComputedStyle(el).fontSize) || 16;
			long = el.offsetHeight > em * COLLAPSE_EM;
		};
		const ro = new ResizeObserver(check);
		ro.observe(el);
		check();
		return () => ro.disconnect();
	});

	const collapsed = $derived(!full && !expanded && long);
</script>

<div class="box" class:collapsed style:--limit={`${LIMIT_EM}em`}>
	<div class="inner" bind:this={inner}>{@render children()}</div>
</div>
{#if collapsed}
	<button
		type="button"
		class="more"
		onclick={(e) => {
			e.stopPropagation();
			expanded = true;
		}}>{t.note.readMore}</button
	>
{/if}

<style>
	/* 子の余白がはみ出して高さの測り間違いにならないように */
	.inner {
		display: flow-root;
	}
	.collapsed {
		max-height: var(--limit);
		overflow: hidden;
		-webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 3em), transparent);
		mask-image: linear-gradient(to bottom, #000 calc(100% - 3em), transparent);
	}
	.more {
		all: unset;
		display: block;
		margin: 0.25rem 0 0;
		padding: 0.2rem 0;
		color: var(--accent);
		font-size: 0.85rem;
		cursor: pointer;
	}
	.more:hover {
		text-decoration: underline;
	}
	.more:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
		border-radius: 4px;
	}
</style>
