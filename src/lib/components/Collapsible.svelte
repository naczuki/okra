<script lang="ts">
	import type { Snippet } from 'svelte';
	import { tick } from 'svelte';
	import Icon from './Icon.svelte';
	import { t } from '../i18n';

	// 投稿の本文（引用カードやリンクのカード、画像も含む）が長いときは途中まで出して「続きを見る」で開く。
	// 開いたあとは同じ場所のボタンが「閉じる」になる。full のときは畳まない（スレッド画面で開いた投稿そのもの）
	let { full = false, children }: { full?: boolean; children: Snippet } = $props();

	/** 畳んだときに見せる高さ（約15行分） */
	const LIMIT_EM = 30;
	/** 隠れる分がわずかなら畳まない（この高さを超えたときだけ畳む） */
	const COLLAPSE_EM = 36;

	let expanded = $state(false);
	let long = $state(false);
	let inner: HTMLDivElement | undefined = $state();
	let box: HTMLDivElement | undefined = $state();

	// 画像や埋め込みが後から読み込まれて高さが変わるので、そのたびに測り直す（開いている間は測らない）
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

	/** 閉じたとき、本文の頭が画面の上に隠れていたら見える所まで戻す（どこを読んでいたか分からなくならないように） */
	async function close() {
		expanded = false;
		await tick();
		if (box && box.getBoundingClientRect().top < 0) box.scrollIntoView({ block: 'start' });
	}
</script>

<div class="box" class:collapsed style:--limit={`${LIMIT_EM}em`} bind:this={box}>
	<div class="inner" bind:this={inner}>{@render children()}</div>
</div>
{#if !full && long}
	<button
		type="button"
		class="more"
		aria-expanded={expanded}
		onclick={(e) => {
			e.stopPropagation();
			if (expanded) void close();
			else expanded = true;
		}}
		><Icon name={expanded ? 'chevron-up' : 'chevron-down'} size="1.1em" />{expanded
			? t.note.readLess
			: t.note.readMore}</button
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
	/* 閉じたときに画面の上へ戻す位置（ヘッダーの下に隠れないように） */
	.box {
		scroll-margin-top: 7rem;
	}
	/* 本文の左端にそろえた枠つきのボタン（色だけでなく ▾▴ の向きと文字で開く・閉じるが分かる） */
	.more {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		margin: 0.35rem 0 0;
		padding: 0.25rem 0.9rem 0.25rem 0.6rem;
		border: 1px solid var(--accent);
		border-radius: 999px;
		background: var(--surface);
		color: var(--accent);
		font: inherit;
		font-size: 0.88rem;
		font-weight: 700;
		line-height: 1.4;
		cursor: pointer;
	}
	.more:hover {
		background: var(--accent-soft);
	}
	.more:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
</style>
