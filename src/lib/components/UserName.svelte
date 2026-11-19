<script lang="ts">
	import { displayName, profiles, requestProfile } from '../nostr/cache.svelte';
	import { openView } from '../stores/nav.svelte';
	import EmojiText from './EmojiText.svelte';

	let { pubkey, at = false }: { pubkey: string; at?: boolean } = $props();
	$effect(() => requestProfile(pubkey));
	const emojis = $derived(profiles.get(pubkey)?.emojis ?? {});
</script>

<button class="name" type="button" onclick={(e) => { e.stopPropagation(); openView({ type: 'profile', pubkey }); }}>
	{#if at}@{/if}<EmojiText text={displayName(pubkey)} {emojis} />
</button>

<style>
	.name {
		all: unset;
		cursor: pointer;
		font-weight: 600;
		color: inherit;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		max-width: 100%;
	}
	.name:hover {
		text-decoration: underline;
	}
	.name:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
</style>
