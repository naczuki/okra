<script lang="ts">
	import { profiles, refreshProfileSoon, requestProfile, displayName } from '../nostr/cache.svelte';
	import { inThreadView } from '../stores/threadView';
	import { untrack } from 'svelte';
	import { isImageDataUrl } from '../nostr/tags';
	import { openView } from '../stores/nav.svelte';
	import { seenRelays } from '../nostr/client';
	import { settings } from '../stores/settings.svelte';
	import { gazeAvatar } from './gazeAvatar.svelte';
	import { imageSrc, isBroken, markBroken, unmarkBroken, watchStall } from './brokenImages.svelte';
	import { clock } from '../stores/ui.svelte';
	import { isBirthdayOn } from '../nostr/profileExtras';
	import Icon from './Icon.svelte';
	import AnimatedImage from './AnimatedImage.svelte';
	import { t } from '../i18n';
	import { viewImageLink } from '../stores/imageViewer.svelte';
	import { isSafeUrl } from '../nostr/tags';

	let {
		pubkey,
		size = 40,
		link = false,
		seenIn,
		birthdayAlways = false,
		viewable = false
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
		/** 誕生日のケーキを、設定（showBirthday）にかかわらず出す（プロフィール画面の大きいアイコン） */
		birthdayAlways?: boolean;
		/**
		 * タップで画像を大きく出す（プロフィール画面の大きいアイコン）。投稿の画像と同じく画像の URL へのリンクにするので、
		 * 長押し・右クリックでブラウザのいつものメニュー（アドレスのコピーなど）も出る
		 */
		viewable?: boolean;
	} = $props();

	// スレッド画面では、持っていても取り直す（アイコン・名前を変えた直後でも、投稿を開けば新しいものが出る）
	const fresh = inThreadView();
	$effect(() => {
		requestProfile(pubkey);
		if (fresh) refreshProfileSoon(pubkey);
	});

	const profile = $derived(profiles.get(pubkey));
	// スレッド画面では、読み込めなくて代わりの絵にしているアイコンも、待たずに読み直す（1つのアイコンにつき1回）
	let retried = '';
	$effect(() => {
		const url = profile?.picture;
		if (!fresh || !url || url === retried) return;
		retried = url;
		if (untrack(() => isBroken(url))) unmarkBroken(url);
	});
	// data: のアイコンは読み込みの通信が無いので、通信量を抑えるモードでも出す。
	// 読み込めなかったものは、読み直して読み込めるまで代わりの絵にする（brokenImages。読み込めたらその場で戻る）
	const picture = $derived.by(() => {
		const url = profile?.picture;
		if (!url || isBroken(url)) return undefined;
		return settings.dataSaver && !isImageDataUrl(url) ? undefined : url;
	});

	// 今日が誕生日（NIP-24）なら右下にケーキを重ねる。小さいアイコン（引用・リアクション一覧など）では邪魔なので出さない。
	// 設定でオフにしたときは、プロフィール画面の大きいアイコンだけに出す。
	// 日付は時刻表示の時計で見直すので、開いたまま日付が変わっても切り替わる
	const BIRTHDAY_MIN_SIZE = 28;
	const birthday = $derived(
		(birthdayAlways || settings.showBirthday) &&
			size >= BIRTHDAY_MIN_SIZE &&
			isBirthdayOn(profile?.birthday, new Date(clock.now * 1000))
	);
	const badgeSize = $derived(Math.max(16, Math.round(size * 0.42)));

	function open(e: MouseEvent) {
		// 引用カードなど、外側のタップ（スレッドを開くなど）は動かさない
		e.stopPropagation();
		openView({ type: 'profile', pubkey, relays: seenIn ? seenRelays(seenIn) : undefined });
	}
</script>

{#snippet face()}
	{#if birthday}
		<span class="avatar-wrap" style:width="{size}px" style:height="{size}px"
			>{@render img()}<span
				class="birthday"
				title={t.note.birthday}
				style:width="{badgeSize}px"
				style:height="{badgeSize}px"><Icon name="cake" size="72%" /></span
			></span
		>
	{:else}
		{@render img()}
	{/if}
{/snippet}

{#snippet img()}
	<!-- アイコンが無い・出さない・読み込めなかったときは、公開鍵から作った絵（DiceBear の Gaze） -->
	{@const src = picture ? imageSrc(picture) : gazeAvatar(pubkey)}
	{#if src}
		<AnimatedImage
			class={picture ? 'avatar photo' : 'avatar'}
			{src}
			alt=""
			width={size}
			height={size}
			loading="lazy"
			decoding="async"
			referrerpolicy="no-referrer"
			style="width:{size}px;height:{size}px"
			cover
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
		aria-label={t.note.profileOf(displayName(pubkey))}
		style:width="{size}px"
		style:height="{size}px"
		onclick={open}>{@render face()}</button
	>
{:else if viewable && isSafeUrl(picture)}
	<a
		class="avatar-link zoom"
		href={picture}
		target="_blank"
		rel="noopener noreferrer"
		aria-label={t.profile.viewPicture}
		style:width="{size}px"
		style:height="{size}px"
		onclick={(e) => viewImageLink(e, picture)}>{@render face()}</a
	>
{:else}
	{@render face()}
{/if}

<style>
	/* img と止めたときの canvas は AnimatedImage の中にあるので :global */
	:global(.avatar) {
		display: inline-block;
		flex: none;
		border-radius: var(--avatar-radius);
		object-fit: cover;
		background: var(--surface-2);
	}
	/* 後ろの色は読み込むまでの場所取り。背景が透過の画像では、出たあとも残ると四隅に見えてしまうので消す（代わりの絵の背景には使う） */
	:global(.avatar.photo.loaded) {
		background: none;
	}
	.avatar-wrap {
		position: relative;
		display: inline-flex;
		flex: none;
	}
	.birthday {
		position: absolute;
		right: -14%;
		bottom: -14%;
		display: grid;
		place-items: center;
		border-radius: 50%;
		background: var(--surface);
		border: 1.5px solid var(--border);
		/* ケーキの赤（暗い画面では明るい赤になるように、色は危険の赤を借りる） */
		color: var(--danger);
		pointer-events: none;
	}
	.avatar-link {
		all: unset;
		display: inline-flex;
		flex: none;
		border-radius: var(--avatar-radius);
		cursor: pointer;
	}
	.avatar-link.zoom {
		cursor: zoom-in;
	}
	.avatar-link:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
</style>
