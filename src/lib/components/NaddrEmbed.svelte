<script lang="ts">
	// naddr（アドレス指定のイベント）の引用。記事（kind:30023）とアプリのリリース（kind:30063）・nokakoi の曲などはカードにする。
	// プロフィール（kind:0）を d を空にした naddr で指したもの（NIP-19。lumilumi の引用など）は、nevent の引用と同じプロフィールのカード
	import { addressCache, addressKey, missingAddresses, refreshAddress, requestAddress } from '../nostr/cache.svelte';
	import { inThreadView } from '../stores/threadView';
	import type { Pointer } from '../nostr/nip19';
	import { RELEASE_KIND } from '../nostr/release';
	import * as nip19 from 'nostr-tools/nip19';
	import ArticleCard from './ArticleCard.svelte';
	import ReleaseCard from './ReleaseCard.svelte';
	import KindSummaryCard from './KindSummaryCard.svelte';
	import LiveCard from './LiveCard.svelte';
	import EmojiSetCard from './EmojiSetCard.svelte';
	import ProfileCard from './ProfileCard.svelte';
	import SfxCard from './SfxCard.svelte';
	import CalendarCard from './CalendarCard.svelte';
	import { parseCalendar } from '../nostr/calendar';
	import { clock } from '../stores/ui.svelte';
	import { sfxTypeOfEvent } from '../nostr/sfx';
	import { summarizeKind } from '../nostr/kindSummary';
	import { t } from '../i18n';

	let { pointer }: { pointer: Extract<Pointer, { type: 'address' }> } = $props();

	const key = $derived(addressKey(pointer.kind, pointer.pubkey, pointer.identifier));
	// スレッド画面では、持っていても新しい版が無いか聞き直す（記事・絵文字セットなどは書き直されることがある）
	const fresh = inThreadView();
	const isProfile = $derived(pointer.kind === 0);
	$effect(() => {
		// プロフィールはカードがその人の今のプロフィールを読み込む
		if (isProfile) return;
		if (fresh) void refreshAddress(pointer.kind, pointer.pubkey, pointer.identifier, pointer.relays);
		else requestAddress(pointer.kind, pointer.pubkey, pointer.identifier, pointer.relays);
	});
	const event = $derived(addressCache.get(key));
	const summary = $derived(event ? summarizeKind(event) : undefined);
	const calendar = $derived(event ? parseCalendar(event, clock.now) : undefined);
	const naddr = $derived(
		nip19.naddrEncode({
			kind: pointer.kind,
			pubkey: pointer.pubkey,
			identifier: pointer.identifier,
			relays: pointer.relays.slice(0, 2)
		})
	);
</script>

{#if isProfile}
	<ProfileCard pubkey={pointer.pubkey} relays={pointer.relays} />
{:else if event && event.kind === 30023}
	<ArticleCard {event} compact relays={pointer.relays} />
{:else if event && event.kind === RELEASE_KIND}
	<ReleaseCard {event} relays={pointer.relays} />
{:else if event && event.kind === 30030}
	<!-- 絵文字セット：セット名・作った人・絵文字。全部を開く・セットごと追加 -->
	<EmojiSetCard {event} relays={pointer.relays} />
{:else if event && event.kind === 30311}
	<!-- ライブ配信（NIP-53）：題名・配信している人・状態。押すと njump -->
	<LiveCard {event} relays={pointer.relays} />
{:else if event && calendar}
	<!-- カレンダーの予定（NIP-52 kind:31922・31923）：日めくりの札・題名・日時・場所。押すと njump -->
	<CalendarCard {event} info={calendar} relays={pointer.relays} />
{:else if event && sfxTypeOfEvent(event)}
	<!-- nokakoi の曲・効果音パック（kind:30078 の sfx-song／sfx-pack）：その場で鳴らせるカード -->
	<SfxCard {event} />
{:else if event && summary}
	<!-- リストなど：種類と件数 -->
	<KindSummaryCard {event} {summary} />
{:else if event || missingAddresses.has(key)}
	<a class="fallback" href="https://njump.me/{naddr}" target="_blank" rel="noopener noreferrer">
		{missingAddresses.has(key) ? t.common.notFound : t.note.naddrFallback(pointer.kind)}{t.note.naddrOpen}
	</a>
{:else}
	<p class="loading">{t.common.loading}</p>
{/if}

<style>
	.fallback,
	.loading {
		display: block;
		margin: 0.4rem 0;
		padding: 0.5rem 0.65rem;
		border: 1px solid var(--border);
		border-radius: var(--media-radius);
		background: var(--surface-2);
		color: var(--muted);
		font-size: 0.9em;
	}
</style>
