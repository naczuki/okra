<script lang="ts">
	// NIP-38 のステータス（general は吹き出し、music は音符のアイコン）。名前の下に小さく出す
	import { isActiveStatus, type StatusLink, type UserStatus } from '../nostr/status';
	import { requestStatus, statuses } from '../nostr/statuses.svelte';
	import { openView, viewOfAddress } from '../stores/nav.svelte';
	import { showStatuses } from '../stores/settings.svelte';
	import { clock } from '../stores/ui.svelte';
	import EmojiText from './EmojiText.svelte';
	import Icon from './Icon.svelte';
	import { t } from '../i18n';

	let {
		pubkey,
		always = false,
		wrap = false
	}: {
		pubkey: string;
		/** 設定に関係なく出す（プロフィール画面） */
		always?: boolean;
		/** 1行で切らずに折り返す */
		wrap?: boolean;
	} = $props();

	const enabled = $derived(always || showStatuses());
	$effect(() => {
		if (enabled) requestStatus(pubkey);
	});
	const entry = $derived(enabled ? statuses.get(pubkey) : undefined);
	const shown = $derived(
		[entry?.general, entry?.music].filter((s): s is UserStatus => isActiveStatus(s, clock.now))
	);

	const ICON = { general: 'status', music: 'music' } as const;

	/** アプリの中で開けるリンク（URL は新しいタブで開くので別扱い） */
	function inAppTarget(link: StatusLink | undefined): (() => void) | undefined {
		if (!link) return undefined;
		switch (link.type) {
			case 'profile':
				return () => openView({ type: 'profile', pubkey: link.pubkey });
			case 'event':
				return () => openView({ type: 'thread', id: link.id, relays: link.relays });
			case 'address': {
				const view = viewOfAddress(link.address, link.relays);
				return view ? () => openView(view) : undefined;
			}
			default:
				return undefined;
		}
	}

	function expiresText(s: UserStatus): string {
		if (s.expiration === undefined) return '';
		return t.note.statusUntil(new Date(s.expiration * 1000).toLocaleString('ja-JP'));
	}
</script>

{#each shown as s (s.type)}
	{@const open = inAppTarget(s.link)}
	{@const label = s.type === 'music' ? t.note.statusMusic : t.note.status}
	<div class="status" class:wrap title={[label, expiresText(s)].filter(Boolean).join('・')}>
		<span class="icon" aria-hidden="true"><Icon name={ICON[s.type]} size="1.05em" /></span>
		<span class="visually-hidden">{label}：</span>
		{#if s.link?.type === 'url'}
			<a
				href={s.link.url}
				target="_blank"
				rel="noopener noreferrer"
				onclick={(e) => e.stopPropagation()}><EmojiText text={s.content} emojis={s.emojis} /></a
			>
		{:else if open}
			<button
				type="button"
				onclick={(e) => {
					e.stopPropagation();
					open();
				}}><EmojiText text={s.content} emojis={s.emojis} /></button
			>
		{:else}
			<span class="text"><EmojiText text={s.content} emojis={s.emojis} sets={s.emojiSets} tappable /></span>
		{/if}
	</div>
{/each}

<style>
	.status {
		display: flex;
		align-items: center;
		gap: 0.3em;
		min-width: 0;
		font-size: 0.8rem;
		line-height: 1.45;
		color: var(--muted);
		margin: 0.05rem 0 0.1rem;
	}
	.icon {
		flex: none;
		display: inline-flex;
		align-self: center;
	}
	.text,
	a,
	button {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.wrap .text,
	.wrap a,
	.wrap button {
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	a {
		color: var(--link);
		text-decoration: none;
	}
	a:hover {
		text-decoration: underline;
	}
	button {
		all: unset;
		cursor: pointer;
		color: var(--link);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.wrap button {
		white-space: pre-wrap;
	}
	button:hover {
		text-decoration: underline;
	}
	button:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	/* カスタム絵文字で行間が開かないよう、高さを行の高さ（line-height: 1.45）と同じにして上にそろえる */
	.status :global(.custom-emoji) {
		height: 1.45em;
		vertical-align: top;
	}
</style>
