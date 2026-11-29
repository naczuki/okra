<script lang="ts">
	import { profiles, requestProfile, displayName } from '../nostr/cache.svelte';
	import { isImageDataUrl } from '../nostr/tags';
	import { openView } from '../stores/nav.svelte';
	import { seenRelays } from '../nostr/client';
	import { settings } from '../stores/settings.svelte';
	import { gazeAvatar } from './gazeAvatar.svelte';
	import { isBroken, markBroken, watchStall } from './brokenImages.svelte';

	let {
		pubkey,
		size = 40,
		link = false,
		seenIn
	}: {
		pubkey: string;
		size?: number;
		/** タップでその人のプロフィール画面を開く */
		link?: boolean;
		/**
		 * この人のイベントの ID（投稿・リアクションなど）。プロフィールを開くとき、それを受け取ったリレーも探す先にする
		 * （リレーリストが見つからない人でも投稿を探せるように）
		 */
		seenIn?: string;
	} = $props();

	$effect(() => requestProfile(pubkey));

	const profile = $derived(profiles.get(pubkey));
	// data: のアイコンは読み込みの通信が無いので、通信量を抑えるモードでも出す。
	// 読み込めなかったものは、読み直して読み込めるまで代わりの絵にする（brokenImages。読み込めたらその場で戻る）
	const picture = $derived.by(() => {
		const url = profile?.picture;
		if (!url || isBroken(url)) return undefined;
		return settings.dataSaver && !isImageDataUrl(url) ? undefined : url;
	});

	function open(e: MouseEvent) {
		// 引用カードなど、外側のタップ（スレッドを開くなど）は動かさない
		e.stopPropagation();
		openView({ type: 'profile', pubkey, relays: seenIn ? seenRelays(seenIn) : undefined });
	}
</script>

{#snippet face()}
	<!-- アイコンが無い・出さない・読み込めなかったときは、公開鍵から作った絵（DiceBear の Gaze） -->
	{@const src = picture ?? gazeAvatar(pubkey)}
	{#if src}
		<img
			class="avatar"
			{src}
			alt=""
			width={size}
			height={size}
			loading="lazy"
			decoding="async"
			referrerpolicy="no-referrer"
			style:width="{size}px"
			style:height="{size}px"
			onerror={() => {
				if (picture) markBroken(picture);
			}}
			{@attach picture && !isImageDataUrl(picture) ? watchStall(picture) : undefined}
		/>
	{:else}
		<span class="avatar" aria-hidden="true" style:width="{size}px" style:height="{size}px"></span>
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
		border-radius: var(--avatar-radius);
		object-fit: cover;
		background: var(--surface-2);
	}
	.avatar-link {
		all: unset;
		display: inline-flex;
		flex: none;
		border-radius: var(--avatar-radius);
		cursor: pointer;
	}
	.avatar-link:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
</style>
