<script lang="ts">
	// ダイアログや投稿欄の見出しに置く「閉じる」ボタン（×のアイコン。2026-12-02 に文字の「閉じる」から変えた）。
	// 枠は付けず、投稿欄の「別ウィンドウで開く」と同じ形にそろえる。押せる範囲は 44px 角以上で、文字を大きくすると一緒に大きくなる
	import Icon from './Icon.svelte';
	import { t } from '../i18n';

	let {
		label = t.common.close,
		onclick
	}: {
		/** 読み上げ名とツールチップ */
		label?: string;
		onclick: () => void;
	} = $props();
</script>

<button type="button" class="close-x" aria-label={label} title={label} {onclick}><Icon name="close" size="1.35em" /></button>

<style>
	.close-x {
		display: grid;
		place-items: center;
		flex: none;
		width: max(44px, 2.5em);
		height: max(44px, 2.5em);
		/* 見出しの高さが増えないよう、上下と右に少し食い込ませる */
		margin: -4px -6px -4px 0;
		padding: 0;
		border: none;
		border-radius: 50%;
		background: none;
		color: var(--text);
		font: inherit;
		cursor: pointer;
	}
	.close-x:hover {
		background: var(--surface-2);
	}
</style>
