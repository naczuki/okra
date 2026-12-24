<script lang="ts">
	import { confirmState as globalState, settleConfirm as globalSettle } from '../stores/confirm.svelte';
	import { t } from '../i18n';

	/**
	 * ふつうはアプリ全体で1つ（stores/confirm.svelte.ts）。投稿欄のように別の窓（常に手前）でも開く画面は、
	 * その中に自分用の state・onsettle を渡して置く（アプリ全体の確認は元の窓にしか出ないため）
	 */
	let { state: confirmState = globalState, onsettle: settleConfirm = globalSettle }: { state?: typeof globalState; onsettle?: (ok: boolean) => void } =
		$props();

	const uid = $props.id();
	let dialog = $state<HTMLDialogElement>();

	$effect(() => {
		if (!dialog) return;
		if (confirmState.open && !dialog.open) dialog.showModal();
		else if (!confirmState.open && dialog.open) dialog.close();
	});
</script>

<dialog
	bind:this={dialog}
	class="confirm"
	aria-labelledby="{uid}-title"
	onclose={() => {
		if (confirmState.open) settleConfirm(false);
	}}
>
	<h2 id="{uid}-title">{confirmState.title}</h2>
	{#if confirmState.message}<p>{confirmState.message}</p>{/if}
	<div class="actions">
		<button type="button" onclick={() => settleConfirm(false)}>{confirmState.cancelLabel || t.common.cancel}</button>
		<button type="button" class="ok" class:danger={confirmState.danger} onclick={() => settleConfirm(true)}>
			{confirmState.okLabel}
		</button>
	</div>
</dialog>

<style>
	.confirm {
		width: min(400px, calc(100vw - 32px));
		padding: 1.1rem 1.1rem 0.9rem;
		border: 1px solid var(--border);
		border-radius: var(--r-l);
		background: var(--surface);
		color: var(--text);
	}
	.confirm::backdrop {
		background: rgb(0 0 0 / 0.4);
	}
	h2 {
		margin: 0 0 0.5rem;
		font-size: 1.05rem;
	}
	p {
		margin: 0 0 0.8rem;
		color: var(--muted);
		font-size: 0.9rem;
		line-height: 1.6;
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 0.5rem;
	}
	button {
		font: inherit;
		padding: 0.45rem 1rem;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		min-height: 40px;
	}
	.ok {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--on-accent);
		font-weight: 600;
	}
	.ok.danger {
		background: var(--danger);
		border-color: var(--danger);
		color: var(--on-danger);
	}
</style>
