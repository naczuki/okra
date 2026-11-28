<script lang="ts">
	import { displayName, profiles, requestProfile } from '../nostr/cache.svelte';
	import { openView } from '../stores/nav.svelte';
	import { seenRelays } from '../nostr/client';
	import EmojiText from './EmojiText.svelte';

	let {
		pubkey,
		at = false,
		full = false,
		seenIn
	}: {
		pubkey: string;
		at?: boolean;
		/** display_name と name を両方出す（同じなら1つだけ） */
		full?: boolean;
		/**
		 * この人のイベントの ID（投稿・リアクションなど）。プロフィールを開くとき、それを受け取ったリレーも探す先にする
		 * （リレーリストが見つからない人でも投稿を探せるように）
		 */
		seenIn?: string;
	} = $props();
	$effect(() => requestProfile(pubkey));
	const profile = $derived(profiles.get(pubkey));
	const emojis = $derived(profile?.emojis ?? {});
	// display_name と name の両方があって違うときだけ、name を後ろに薄く出す
	const handle = $derived.by(() => {
		if (!full) return undefined;
		const disp = profile?.display_name?.trim();
		const name = profile?.name?.trim();
		return disp && name && disp !== name ? name : undefined;
	});
</script>

<button
	class="name"
	type="button"
	onclick={(e) => {
		e.stopPropagation();
		openView({ type: 'profile', pubkey, relays: seenIn ? seenRelays(seenIn) : undefined });
	}}
>
	{#if at}@{/if}<EmojiText text={displayName(pubkey)} {emojis} />{#if handle}<span class="handle"
			>@<EmojiText text={handle} {emojis} /></span
		>{/if}
</button>

<style>
	.name {
		all: unset;
		cursor: pointer;
		font-weight: 700;
		font-feature-settings: 'palt';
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
	.handle {
		margin-left: 0.35em;
		font-weight: 400;
		font-size: 0.88em;
		color: var(--muted);
	}
</style>
