<script lang="ts">
	// 投稿に貼られたカレンダーの予定（NIP-52 kind:31922・31923）の引用カード。
	// 左に日めくりの札（月・日・曜日）、右に題名・時刻・場所・出したユーザー（12-19 B案）。画像は出さない。
	// 予定を見る画面はアプリに無いので、カード全体が njump へのリンク（新しいタブ）
	import * as nip19 from 'nostr-tools/nip19';
	import type { NostrEvent } from '../nostr/types';
	import type { CalendarInfo } from '../nostr/calendar';
	import { CALENDAR_DATE_KIND, formatWhen, formatWhenShort, todayOf } from '../nostr/calendar';
	import { displayName } from '../nostr/cache.svelte';
	import { dTag } from '../nostr/tags';
	import { clock } from '../stores/ui.svelte';
	import { settings } from '../stores/settings.svelte';
	import Avatar from './Avatar.svelte';
	import Icon from './Icon.svelte';
	import { t } from '../i18n';

	let { event, info, relays = [] }: { event: NostrEvent; info: CalendarInfo; relays?: string[] } = $props();

	const today = $derived(todayOf(clock.now));
	const kindName = $derived(
		(event.kind === CALENDAR_DATE_KIND ? t.embed.kindCalendarAllDay : t.embed.kindCalendar) +
			(settings.expertMode ? t.embed.calExpert(event.kind) : '')
	);
	const statusText = $derived(
		info.status === 'past' ? t.embed.calPast : info.status === 'ongoing' ? t.embed.calOngoing : ''
	);
	const local = $derived(info.local ? t.embed.calLocal(info.local.zone, info.local.text) : '');
	const label = $derived(
		t.embed.calOpenLabel(
			info.title,
			statusText,
			formatWhen(info, today) + (local ? `、${local}` : ''),
			info.location ?? '',
			displayName(event.pubkey)
		)
	);
	const href = $derived(
		`https://njump.me/${nip19.naddrEncode({ kind: event.kind, pubkey: event.pubkey, identifier: dTag(event), relays: relays.slice(0, 2) })}`
	);
</script>

<a
	class="embed"
	{href}
	target="_blank"
	rel="noopener noreferrer"
	aria-label={label}
	onclick={(e) => e.stopPropagation()}
>
	<span class="tile" aria-hidden="true">
		<span class="m">{t.embed.calTileMonth(info.start.month)}</span>
		<span class="d">{info.start.day}</span>
		<span class="w">{t.embed.calWeekdays[info.start.weekday]}</span>
		{#if info.lastDay}<span class="to">{t.embed.calTileTo(info.lastDay.month, info.lastDay.day)}</span>{/if}
	</span>
	<span class="main">
		<span class="kind"
			><Icon name="calendar" size="1.1em" /> {kindName}{#if statusText}<span class="status">{statusText}</span>{/if}</span
		>
		<span class="title">{info.title}</span>
		<span class="row"><Icon name="clock" size="1em" /><span>{formatWhenShort(info, today)}</span></span>
		{#if local}<span class="row sub">{local}</span>{/if}
		{#if info.location}<span class="row"><Icon name="place" size="1em" /><span class="loc">{info.location}</span></span>{/if}
		<span class="by"
			><Avatar pubkey={event.pubkey} size={18} /> {displayName(event.pubkey)}・{t.embed.liveOpenNjump}
			<Icon name="external" size="1em" /></span
		>
	</span>
</a>

<style>
	.embed {
		display: flex;
		gap: 0.65rem;
		align-items: flex-start;
		margin: 0.4rem 0;
		padding: 0.5rem 0.65rem;
		border: 1px solid var(--border);
		border-radius: var(--media-radius);
		background: var(--surface-2);
		color: var(--text);
		text-decoration: none;
		white-space: normal;
		font-size: 0.92em;
	}
	.embed:hover {
		border-color: var(--border-strong);
	}
	.embed:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	/* 日めくりの札。文字が大きくなっても字に合わせて伸びる（em で決める） */
	.tile {
		flex: none;
		width: 3.6em;
		display: flex;
		flex-direction: column;
		border: 1px solid var(--border-strong);
		border-radius: var(--media-radius);
		overflow: hidden;
		text-align: center;
		background: var(--surface);
		line-height: 1.15;
	}
	.m {
		background: var(--accent-soft);
		border-bottom: 1px solid var(--border-strong);
		font-size: 0.72em;
		font-weight: 700;
		padding: 0.15em 0;
	}
	.d {
		font-size: 1.45em;
		font-weight: 700;
		padding-top: 0.1em;
	}
	.w {
		font-size: 0.72em;
		padding-bottom: 0.25em;
	}
	.to {
		border-top: 1px dashed var(--border-strong);
		color: var(--muted);
		font-size: 0.68em;
		padding: 0.15em 0;
	}
	.main {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.kind {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.3em;
		font-size: 0.78em;
		color: var(--muted);
	}
	/* 終了・開催中は字で出す（色だけに頼らない。薄くもしない） */
	.status {
		padding: 0 0.5em;
		border: 1px solid var(--border-strong);
		border-radius: 999px;
		font-weight: 700;
		color: var(--text);
	}
	.title {
		font-weight: 700;
		font-size: 1.05em;
		line-height: 1.35;
		overflow-wrap: anywhere;
	}
	.row {
		display: flex;
		align-items: flex-start;
		gap: 0.35em;
		overflow-wrap: anywhere;
	}
	.row :global(svg) {
		flex: none;
		/* 2行になっても1行目の横に置く */
		margin-top: 0.2em;
		color: var(--muted);
	}
	.sub {
		color: var(--muted);
		font-size: 0.85em;
	}
	/* 住所が長い予定が多いので2行まで */
	.loc {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.by {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.3em;
		margin-top: 0.1rem;
		color: var(--muted);
		font-size: 0.85em;
	}
</style>
