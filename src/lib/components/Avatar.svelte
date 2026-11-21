<script lang="ts">
	import { profiles, requestProfile, displayName, profileName } from '../nostr/cache.svelte';
	import { shortNpub } from '../nostr/links';
	import { openView } from '../stores/nav.svelte';
	import { settings } from '../stores/settings.svelte';

	let {
		pubkey,
		size = 40,
		link = false
	}: {
		pubkey: string;
		size?: number;
		/** タップでその人のプロフィール画面を開く */
		link?: boolean;
	} = $props();

	$effect(() => requestProfile(pubkey));

	const profile = $derived(profiles.get(pubkey));
	let failedUrl = $state('');
	const hue = $derived(parseInt(pubkey.slice(0, 6), 16) % 360);
	// 名前の無い人は npub の「npub1」の次の文字（みんな N にならないように）
	const initial = $derived(
		[...(profileName(pubkey) ?? shortNpub(pubkey).slice(5))][0]?.toUpperCase() ?? '?'
	);
	const showImage = $derived(
		!!profile?.picture && !settings.dataSaver && failedUrl !== profile.picture
	);

	function open(e: MouseEvent) {
		// 引用カードなど、外側のタップ（スレッドを開くなど）は動かさない
		e.stopPropagation();
		openView({ type: 'profile', pubkey });
	}
</script>

{#snippet face()}
	{#if showImage && profile?.picture}
		<img
			class="avatar"
			src={profile.picture}
			alt=""
			width={size}
			height={size}
			loading="lazy"
			decoding="async"
			referrerpolicy="no-referrer"
			style:width="{size}px"
			style:height="{size}px"
			onerror={() => (failedUrl = profile?.picture ?? '')}
		/>
	{:else}
		<span
			class="avatar placeholder"
			aria-hidden="true"
			style:width="{size}px"
			style:height="{size}px"
			style:font-size="{size * 0.45}px"
			style:background="hsl({hue} 30% 52%)">{initial}</span
		>
	{/if}
{/snippet}

{#if link}
	<button
		type="button"
		class="avatar-link"
		aria-label="{displayName(pubkey)} のプロフィール"
		style:width="{size}px"
		style:height="{size}px"
		onclick={open}>{@render face()}</button
	>
{:else}
	{@render face()}
{/if}

<style>
	.avatar {
		display: inline-block;
		flex: none;
		border-radius: 50%;
		object-fit: cover;
		background: var(--surface-2);
	}
	.placeholder {
		display: inline-grid;
		place-items: center;
		color: #fff;
		font-weight: 600;
		line-height: 1;
	}
	.avatar-link {
		all: unset;
		display: inline-flex;
		flex: none;
		border-radius: 50%;
		cursor: pointer;
	}
	.avatar-link:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
</style>
