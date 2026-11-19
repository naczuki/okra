<script lang="ts">
	import { profiles, requestProfile, displayName } from '../nostr/cache.svelte';
	import { settings } from '../stores/settings.svelte';

	let { pubkey, size = 40 }: { pubkey: string; size?: number } = $props();

	$effect(() => requestProfile(pubkey));

	const profile = $derived(profiles.get(pubkey));
	let failedUrl = $state('');
	const hue = $derived(parseInt(pubkey.slice(0, 6), 16) % 360);
	const initial = $derived([...displayName(pubkey)][0]?.toUpperCase() ?? '?');
	const showImage = $derived(
		!!profile?.picture && !settings.dataSaver && failedUrl !== profile.picture
	);
</script>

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
</style>
