<script lang="ts">
	import { toasts } from '../stores/ui.svelte';
</script>

<div class="toasts" role="status" aria-live="polite">
	{#each toasts as t (t.id)}
		<div class="toast" class:error={t.error}>{t.text}</div>
	{/each}
</div>

<style>
	.toasts {
		position: fixed;
		left: 50%;
		bottom: calc(5.5rem + max(var(--bottom-bar, 0px), env(safe-area-inset-bottom)));
		transform: translateX(-50%);
		display: grid;
		gap: 0.4rem;
		z-index: 60;
		width: min(92vw, 420px);
		pointer-events: none;
	}
	/* 広い画面：真ん中の列の真ん中に出す */
	:global(html.wide) .toasts {
		left: calc(var(--col-left) + var(--col-w) / 2);
	}
	.toast {
		padding: 0.6rem 0.9rem;
		border-radius: var(--r-s);
		background: var(--text);
		color: var(--bg);
		font-size: 0.9rem;
		box-shadow: 0 4px 16px rgb(0 0 0 / 0.2);
	}
	.toast.error {
		background: var(--danger);
		color: var(--on-danger);
	}
</style>
