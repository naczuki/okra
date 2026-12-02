<script lang="ts">
	import ChannelTimeline from '../components/ChannelTimeline.svelte';
	import type { PinnedChannel } from '../nostr/session.svelte';
	import { t } from '../i18n';

	// ピン留めしたチャンネル（1チャンネル1タブ）
	let { pin, active }: { pin: PinnedChannel; active: boolean } = $props();
</script>

<ChannelTimeline id={pin.id} relays={pin.relays} {active} notFoundHint={t.nav.pinnedChannelHint} />
