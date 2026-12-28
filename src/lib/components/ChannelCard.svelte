<script lang="ts">
	// 投稿に貼られたチャンネル（NIP-28）の引用カード。作成（kind:40）か情報の更新（kind:41）のイベントを受け取り、
	// そのチャンネルの最新の画像・名前・説明で出す（kind:40 の中身は作ったときのままなので、作成者の最新の kind:41 で上書きしたもの）。
	// カードの中に押せるものは置かず、カード全体を1つのボタンにする（押すとチャンネルを開く）
	import { channels, loadChannel, loadChannels, updateTarget } from '../nostr/channels.svelte';
	import type { NostrEvent } from '../nostr/types';
	import { isImageDataUrl } from '../nostr/tags';
	import { openView } from '../stores/nav.svelte';
	import { settings } from '../stores/settings.svelte';
	import { imageSrc, isBroken, markBroken, watchStall } from './brokenImages.svelte';
	import Icon from './Icon.svelte';
	import { t } from '../i18n';

	let {
		event,
		relays = [],
		post = false
	}: {
		event: NostrEvent;
		relays?: string[];
		/** 引用ではなく投稿そのものとして出すとき（タイムラインの kind:40）。印を「チャンネルを作成」にする */
		post?: boolean;
	} = $props();

	const id = $derived(event.kind === 40 ? event.id : updateTarget(event));
	const info = $derived(id ? channels.get(id) : undefined);
	/** 探し終わったか（終わっても info が無ければ「見つかりませんでした」） */
	let done = $state(false);

	$effect(() => {
		const target = id;
		done = false;
		if (!target) {
			done = true;
			return;
		}
		// kind:40 は手元にあるので、それを種にして kind:41 だけ聞く
		const p =
			event.kind === 40
				? loadChannels([target], { relays, seed: [event] })
				: loadChannel(target, relays);
		void p.finally(() => {
			if (id === target) done = true;
		});
	});

	// アイコンと同じく、通信量を抑えるモードでは data: のもの以外は出さない。読み込めなかったものは「#」にする
	const picture = $derived.by(() => {
		const url = info?.picture;
		if (!url || isBroken(url)) return undefined;
		return settings.dataSaver && !isImageDataUrl(url) ? undefined : url;
	});

	const label = $derived(
		info
			? t.channel.embedOpenLabel(info.name)
			: done
				? t.channel.embedMissingLabel
				: t.channel.embedLoadingLabel
	);

	function open(e: MouseEvent) {
		// 外側の投稿（引用した投稿）のスレッドは開かない
		e.stopPropagation();
		if (!id) return;
		openView({ type: 'channel', id, relays: info?.relays.length ? info.relays : relays });
	}
</script>

<button type="button" class="embed channel" aria-label={label} disabled={!id} onclick={open}>
	<span class="pic" class:none={!picture} aria-hidden="true">
		{#if picture}
			<img
				src={imageSrc(picture)}
				alt=""
				loading="lazy"
				decoding="async"
				referrerpolicy="no-referrer"
				onerror={() => markBroken(picture)}
				{@attach !isImageDataUrl(picture) ? watchStall(picture) : undefined}
			/>
		{:else}
			<Icon name="hash" size="55%" />
		{/if}
	</span>
	<span class="main">
		<span class="kind"
			><Icon name="chat" size="1.1em" />
			{event.kind === 41 ? t.channel.embedKindUpdate : post ? t.channel.embedKindCreate : t.channel.embedKind}</span
		>
		{#if info}
			<span class="ch-name">{info.name}</span>
			{#if info.about}<span class="about">{info.about}</span>{/if}
		{:else}
			<span class="muted">{done ? t.channel.embedMissing : t.channel.embedLoading}</span>
		{/if}
	</span>
</button>

<style>
	.embed {
		all: unset;
		box-sizing: border-box;
		display: flex;
		align-items: flex-start;
		gap: 0.65rem;
		width: 100%;
		margin: 0.4rem 0;
		padding: 0.5rem 0.65rem;
		border: 1px solid var(--border);
		border-radius: var(--media-radius);
		background: var(--surface-2);
		color: var(--text);
		cursor: pointer;
		white-space: normal;
		font-size: 0.92em;
		line-height: 1.55;
		text-align: left;
	}
	.embed:hover {
		border-color: var(--border-strong);
	}
	.embed:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.embed:disabled {
		cursor: default;
	}
	/* 画像は字の大きさに合わせる（文字を大きくしたら一緒に大きくなる） */
	.pic {
		flex: none;
		display: grid;
		place-items: center;
		width: 3em;
		height: 3em;
		border-radius: var(--media-radius);
		overflow: hidden;
		background: var(--surface);
	}
	.pic img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.pic.none {
		background: var(--accent-soft);
		color: var(--accent);
		border: 1px solid var(--border);
	}
	.main {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.kind {
		display: block;
		font-size: 0.78em;
		color: var(--muted);
	}
	.ch-name {
		font-weight: 700;
		font-size: 1.05em;
		line-height: 1.35;
		overflow-wrap: anywhere;
	}
	/* 説明は2行まで */
	.about {
		margin-top: 0.1rem;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		overflow-wrap: anywhere;
		white-space: pre-line;
	}
	.muted {
		color: var(--muted);
	}
</style>
