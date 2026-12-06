<script lang="ts">
	// リアクション（kind:7）の対象を引用カードで出す。記事などアドレス指定のものは a タグ、ほかは最後の e タグ（NIP-25）
	import { parseAddress } from '../nostr/article';
	import type { NostrEvent } from '../nostr/types';
	import EmbeddedNote from './EmbeddedNote.svelte';
	import NaddrEmbed from './NaddrEmbed.svelte';

	let {
		event,
		depth = 1,
		chain = 0
	}: {
		event: NostrEvent;
		depth?: number;
		/** リポスト・リアクションが何個続いたか。1 以上なら、対象は続きの行として出す（EmbeddedNote の flat） */
		chain?: number;
	} = $props();

	const wsHint = (r: string | undefined) => (r?.startsWith('wss://') ? [r] : []);
	const address = $derived.by(() => {
		const a = event.tags.filter((t) => t[0] === 'a' && t[1]).at(-1);
		const parsed = a ? parseAddress(a[1]) : undefined;
		return parsed ? { type: 'address' as const, ...parsed, relays: wsHint(a?.[2]) } : undefined;
	});
	const eTag = $derived(event.tags.filter((t) => t[0] === 'e' && t[1]).at(-1));
	const author = $derived(eTag?.[4] || event.tags.filter((t) => t[0] === 'p' && t[1]).at(-1)?.[1]);
</script>

{#if address}
	<NaddrEmbed pointer={address} />
{:else if eTag}
	<EmbeddedNote id={eTag[1]} relays={wsHint(eTag[2])} {author} {depth} {chain} flat={chain > 0} />
{/if}
