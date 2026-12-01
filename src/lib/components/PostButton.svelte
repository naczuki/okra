<script lang="ts">
	// 投稿ボタン（下の真ん中）。ホーム・プロフィール・チャンネルの画面で同じものを使う。
	// 目立たせすぎないよう、小さめの丸と弱い影だけにしている
	import Icon from './Icon.svelte';

	let {
		label,
		onclick,
		hidden = false,
		layer = 10
	}: {
		/** 読み上げ用の名前（「投稿」「#チャンネル名 に投稿」など） */
		label: string;
		onclick: () => void;
		/** 投稿画面を開いている間は見えなくする（場所は空けたまま） */
		hidden?: boolean;
		/** z-index。重ねて開いた画面（20）の上に出すときは 21 */
		layer?: number;
	} = $props();
</script>

<button type="button" class="fab" class:hidden style:z-index={layer} aria-label={label} {onclick}
	><Icon name="pencil" size={22} /></button
>

<style>
	.fab {
		position: fixed;
		left: 50%;
		translate: -50% 0;
		/* 下に固定したタブの見出し（下端の余白を含む）の上に出す */
		bottom: calc(1rem + max(var(--bottom-bar, 0px), env(safe-area-inset-bottom)));
		width: 52px;
		height: 52px;
		padding: 0;
		border-radius: 50%;
		border: none;
		display: grid;
		place-items: center;
		background: var(--accent);
		color: var(--on-accent);
		box-shadow: 0 2px 8px rgb(var(--float-shadow) / 0.25);
		cursor: pointer;
	}
	/* 広い画面：真ん中の列の真ん中に置く（重ねて開いたプロフィール・チャンネルの画面） */
	:global(html.wide) .fab {
		left: calc(var(--col-left) + var(--col-w) / 2);
	}
	.hidden {
		visibility: hidden;
	}
	@media (prefers-reduced-motion: no-preference) {
		.fab {
			transition: scale 0.12s ease-out;
		}
	}
	.fab:active {
		scale: 0.94;
	}
	@media (forced-colors: active) {
		.fab {
			border: 1px solid ButtonText;
		}
	}
</style>
