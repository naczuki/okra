<script lang="ts">
	// 設定の「アカウント」から、秘密鍵をコピーする確認（ほかのクライアントにログインするときなど）。
	// 秘密鍵そのものは、コピーできなかったときしか画面に出さない（横や後ろから見られないように）。開いたときはキャンセルにフォーカス
	import { t } from '../i18n';
	import Icon from './Icon.svelte';

	let { open = $bindable(false), nsec }: { open: boolean; nsec: string } = $props();

	let dialog = $state<HTMLDialogElement>();
	let cancelButton = $state<HTMLButtonElement>();
	let copyStatus = $state<'' | 'copied' | 'failed'>('');
	let keyField = $state<HTMLTextAreaElement>();

	// コピーできない環境（一部のアプリ内ブラウザなど）では、秘密鍵を欄に出して全部選んでおく。鍵が画面に出るのはこのときだけ
	$effect(() => {
		if (copyStatus !== 'failed' || !keyField) return;
		keyField.focus();
		keyField.select();
	});

	$effect(() => {
		if (!dialog) return;
		if (open && !dialog.open) {
			copyStatus = '';
			dialog.showModal();
			cancelButton?.focus();
		} else if (!open && dialog.open) dialog.close();
	});

	async function copy() {
		try {
			await navigator.clipboard.writeText(nsec);
			copyStatus = 'copied';
		} catch {
			copyStatus = 'failed';
		}
	}
</script>

<dialog
	bind:this={dialog}
	class="nsec-copy"
	aria-labelledby="nsec-copy-title"
	aria-describedby="nsec-copy-message"
	onclose={() => (open = false)}
>
	<h2 id="nsec-copy-title">{t.settings.nsecCopyTitle}</h2>
	<p id="nsec-copy-message">{t.settings.nsecCopyMessage}</p>
	<div class="warn">
		<Icon name="info" size="1.25rem" />
		<ul>
			{#each t.settings.nsecCopyWarnings as w (w)}<li>{w}</li>{/each}
		</ul>
	</div>
	<div class="copy-row">
		<button type="button" class="primary" onclick={copy}><Icon name="copy" size="1.1em" />{t.settings.nsecCopyOk}</button>
		<span class="status" class:failed={copyStatus === 'failed'} role="status">
			{#if copyStatus === 'copied'}{t.settings.nsecCopied}{:else if copyStatus === 'failed'}{t.settings.logoutKeyCopyFailed}{/if}
		</span>
	</div>
	{#if copyStatus === 'failed'}
		<textarea
			bind:this={keyField}
			class="key"
			readonly
			rows="2"
			spellcheck="false"
			aria-label={t.settings.logoutKeyFieldLabel}
			onfocus={(e) => e.currentTarget.select()}>{nsec}</textarea
		>
	{/if}
	<p class="small">{t.settings.nsecCopyClipboardNote}</p>
	<div class="actions">
		<button type="button" bind:this={cancelButton} onclick={() => (open = false)}
			>{copyStatus ? t.common.close : t.common.cancel}</button
		>
	</div>
</dialog>

<style>
	.nsec-copy {
		width: min(440px, calc(100vw - 32px));
		padding: 1.1rem 1.1rem 0.9rem;
		border: 1px solid var(--border);
		border-radius: var(--r-l);
		background: var(--surface);
		color: var(--text);
	}
	.nsec-copy::backdrop {
		background: rgb(0 0 0 / 0.4);
	}
	h2 {
		margin: 0 0 0.5rem;
		font-size: 1.05rem;
	}
	p {
		margin: 0 0 0.7rem;
		color: var(--muted);
		font-size: 0.9rem;
		line-height: 1.6;
	}
	.small {
		font-size: 0.82rem;
	}
	.warn {
		display: flex;
		gap: 0.55rem;
		margin: 0 0 0.8rem;
		padding: 0.55rem 0.75rem;
		border: 1px solid var(--danger);
		border-radius: var(--r-s);
		font-size: 0.9rem;
		line-height: 1.6;
	}
	.warn > :global(svg) {
		flex: none;
		margin-top: 0.15rem;
		color: var(--danger);
	}
	.warn ul {
		margin: 0;
		padding-left: 1.1rem;
	}
	.copy-row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		align-items: center;
		margin: 0 0 0.8rem;
	}
	.status {
		font-size: 0.85rem;
		font-weight: 600;
		color: var(--accent);
	}
	.status.failed {
		color: var(--danger);
	}
	.key {
		display: block;
		width: 100%;
		box-sizing: border-box;
		margin: 0 0 0.8rem;
		padding: 0.5rem 0.6rem;
		border: 1px solid var(--border-strong);
		border-radius: var(--r-s);
		background: var(--bg);
		color: var(--text);
		font: 0.85rem/1.5 ui-monospace, monospace;
		word-break: break-all;
		resize: none;
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	button {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		font: inherit;
		padding: 0.45rem 1rem;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		min-height: 40px;
	}
	.primary {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--on-accent);
		font-weight: 600;
	}
</style>
