<script lang="ts">
	// zap（受領書 kind:9735・ザップリクエスト kind:9734）を「⚡金額 送った人 → 受け取った人」の1行と、
	// コメント、zap された投稿で出す。投稿の中で引用されたとき（EmbeddedNote）と、それ自体を開いたとき（Note）に使う。
	// 受領書の作者はウォレットのサーバーなので、作者としては出さない
	import type { NostrEvent } from '../nostr/types';
	import { parseZapRequest } from '../nostr/zap';
	import { receiptInfo, requestZapVerification, zapVerdict } from '../nostr/zaps.svelte';
	import { mutedPubkeys } from '../nostr/mutes.svelte';
	import { clock, absoluteTime, fullTime } from '../stores/ui.svelte';
	import Avatar from './Avatar.svelte';
	import EventMenu from './EventMenu.svelte';
	import Icon from './Icon.svelte';
	import ReactionTarget from './ReactionTarget.svelte';
	import UserName from './UserName.svelte';
	import { t } from '../i18n';

	let { event, depth = 1 }: { event: NostrEvent; depth?: number } = $props();

	const isRequest = $derived(event.kind === 9734);
	const info = $derived(isRequest ? parseZapRequest(event) : receiptInfo(event));
	const sats = $derived(info.msats !== undefined ? Math.floor(info.msats / 1000) : undefined);
	// 受領書は、受け取ったユーザーのウォレットが出したものか確かめる（NIP-57 Appendix F）。
	// 通知とちがって隠さず、確かめて合わなかったものに札を付ける（引用先が消えると何を引用したのか分からなくなるので）
	$effect(() => {
		if (!isRequest) requestZapVerification(event);
	});
	const bad = $derived(!isRequest && zapVerdict(event) === 'bad');
	const muted = $derived(mutedPubkeys.has(info.sender));
	// 受け取った人と送った人。受領書の P タグの人だけはその受領書で見た人とは限らないので seenIn は付けない
	const seen = $derived(isRequest ? event.id : undefined);
</script>

{#if muted}
	<span class="muted">{t.zap.cardMuted}</span>
{:else}
	<div class="zap">
		<div class="line">
			<span class="sats"
				><Icon name="zap" size="1.1em" />{#if sats !== undefined}{sats.toLocaleString()}{/if}</span
			>
			<span class="who">
				<Avatar pubkey={info.sender} seenIn={seen} size={20} link />
				<UserName pubkey={info.sender} seenIn={seen} />
			</span>
			{#if info.recipient}
				<span class="arrow" aria-hidden="true">→</span>
				<span class="who">
					<Avatar pubkey={info.recipient} size={20} link />
					<UserName pubkey={info.recipient} />
				</span>
			{/if}
			<!-- 「が ○○ に ○ sats zap」は画面には出さない（⚡と矢印で分かる）。読み上げ用に残す -->
			<span class="visually-hidden"
				>{isRequest ? t.zap.cardRequestRead : t.zap.cardZapRead(sats?.toLocaleString())}</span
			>
			{#if isRequest}
				<span class="pill request">{t.zap.cardRequest}</span>
			{:else if bad}
				<span class="pill warn" title={t.zap.cardMismatchTip}><span aria-hidden="true">⚠ </span>{t.zap.cardMismatch}<span class="visually-hidden">（{t.zap.cardMismatchTip}）</span></span>
			{/if}
			<span class="end">
				<time title={fullTime(event.created_at)}>{absoluteTime(event.created_at, clock.now)}</time>
				<EventMenu {event} size={16} />
			</span>
		</div>
		{#if info.comment}<p class="comment">{info.comment}</p>{/if}
		{#if depth < 2 && (info.eventId || info.address)}
			<ReactionTarget {event} depth={depth + 1} />
		{/if}
	</div>
{/if}

<style>
	.line {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.1rem 0.35rem;
		min-width: 0;
	}
	/* zap の金額。通知・zap の一覧（ReactionSummary）の金額と同じ見た目 */
	.sats {
		display: inline-flex;
		align-items: center;
		flex: none;
		gap: 0.1rem;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		color: var(--warn-text);
	}
	/* 名前が長いときは名前を縮める */
	.who {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		min-width: 0;
		max-width: 100%;
	}
	.arrow {
		color: var(--muted);
	}
	.pill {
		font-size: var(--fs-xs);
		border-radius: 999px;
		padding: 0 0.45rem;
		white-space: nowrap;
	}
	.pill.request {
		border: 1px solid var(--border-strong);
		color: var(--muted);
	}
	.pill.warn {
		background: var(--warn-soft);
		color: var(--warn-text);
	}
	.end {
		display: flex;
		align-items: center;
		gap: 0.25rem;
		margin-left: auto;
		flex: none;
	}
	time {
		color: var(--muted);
		font-size: 0.8em;
		white-space: nowrap;
	}
	.comment {
		margin: 0.2rem 0 0;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.muted {
		color: var(--muted);
	}
</style>
