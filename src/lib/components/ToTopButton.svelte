<script lang="ts">
	import { t } from '../i18n';
	// ↑（一番上に戻る）。投稿ボタン（下の真ん中）と同じ段の左端に、影なしの控えめな丸で出す（左利きなので左。2026-11-28）
	let { onclick }: { onclick: () => void } = $props();
</script>

<button type="button" class="to-top" aria-label={t.common.toTop} title={t.common.toTop} {onclick}>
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
		/* 列（最大 680px）の左端の内側。幅の広い画面では列に合わせる */
		left: max(1rem, calc(50vw - 340px + 1rem));
		/* 投稿ボタン（52px）と中心の高さを合わせる（40px なので 6px 上げる） */
		bottom: calc(1rem + 6px + max(var(--bottom-bar, 0px), env(safe-area-inset-bottom)));
		z-index: 10;
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		padding: 0;
		border-radius: 50%;
		border: 1px solid var(--border-strong);
		/* 下の投稿が透けて見える程度に薄くして、影なしで置く */
		background: color-mix(in oklab, var(--surface) 90%, transparent);
		color: var(--muted);
		cursor: pointer;
	}
	:global(html.wide) .to-top {
		left: calc(var(--col-left) + 1rem);
	}
	.to-top:hover {
		background: var(--surface-2);
		color: var(--text);
	}
</style>
