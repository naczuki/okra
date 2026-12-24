<script lang="ts">
	// 投稿に貼られたプロフィール（kind:0）の引用カード。JSON の代わりに、アイコン・名前・自己紹介（2行まで）。
	// 名前などは今のプロフィール（手元に無ければ貼られた版）。カード全体が1つのボタンで、押すとプロフィールを開く。
	// event の代わりに pubkey を渡すと、その人の今のプロフィールで出す（検索でユーザーだけを指定したときの結果の上）
	import { displayName, profiles, requestProfile } from '../nostr/cache.svelte';
	import { seenRelays } from '../nostr/client';
	import type { NostrEvent } from '../nostr/types';
	import { openView } from '../stores/nav.svelte';
	import Avatar from './Avatar.svelte';
	import Icon from './Icon.svelte';
	import { t } from '../i18n';

	let {
		event,
		pubkey: given = '',
		relays = []
	}: {
		event?: NostrEvent;
		pubkey?: string;
		/** pubkey で出すときの、その人のイベントがありそうなリレー（プロフィールを開くときに渡す） */
		relays?: string[];
	} = $props();

	const pubkey = $derived(event?.pubkey ?? given);
	$effect(() => requestProfile(pubkey));

	const pasted = $derived.by((): { display?: string; name?: string; about?: string } => {
		if (!event) return {};
		try {
			const json = JSON.parse(event.content) as Record<string, unknown>;
			const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
			return { display: str(json.display_name), name: str(json.name), about: str(json.about) };
		} catch {
			return {};
		}
	});
	const profile = $derived(profiles.get(pubkey));
	const name = $derived(profile ? displayName(pubkey) : (pasted.display ?? pasted.name ?? displayName(pubkey)));
	const handle = $derived.by(() => {
		const n = profile ? profile.name?.trim() : pasted.name;
		return n && n !== name ? n : undefined;
	});
	const about = $derived(profile ? profile.about?.trim() : pasted.about);

	function open(e: MouseEvent) {
		// 外側の投稿（引用した投稿）のスレッドは開かない
		e.stopPropagation();
		openView({ type: 'profile', pubkey, relays: event ? seenRelays(event.id) : relays });
	}
</script>

<button type="button" class="embed" aria-label={t.embed.profileOpenLabel(name)} onclick={open}>
	<span class="pic" aria-hidden="true"><Avatar {pubkey} size={44} /></span>
	<span class="main">
		<span class="kind"><Icon name="user" size="1.1em" /> {t.embed.kindProfile}</span>
		<span class="name">{name}{#if handle}<span class="handle">@{handle}</span>{/if}</span>
		{#if about}<span class="about">{about}</span>{/if}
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
	/* アイコンは字の大きさに合わせる（文字を大きくしたら一緒に大きくなる） */
	.pic {
		flex: none;
		width: 3em;
		height: 3em;
	}
	.pic :global(.avatar) {
		width: 100% !important;
		height: 100% !important;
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
	.name {
		font-weight: 700;
		font-size: 1.05em;
		line-height: 1.35;
		overflow-wrap: anywhere;
	}
	.handle {
		margin-left: 0.35em;
		font-weight: 400;
		font-size: 0.88em;
		color: var(--muted);
	}
	/* 自己紹介は2行まで */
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
</style>
