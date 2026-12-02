<script lang="ts">
	/**
	 * 別ウィンドウに出した投稿欄の中身（src/lib/stores/composerWindow.svelte.ts が窓に描く）。
	 * 上に「常に手前」「起動時に開く」のチェック（左）と「画面内に戻す」（右）。その下に、ページの投稿欄と同じ投稿画面（ComposerForm）
	 */
	import { composerLabel } from '../stores/composer.svelte';
	import { composerWindow, dock, focusPage, pipSupported, setOnTop, setStartup } from '../stores/composerWindow.svelte';
	import ComposerForm from './ComposerForm.svelte';
	import Icon from './Icon.svelte';
	import ReactionPicker from './ReactionPicker.svelte';
	import { t } from '../i18n';

	let { win }: { win: Window } = $props();

	const label = $derived(composerLabel());
	const showOnTop = pipSupported();

	// Esc で okra の本体へ戻る（2026-12-02 にユーザーから）。変換中の Esc・候補を閉じる Esc・ダイアログ（絵文字のピッカー）の中の Esc では戻らない。
	// 窓のキー操作なので、窓（win）に付ける（<svelte:window> だと okra の本体の窓になる）
	$effect(() => {
		const onKeydown = (e: KeyboardEvent) => {
			if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented) return;
			// 窓の中の要素は okra の本体で作ったものも窓で作ったものもあるので、instanceof ではなく closest があるかで見る
			if ((e.target as Partial<Element> | null)?.closest?.('dialog')) return;
			if (win.document.querySelector('dialog[open]')) return;
			e.preventDefault();
			focusPage();
		};
		win.addEventListener('keydown', onKeydown);
		return () => win.removeEventListener('keydown', onKeydown);
	});

	// 窓の名前（タスクバーに出る）。リプライ中などはその説明にする
	$effect(() => {
		win.document.title = t.composer.windowTitle(label);
	});
</script>

<main class="pop" aria-label={t.composer.label}>
	<div class="bar" role="group" aria-label={t.composer.windowSettings}>
		{#if showOnTop}
			<label
				><input
					type="checkbox"
					checked={composerWindow.ontop}
					onchange={(e) => setOnTop(e.currentTarget.checked)}
				/>{t.composer.alwaysOnTop}</label
			>
		{/if}
		<label
			><input
				type="checkbox"
				checked={composerWindow.startup}
				onchange={(e) => setStartup(e.currentTarget.checked)}
			/>{t.composer.openOnStartup}</label
		>
		<button type="button" class="dock" aria-label={t.composer.dock} title={t.composer.dock} onclick={dock}
			><Icon name="dock" size="1.2em" /></button
		>
	</div>
	{#if composerWindow.pinPending && composerWindow.open === 'window'}
		<p class="note" role="status">{t.composer.pinPending}</p>
	{/if}
	{#if label}
		<div class="label">{label}</div>
	{/if}
	<div class="form"><ComposerForm fill /></div>
</main>

<ReactionPicker where="popout" />

<style>
	/* 窓いっぱいに広げ、投稿画面の中だけスクロールする */
	:global(html.composer-window),
	:global(html.composer-window body) {
		height: 100%;
		margin: 0;
		overflow: hidden;
		background: var(--surface);
	}
	/* 窓そのものはスクロールしないので、スクロールバーの場所を空けない（本体は app.css で空けている） */
	:global(html.composer-window) {
		scrollbar-gutter: auto;
	}
	.pop {
		display: flex;
		flex-direction: column;
		height: 100vh;
		height: 100dvh;
		background: var(--surface);
		color: var(--text);
	}
	.bar {
		flex: none;
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.2rem 1rem;
		padding: 0.3rem 0.4rem 0.3rem 0.8rem;
		border-bottom: 1px solid var(--border);
		background: var(--surface-2);
		font-size: var(--fs-s);
	}
	label {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		min-height: 2rem;
		cursor: pointer;
	}
	input {
		width: 1.1em;
		height: 1.1em;
		margin: 0;
		accent-color: var(--accent);
	}
	.dock {
		margin-left: auto;
		display: grid;
		place-items: center;
		width: 2.25rem;
		height: 2.25rem;
		border: none;
		border-radius: 50%;
		background: none;
		color: var(--text);
		cursor: pointer;
	}
	.dock:hover {
		background: var(--surface);
	}
	.note {
		flex: none;
		margin: 0.5rem 0.75rem 0;
		padding: 0.4rem 0.7rem;
		border: 1px solid var(--border-strong);
		border-radius: var(--r-s);
		font-size: var(--fs-s);
	}
	.label {
		flex: none;
		padding: 0.45rem 1rem;
		border-bottom: 1px solid var(--border);
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.form {
		flex: 1 1 auto;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
</style>
