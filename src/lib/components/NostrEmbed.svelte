<script lang="ts">
	// 記事の中の nostr:note / nevent / naddr を引用カードにする
	import { decodePointer } from '../nostr/nip19';
	import EmbeddedNote from './EmbeddedNote.svelte';
	import NaddrEmbed from './NaddrEmbed.svelte';

	let { ref }: { ref: string } = $props();
	const pointer = $derived(decodePointer(ref));
</script>

{#if pointer?.type === 'event'}
	<EmbeddedNote id={pointer.id} relays={pointer.relays} author={pointer.author} />
{:else if pointer?.type === 'address'}
	<NaddrEmbed {pointer} />
{/if}
