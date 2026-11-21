<script lang="ts">
	import { asset } from '$app/paths';
	import { auth, login } from '../stores/auth.svelte';
	import { openView } from '../stores/nav.svelte';
	import { settings, showCustomEmoji, toggleDataSaver } from '../stores/settings.svelte';
	import Avatar from './Avatar.svelte';
	import Icon from './Icon.svelte';
</script>

<header class="header">
	<!-- アプリ名の後ろにアプリのアイコン（オクラの輪切り）。名前を書いてあるので画像の説明は空にする -->
	<h1>okra<img class="app-icon" src={asset('icon.svg')} alt="" width="24" height="24" /></h1>

	<!-- 通信量モード：1タップで切り替え -->
	<button
		type="button"
		class="saver"
		class:on={settings.dataSaver}
		aria-pressed={settings.dataSaver}
		title={settings.dataSaver
			? `モバイル用：画像・動画・アイコン・リンクプレビュー${showCustomEmoji() ? '' : '・カスタム絵文字'}${settings.showStatus && !settings.showStatusInDataSaver ? '・ステータス' : ''}を止めています（タップでWiFi用へ）`
			: 'WiFi用：全部表示しています（タップでモバイル用へ）'}
		onclick={toggleDataSaver}
	>
		<Icon name={settings.dataSaver ? 'phone' : 'wifi'} size="1.15em" />{settings.dataSaver ? '節約中' : 'WiFi'}
	</button>

	<button type="button" class="icon" aria-label="検索" onclick={() => openView({ type: 'search' })}>
		<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"
			><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2" /><path
				d="m16 16 4.5 4.5"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
			/></svg
		>
	</button>
	<button type="button" class="icon" aria-label="設定" onclick={() => openView({ type: 'settings' })}>
		<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"
			><path
				d="M4 7h10M18 7h2M4 17h4M12 17h8"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
			/><circle cx="16" cy="7" r="2" fill="none" stroke="currentColor" stroke-width="2" /><circle
				cx="10"
				cy="17"
				r="2"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
			/></svg
		>
	</button>
	{#if auth.pubkey}
		<button
			type="button"
			class="icon me"
			aria-label="自分のプロフィール"
			onclick={() => auth.pubkey && openView({ type: 'profile', pubkey: auth.pubkey })}
		>
			<Avatar pubkey={auth.pubkey} size={30} />
		</button>
	{:else}
		<button type="button" class="login" onclick={login}>ログイン</button>
	{/if}
</header>

<style>
	.header {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.4rem 0.6rem 0.4rem 1rem;
		padding-top: max(0.4rem, env(safe-area-inset-top));
		background: var(--surface);
		flex: none;
	}
	h1 {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		margin: 0;
		font-size: 1.1rem;
		letter-spacing: 0.04em;
		margin-right: auto;
		white-space: nowrap;
	}
	.app-icon {
		flex: none;
		border-radius: 6px;
	}
	button {
		font: inherit;
		color: var(--text);
		background: none;
		border: none;
		cursor: pointer;
	}
	.icon {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		border-radius: 50%;
	}
	.icon:hover {
		background: var(--surface-2);
	}
	.saver {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		font-size: 0.82rem;
		padding: 0.3rem 0.7rem;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		min-height: 34px;
		white-space: nowrap;
	}
	.saver.on {
		background: var(--warn-soft);
		border-color: var(--warn);
		color: var(--warn-text);
		font-weight: 600;
	}
	.login {
		padding: 0.35rem 0.9rem;
		border-radius: 999px;
		background: var(--accent);
		color: var(--on-accent);
		font-weight: 600;
	}
</style>
