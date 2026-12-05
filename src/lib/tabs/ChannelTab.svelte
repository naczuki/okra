<script lang="ts">
	import ChannelActions from '../components/ChannelActions.svelte';
	import ChannelTimeline from '../components/ChannelTimeline.svelte';
	import type { PinnedChannel } from '../nostr/session.svelte';
	import { t } from '../i18n';

	// ピン留めしたチャンネル（1チャンネル1タブ）
	let { pin, active }: { pin: PinnedChannel; active: boolean } = $props();
</script>

<!-- ⋯（ID・okra のリンクのコピー、JSON）は説明の右下に -->
<ChannelTimeline id={pin.id} relays={pin.relays} {active} notFoundHint={t.nav.pinnedChannelHint}>
	{#snippet menu()}
		<ChannelActions id={pin.id} relays={pin.relays} menuOnly />
	{/snippet}
</ChannelTimeline>
