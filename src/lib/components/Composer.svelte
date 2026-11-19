<script lang="ts">
	import { auth } from '../stores/auth.svelte';
	import {
		closeComposer,
		composer,
		EHAGAKI_BASE,
		EHAGAKI_MODULE,
		setComposerElement,
		type EHagakiComposerElement
	} from '../stores/composer.svelte';
	import { errorText, toast } from '../stores/ui.svelte';

	let host = $state<HTMLElement>();
	let element: EHagakiComposerElement | null = null;
	let mountedFor: string | null = null;

	// ログインしている間だけ eHagaki を1つ置く（1ドキュメント1インスタンスの制約）
	$effect(() => {
		const pk = auth.pubkey;
		if (!host) return;
		if (!pk) {
			teardown();
			return;
		}
		if (!composer.wanted || mountedFor === pk) return;
		teardown();
		void mount(pk, host);
	});

	async function mount(pk: string, target: HTMLElement) {
		mountedFor = pk;
		composer.error = '';
		try {
			await import(/* @vite-ignore */ EHAGAKI_MODULE);
			if (mountedFor !== pk) return;
			const el = document.createElement('ehagaki-composer') as EHagakiComposerElement;
			el.assetBase = EHAGAKI_BASE;
			// 自分側の window.nostr（nostr-login）で eHagaki にもログインする
			el.autoLogin = true;
			el.addEventListener('ehagaki-post-success', () => {
				toast('投稿しました');
				closeComposer();
				el.setContext({ reply: null, quotes: null }).catch(() => {});
			});
			el.addEventListener('ehagaki-post-error', (e) => {
				const code = (e as CustomEvent<{ code: string }>).detail?.code;
				toast(`投稿に失敗しました（${code}）`, true);
			});
			el.addEventListener('ehagaki-initialization-error', (e) => {
				composer.error = (e as CustomEvent<{ message: string }>).detail?.message ?? '初期化に失敗しました';
			});
			const settingsReady = el.setSettings({ locale: 'ja', themeMode: 'system' });
			target.append(el);
			element = el;
			setComposerElement(el);
			await el.whenReady();
			await settingsReady;
			if (element === el) composer.ready = true;
		} catch (e) {
			composer.error = `投稿画面（eHagaki）を読み込めませんでした：${errorText(e)}`;
		}
	}

	function teardown() {
		element?.remove();
		element = null;
		mountedFor = null;
		setComposerElement(null);
		composer.open = false;
		composer.wanted = false;
	}

	function onKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape' && composer.open) closeComposer();
	}
</script>

<svelte:window onkeydown={onKeydown} />

{#if composer.open}
	<button type="button" class="backdrop" aria-label="投稿画面を閉じる" onclick={closeComposer}></button>
{/if}

<div
	class="sheet"
	class:open={composer.open}
	role="dialog"
	aria-modal="true"
	aria-label="投稿"
	inert={!composer.open ? true : undefined}
>
	<div class="head">
		<span class="label">{composer.label || '投稿'}</span>
		<button type="button" onclick={closeComposer}>閉じる</button>
	</div>
	{#if composer.error}
		<p class="error">{composer.error}</p>
	{:else if !composer.ready}
		<p class="loading">投稿画面を準備しています…</p>
	{/if}
	<div class="host" bind:this={host}></div>
</div>

<style>
	.backdrop {
		position: fixed;
		inset: 0;
		background: rgb(0 0 0 / 0.35);
		border: none;
		z-index: 40;
	}
	.sheet {
		position: fixed;
		left: 0;
		right: 0;
		bottom: 0;
		margin: 0 auto;
		max-width: 640px;
		height: min(620px, 88dvh);
		display: flex;
		flex-direction: column;
		background: var(--surface);
		border-radius: 16px 16px 0 0;
		box-shadow: 0 -8px 30px rgb(0 0 0 / 0.2);
		z-index: 41;
		transform: translateY(105%);
		visibility: hidden;
		transition:
			transform 0.22s ease,
			visibility 0s linear 0.22s;
		padding-bottom: env(safe-area-inset-bottom);
	}
	.sheet.open {
		transform: none;
		visibility: visible;
		transition: transform 0.22s ease;
	}
	@media (prefers-reduced-motion: reduce) {
		.sheet,
		.sheet.open {
			transition: none;
		}
	}
	.head {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.5rem 0.75rem 0.5rem 1rem;
		border-bottom: 1px solid var(--border);
		flex: none;
	}
	.label {
		flex: 1;
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.head button {
		font: inherit;
		background: none;
		border: 1px solid var(--border-strong);
		border-radius: 999px;
		padding: 0.25rem 0.8rem;
		color: var(--text);
		cursor: pointer;
	}
	.host {
		flex: 1;
		min-height: 0;
	}
	.host :global(ehagaki-composer) {
		display: block;
		height: 100%;
	}
	.error,
	.loading {
		margin: 0;
		padding: 0.75rem 1rem;
		font-size: 0.9rem;
	}
	.error {
		color: var(--danger);
	}
	.loading {
		color: var(--muted);
	}
</style>
