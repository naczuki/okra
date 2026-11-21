<script lang="ts">
	// プロフィール画面の自己紹介（kind:0 の about）と website。
	// 自己紹介は投稿の本文と同じ部品で出す（URL はリンクとリンクプレビュー、画像、nostr:npub… などのカード、#タグ、カスタム絵文字）
	import { profileEvent } from '../nostr/cache.svelte';
	import type { NostrEvent, Profile } from '../nostr/types';
	import Icon from './Icon.svelte';
	import NoteContent from './NoteContent.svelte';

	let { profile }: { profile: Profile } = $props();

	// 本文の部品は投稿（イベント）を受け取るので、kind:0 のタグ（カスタム絵文字など）と自己紹介で作る
	const aboutEvent = $derived.by<NostrEvent | undefined>(() => {
		if (!profile.about) return undefined;
		const source = profileEvent(profile.pubkey);
		return {
			id: source?.id ?? '',
			pubkey: profile.pubkey,
			created_at: profile.created_at,
			kind: 0,
			tags: source?.tags ?? [],
			content: profile.about,
			sig: source?.sig ?? ''
		};
	});

	function shortUrl(url: string) {
		try {
			const u = new URL(url);
			const s = (u.host + u.pathname + u.search).replace(/\/$/, '');
			return s.length > 48 ? s.slice(0, 47) + '…' : s;
		} catch {
			return url;
		}
	}
</script>

<div class="about">
	{#if aboutEvent}
		<NoteContent event={aboutEvent} />
	{/if}
	{#if profile.website}
		<a class="website" href={profile.website} target="_blank" rel="noopener noreferrer"
			><Icon name="link" size="1em" /><span>{shortUrl(profile.website)}</span></a
		>
	{/if}
</div>

<style>
	.about {
		padding: 0.2rem 1rem 0.6rem;
		font-size: 0.92rem;
	}
	.website {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		margin-top: 0.35rem;
		max-width: 100%;
		color: var(--link);
		overflow-wrap: anywhere;
	}
</style>
