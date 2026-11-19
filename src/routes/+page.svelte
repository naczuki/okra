<script lang="ts">
	import Header from '#lib/components/Header.svelte';
	import SwipeTabs, { type TabDef } from '#lib/components/SwipeTabs.svelte';
	import { channels } from '#lib/nostr/channels.svelte.js';
	import { session } from '#lib/nostr/session.svelte.js';
	import { auth, login } from '#lib/stores/auth.svelte.js';
	import { composer, openNewPost, prefetchComposer } from '#lib/stores/composer.svelte.js';
	import ChannelTab from '#lib/tabs/ChannelTab.svelte';
	import GlobalTab from '#lib/tabs/GlobalTab.svelte';
	import HomeTab from '#lib/tabs/HomeTab.svelte';
	import ListTab from '#lib/tabs/ListTab.svelte';
	import NotificationsTab from '#lib/tabs/NotificationsTab.svelte';

	// ホーム → 通知 → ピン留めチャンネル（1チャンネル1タブ）→ グローバル → リスト
	const tabs = $derived<TabDef[]>([
		{ key: 'home', label: 'ホーム' },
		{ key: 'notifications', label: '通知' },
		...session.pinnedChannels.map((p) => ({
			key: `channel:${p.id}`,
			label: `#${channels.get(p.id)?.name ?? 'チャンネル'}`
		})),
		{ key: 'global', label: 'グローバル' },
		{ key: 'list', label: 'リスト' }
	]);
	let index = $state(0);

	// タイムラインが出てしばらくしてから eHagaki を読み込んでおく
	let prefetched = false;
	$effect(() => {
		if (session.ready && !prefetched) {
			prefetched = true;
			prefetchComposer();
		}
	});
	const current = $derived(tabs[index]);

	function newPost() {
		const key = current?.key ?? '';
		if (key.startsWith('channel:')) {
			const info = channels.get(key.slice('channel:'.length));
			openNewPost(info);
		} else {
			openNewPost();
		}
	}
</script>

<div class="app">
	<Header />
	{#if !auth.pubkey}
		<main class="welcome">
			<h2>のすまど。</h2>
			<p>自分専用のNostrクライアントです。拡張機能（NIP-07）・Nostr Connect（NIP-46）・秘密鍵（nsec）でログインしてください。</p>
			<button type="button" onclick={login} disabled={!auth.initialized}>ログイン</button>
		</main>
	{:else if !session.ready}
		<main class="welcome">
			<p>読み込み中…（リレーリスト・フォロー・絵文字・ピン留めを取得しています）</p>
		</main>
	{:else}
		<SwipeTabs {tabs} bind:index>
			{#snippet panel(tab: TabDef, visited: boolean)}
				{#if visited}
					{#if tab.key === 'home'}
						<HomeTab active={visited} />
					{:else if tab.key === 'notifications'}
						<NotificationsTab active={visited} />
					{:else if tab.key === 'global'}
						<GlobalTab active={visited} />
					{:else if tab.key === 'list'}
						<ListTab active={visited} />
					{:else if tab.key.startsWith('channel:')}
						{@const pin = session.pinnedChannels.find((p) => `channel:${p.id}` === tab.key)}
						{#if pin}<ChannelTab {pin} active={visited} />{/if}
					{/if}
				{/if}
			{/snippet}
		</SwipeTabs>

		<button
			type="button"
			class="fab"
			class:hidden={composer.open}
			aria-label={current?.key.startsWith('channel:') ? `${current.label} に投稿` : '投稿'}
			onclick={newPost}>✎</button
		>
	{/if}
</div>

<style>
	.app {
		display: flex;
		flex-direction: column;
		height: 100dvh;
		max-width: 680px;
		margin: 0 auto;
		background: var(--surface);
		border-inline: 1px solid var(--border);
	}
	.welcome {
		padding: 2rem 1.25rem;
		line-height: 1.7;
	}
	.welcome h2 {
		margin: 0 0 0.5rem;
	}
	.welcome button {
		font: inherit;
		font-weight: 600;
		padding: 0.6rem 1.4rem;
		border-radius: 999px;
		border: none;
		background: var(--accent);
		color: var(--on-accent);
		cursor: pointer;
	}
	.fab {
		position: fixed;
		right: max(1.25rem, calc(50vw - 340px + 1.25rem));
		bottom: calc(1.25rem + env(safe-area-inset-bottom));
		width: 56px;
		height: 56px;
		border-radius: 50%;
		border: none;
		background: var(--accent);
		color: var(--on-accent);
		font-size: 1.5rem;
		box-shadow: 0 6px 18px rgb(0 0 0 / 0.25);
		cursor: pointer;
		z-index: 10;
	}
	.fab.hidden {
		visibility: hidden;
	}
</style>
