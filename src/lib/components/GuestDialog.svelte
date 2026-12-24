<script lang="ts">
	// ログインしていない人（「ログインせずにのぞく」で見ている人）がリアクションなどを押したときの案内。
	// 押した瞬間がいちばん「はじめる」に進みやすいので、ログインより新規作成を主役にする（2026-12-06）
	import { guest, loginExisting, signup } from '../stores/guest.svelte';
	import { t } from '../i18n';

	let dialog = $state<HTMLDialogElement>();

	$effect(() => {
		if (!dialog) return;
		if (guest.prompt && !dialog.open) dialog.showModal();
		else if (!guest.prompt && dialog.open) dialog.close();
	});

	const title = $derived(
		guest.prompt === 'reaction'
			? t.peek.guestTitleReaction
			: guest.prompt === 'repost'
				? t.peek.guestTitleRepost
				: guest.prompt === 'post'
					? t.peek.guestTitlePost
					: guest.prompt === 'zap'
						? t.peek.guestTitleZap
						: t.peek.guestTitle
	);
</script>

<dialog bind:this={dialog} class="guest" aria-labelledby="guest-title" onclose={() => (guest.prompt = null)}>
	<h2 id="guest-title">{title}</h2>
	<p>{t.peek.guestMessage}</p>
	<button type="button" class="start" onclick={signup}>{t.peek.start}</button>
	<button type="button" class="login" onclick={loginExisting}>{t.peek.guestLogin}</button>
	<button type="button" class="close" onclick={() => (guest.prompt = null)}>{t.common.close}</button>
</dialog>

<style>
	.guest {
		width: min(400px, calc(100vw - 32px));
		padding: 1.1rem 1.1rem 0.9rem;
		border: 1px solid var(--border);
		border-radius: var(--r-l);
		background: var(--surface);
		color: var(--text);
	}
	.guest[open] {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	.guest::backdrop {
		background: rgb(0 0 0 / 0.4);
	}
	h2 {
		margin: 0;
		font-size: 1.05rem;
	}
	p {
		margin: 0 0 0.4rem;
		color: var(--muted);
		font-size: 0.9rem;
		line-height: 1.6;
	}
	button {
		font: inherit;
		cursor: pointer;
		min-height: 44px;
	}
	.start {
		padding: 0.55rem 1rem;
		border-radius: 999px;
		border: 1px solid var(--accent);
		background: var(--accent);
		color: var(--on-accent);
		font-weight: 700;
	}
	/* 文字だけ（下線と太字でボタンと分かるように） */
	.login {
		border: none;
		background: none;
		color: var(--accent);
		font-weight: 700;
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}
	.close {
		align-self: center;
		padding: 0.3rem 1.2rem;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--muted);
		min-height: 40px;
	}
</style>
