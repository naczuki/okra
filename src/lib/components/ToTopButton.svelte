<script lang="ts">
	// ↑（一番上に戻る）。左下に出す（下の真ん中は投稿ボタン）
	let { onclick }: { onclick: () => void } = $props();
</script>

<button type="button" class="to-top" aria-label="一番上に戻る" title="一番上に戻る" {onclick}>
	<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"
		><path
			d="M12 19V5M5.5 11.5 12 5l6.5 6.5"
			fill="none"
			stroke="currentColor"
			stroke-width="2.2"
			stroke-linecap="round"
			stroke-linejoin="round"
		/></svg
	>
</button>

<style>
	.to-top {
		position: fixed;
		left: max(1.25rem, calc(50vw - 340px + 1.25rem));
		bottom: calc(1.25rem + 6px + max(var(--bottom-bar, 0px), env(safe-area-inset-bottom)));
		z-index: 10;
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		border-radius: 50%;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		box-shadow: 0 4px 14px rgb(0 0 0 / 0.2);
		cursor: pointer;
	}
</style>
