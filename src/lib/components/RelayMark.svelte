<script lang="ts">
	// リレーのつながりの印（わかる人用モード）。接続中は小さい緑の丸、再接続中は↻、エラーは目立つ✕。
	// ふつうに切れているだけのリレーは無印（印が無いこと自体がふつう）。色だけでなく形でも分け、読み上げには状態の言葉を持たせる
	import { markOf } from '../nostr/relayStatus.svelte';
	import Icon from './Icon.svelte';
	import { t } from '../i18n';

	let { url }: { url: string } = $props();
	const mark = $derived(markOf(url));
</script>

{#if mark}
	<span class="mark {mark}" role="img" aria-label={t.settings.relayMark[mark]} title={t.settings.relayMark[mark]}>
		{#if mark === 'retry'}<Icon name="refresh" size="0.95em" />{:else if mark === 'error'}<Icon name="close" size="0.8em" />{/if}
	</span>
{/if}

<style>
	.mark {
		display: inline-grid;
		place-items: center;
		flex: none;
		line-height: 1;
	}
	.ok {
		width: 0.5em;
		height: 0.5em;
		border-radius: 999px;
		background: var(--accent);
	}
	.retry {
		color: var(--muted);
	}
	.error {
		width: 1.25em;
		height: 1.25em;
		border-radius: 999px;
		background: var(--danger);
		color: var(--on-danger);
	}
</style>
