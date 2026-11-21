<script lang="ts">
	// 検索で見つかったプロフィール（kind:0）の1行：アイコン・名前・自己紹介。タップでプロフィール画面を開く
	import { parseProfile, putProfileEvent } from '../nostr/cache.svelte';
	import { shortNpub } from '../nostr/links';
	import type { NostrEvent } from '../nostr/types';
	import { openView } from '../stores/nav.svelte';
	import Avatar from './Avatar.svelte';
	import EmojiText from './EmojiText.svelte';

	let { event }: { event: NostrEvent } = $props();

	// アイコンや名前の表示（Avatar など）にも使えるよう、手元のプロフィールより新しければ覚えておく
	$effect(() => putProfileEvent(event));

	const profile = $derived(parseProfile(event));
	const emojis = $derived(profile?.emojis ?? {});
	const disp = $derived(profile?.display_name?.trim() || profile?.name?.trim() || shortNpub(event.pubkey));
	// display_name と name が両方あって違うときは name も出す
	const handle = $derived.by(() => {
		const d = profile?.display_name?.trim();
		const n = profile?.name?.trim();
		return d && n && d !== n ? n : undefined;
	});
</script>

<button type="button" class="row" onclick={() => openView({ type: 'profile', pubkey: event.pubkey })}>
	<Avatar pubkey={event.pubkey} size={44} />
	<span class="text">
		<span class="names">
			<strong><EmojiText text={disp} {emojis} /></strong>
			{#if handle}<span class="handle">@<EmojiText text={handle} {emojis} /></span>{/if}
		</span>
		{#if profile?.nip05}<span class="nip05">{profile.nip05}</span>{/if}
		{#if profile?.about}<span class="about"><EmojiText text={profile.about} {emojis} /></span>{/if}
	</span>
</button>

<style>
	.row {
		all: unset;
		box-sizing: border-box;
		display: flex;
		gap: 0.65rem;
		width: 100%;
		padding: 0.75rem 1rem;
		border-bottom: 1px solid var(--border);
		cursor: pointer;
		min-width: 0;
	}
	.row:hover {
		background: var(--surface-2);
	}
	.row:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	.text {
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
		flex: 1;
		min-width: 0;
	}
	.names {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.handle {
		margin-left: 0.35em;
		color: var(--muted);
		font-size: 0.85rem;
	}
	.nip05 {
		color: var(--muted);
		font-size: 0.8rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.about {
		font-size: 0.88rem;
		line-height: 1.5;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		line-clamp: 2;
		-webkit-line-clamp: 2;
		overflow: hidden;
	}
	.names :global(.custom-emoji) {
		height: 1.2em;
		vertical-align: middle;
	}
	/* 自己紹介は2行まで出すので、カスタム絵文字で行間が開かないよう、高さを行の高さと同じにして上にそろえる */
	.about :global(.custom-emoji) {
		height: 1.5em;
		vertical-align: top;
	}
</style>
