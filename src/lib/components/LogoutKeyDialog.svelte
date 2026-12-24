<script lang="ts">
	// 秘密鍵がこの端末にしか無いアカウントで、ログアウトの前に出す確認（コピー → 保存 → チェックしてログアウト）。
	// 秘密鍵そのものは、コピーできなかったときしか画面に出さない（横や後ろから見られないように）。開いたときはキャンセルにフォーカス
	import { t } from '../i18n';

	let {
		open = $bindable(false),
		nsec,
		onlogout
	}: { open: boolean; nsec: string; onlogout: () => void } = $props();

	let dialog = $state<HTMLDialogElement>();
	let cancelButton = $state<HTMLButtonElement>();
	let saved = $state(false);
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
			saved = false;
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
	class="logout-key"
	aria-labelledby="logout-key-title"
	aria-describedby="logout-key-message"
	onclose={() => (open = false)}
>
	<h2 id="logout-key-title">{t.settings.logoutKeyTitle}</h2>
	<p id="logout-key-message">{t.settings.logoutKeyMessage}</p>
	<ol class="steps">
		{#each t.settings.logoutKeySteps as step (step)}<li>{step}</li>{/each}
	</ol>
	<div class="copy-row">
		<button type="button" onclick={copy}>{t.settings.logoutKeyCopy}</button>
		<span class="status" class:failed={copyStatus === 'failed'} role="status">
			{#if copyStatus === 'copied'}{t.settings.logoutKeyCopied}{:else if copyStatus === 'failed'}{t.settings.logoutKeyCopyFailed}{/if}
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
	<label class="check"><input type="checkbox" bind:checked={saved} /> {t.settings.logoutKeySaved}</label>
	<div class="actions">
		<button type="button" bind:this={cancelButton} onclick={() => (open = false)}>{t.common.cancel}</button>
		<button
			type="button"
			class="ok"
			disabled={!saved}
			onclick={() => {
				open = false;
				onlogout();
			}}>{t.settings.logoutKeyOk}</button
		>
	</div>
</dialog>

<style>
	.logout-key {
		width: min(420px, calc(100vw - 32px));
		padding: 1.1rem 1.1rem 0.9rem;
		border: 1px solid var(--border);
		border-radius: var(--r-l);
		background: var(--surface);
		color: var(--text);
	}
	.logout-key::backdrop {
		background: rgb(0 0 0 / 0.4);
	}
	h2 {
		margin: 0 0 0.5rem;
		font-size: 1.05rem;
	}
	p {
		margin: 0 0 0.6rem;
		color: var(--muted);
		font-size: 0.9rem;
		line-height: 1.6;
	}
	.steps {
		margin: 0 0 0.8rem;
		padding-left: 1.4rem;
		font-size: 0.9rem;
		line-height: 1.6;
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
	.check {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		margin: 0 0 0.9rem;
		font-size: 0.9rem;
		cursor: pointer;
	}
	.check input {
		width: 1.2rem;
		height: 1.2rem;
		margin: 0;
		accent-color: var(--accent);
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		flex-wrap: wrap;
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
		background: var(--danger);
		border-color: var(--danger);
		color: var(--on-danger);
		font-weight: 600;
	}
	.ok:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}
</style>
