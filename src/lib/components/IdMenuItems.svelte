<script lang="ts">
	// 「その他」（⋯）の ID・JSON の項目のまとまり：ID をコピー・okra のリンクをコピー。
	// わかる人用モード（設定 › 表示）のときは「ID（nevent）をコピー」のように形まで書き、
	// 16進数の ID のコピー・JSON（受け取ったリレー）・ブロードキャストも出す
	import { blockedByProtection } from '../nostr/broadcast';
	import { session } from '../nostr/session.svelte';
	import type { NostrEvent } from '../nostr/types';
	import { copyHexId, copyId, copyIdLabel } from '../stores/copyId';
	import { showEventInfo } from '../stores/eventInfo.svelte';
	import { copyOkraLink } from '../stores/okraLink';
	import { settings } from '../stores/settings.svelte';
	import MenuItem from './MenuItem.svelte';
	import { t } from '../i18n';

	let {
		event,
		id,
		title = '',
		okraLink = true
	}: {
		event: NostrEvent;
		/** NIP-19 の ID（nevent1… か naddr1…、nostr: は付けない） */
		id: string;
		/** JSON のシートの見出し（無ければ kind から決める） */
		title?: string;
		/** 「okra のリンクをコピー」も出す */
		okraLink?: boolean;
	} = $props();
</script>

<MenuItem icon="copy" onclick={() => copyId(id, `nostr:${id}`)}>{copyIdLabel(id)}</MenuItem>
{#if settings.expertMode}
	<MenuItem icon="copy" onclick={() => copyHexId(event.id)}>{t.common.copyHexId}</MenuItem>
{/if}
{#if okraLink}
	<MenuItem icon="link" onclick={() => copyOkraLink(id)}>{t.common.copyOkraLink}</MenuItem>
{/if}
{#if settings.expertMode}
	<MenuItem icon="code" onclick={() => showEventInfo(event, title)}>{t.common.eventInfo}</MenuItem>
	<MenuItem
		icon="broadcast"
		disabled={blockedByProtection(event, session.pubkey)}
		onclick={() => showEventInfo(event, title, true)}>{t.common.broadcast}</MenuItem
	>
{/if}
