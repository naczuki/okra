<script lang="ts">
	import { confirmState, settleConfirm } from '../stores/confirm.svelte';
	import { t } from '../i18n';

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
	aria-labelledby="confirm-title"
	onclose={() => {
		if (confirmState.open) settleConfirm(false);
	}}
>
	<h2 id="confirm-title">{confirmState.title}</h2>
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
		border-radius: 14px;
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
