<script lang="ts">
	// 投稿に貼られた絵文字セット（NIP-51 kind:30030）の引用カード。セット名・作った人・絵文字（最初の 12 個。残りは「ほか N 個を見る」で開く）。
	// 絵文字を押すと、今の絵文字の情報（自分のリストに1つ追加など）が開く。
	// 「セットごと追加」は、自分の絵文字リスト（kind:10030）にこのセットを登録する（絵文字の情報の画面と同じ動き）。
	// 追加済みなら「リストから外す」で外せる（足した場所で外せるように）。
	// 設定の「自分の絵文字リスト」からもシートの中で使う（showAll で全部並べる）。
	// ログインしていないときと、自分のセットのときは出さない
	import { addEmojiSetRef, hasEmojiSetRef, removeFromEmojiList } from '../nostr/session.svelte';
	import { addressOf, emojiTags, eventTitle } from '../nostr/tags';
	import type { NostrEvent } from '../nostr/types';
	import { auth } from '../stores/auth.svelte';
	import { errorText, toast } from '../stores/ui.svelte';
	import Avatar from './Avatar.svelte';
	import EmojiImage from './EmojiImage.svelte';
	import Icon from './Icon.svelte';
	import UserName from './UserName.svelte';
	import { t } from '../i18n';

	let {
		event,
		relays = [],
		showAll = false
	}: {
		event: NostrEvent;
		relays?: string[];
		/** 最初から絵文字を全部出す（たたむボタンを出さない）。設定の絵文字リストから開いたとき */
		showAll?: boolean;
	} = $props();

	/** たたんでいるときに出す数（2行ほど） */
	const FOLDED = $derived(showAll ? Infinity : 12);

	const title = $derived(eventTitle(event));
	const address = $derived(addressOf(event));
	const emojis = $derived(
		emojiTags(event).map((e) => ({ ...e, address: e.address ?? address }))
	);
	let expanded = $state(false);
	const shown = $derived(expanded ? emojis : emojis.slice(0, FOLDED));
	const rest = $derived(Math.max(0, emojis.length - FOLDED));

	const canAdd = $derived(!!auth.pubkey && auth.pubkey !== event.pubkey);
	const added = $derived(hasEmojiSetRef(address));
	let busy = $state(false);

	async function toggleSet(e: MouseEvent) {
		e.stopPropagation();
		if (busy) return;
		busy = true;
		try {
			if (added) {
				await removeFromEmojiList({ type: 'a', address });
				toast(t.emoji.toastSetRemoved(title));
			} else {
				await addEmojiSetRef(address, relays.find((r) => r.startsWith('wss://')) ?? '');
				toast(t.emoji.toastSetAdded(title));
			}
		} catch (err) {
			toast(errorText(err), true);
		} finally {
			busy = false;
		}
	}
</script>

<div class="embed">
	<span class="kind"><Icon name="smile" size="1.1em" /> {t.embed.kindEmojiSet}</span>
	<span class="title">{title}</span>
	<div class="by">
		<Avatar pubkey={event.pubkey} seenIn={event.id} size={20} link />
		<UserName pubkey={event.pubkey} seenIn={event.id} />
		<span class="muted">{t.embed.emojiSetBy(emojis.length)}</span>
	</div>
	{#if emojis.length > 0}
		<div class="emojis">
			{#each shown as e (e.shortcode)}
				<span class="emo"><EmojiImage shortcode={e.shortcode} url={e.url} address={e.address} tappable /></span>
			{/each}
		</div>
	{/if}
	{#if rest > 0 || canAdd}
		<div class="actions">
			{#if rest > 0}
				<button
					type="button"
					class="ghost"
					aria-expanded={expanded}
					onclick={(e) => {
						e.stopPropagation();
						expanded = !expanded;
					}}
					>{expanded ? t.embed.emojiSetFold : t.embed.emojiSetMore(rest)}
					<Icon name={expanded ? 'chevron-up' : 'chevron-down'} size="1em" /></button
				>
			{/if}
			{#if canAdd}
				<button type="button" class:primary={!added} disabled={busy} onclick={toggleSet}>
					{added ? t.emoji.removeSet : t.emoji.addSet}
				</button>
			{/if}
		</div>
	{/if}
</div>

<style>
	.embed {
		display: block;
		margin: 0.4rem 0;
		padding: 0.5rem 0.65rem;
		border: 1px solid var(--border);
		border-radius: var(--media-radius);
		background: var(--surface-2);
		white-space: normal;
		font-size: 0.92em;
	}
	.kind {
		display: block;
		font-size: 0.78em;
		color: var(--muted);
	}
	.title {
		display: block;
		font-weight: 700;
		font-size: 1.05em;
		line-height: 1.35;
		overflow-wrap: anywhere;
	}
	.by {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		min-width: 0;
		flex-wrap: wrap;
	}
	.muted {
		color: var(--muted);
	}
	/* 絵文字は字の大きさに合わせる（文字を大きくしたら一緒に大きくなる） */
	.emojis {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
		margin-top: 0.4rem;
	}
	.emo {
		display: grid;
		place-items: center;
		width: 2.2em;
		height: 2.2em;
		border-radius: 6px;
		background: var(--surface);
		border: 1px solid var(--border);
	}
	.emo :global(.custom-emoji) {
		height: 1.6em;
		max-width: 1.9em;
		object-fit: contain;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		align-items: center;
		margin-top: 0.45rem;
	}
	.actions button {
		display: inline-flex;
		align-items: center;
		gap: 0.25em;
		font: inherit;
		font-size: 0.85em;
		border-radius: 999px;
		padding: 0.2rem 0.8rem;
		cursor: pointer;
	}
	.actions button:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.ghost {
		background: none;
		border: 1px solid var(--border-strong);
		color: var(--text);
	}
	.primary {
		margin-left: auto;
		background: var(--accent);
		border: 1px solid var(--accent);
		color: var(--surface);
		font-weight: 600;
	}
	.primary:disabled {
		background: none;
		color: var(--muted);
		border-color: var(--border-strong);
		cursor: default;
	}
</style>
