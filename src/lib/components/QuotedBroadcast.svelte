<script lang="ts">
	// JSON のシート（EventInfoDialog）の下の「引用しているイベント」：このイベントが引用しているもの（q タグ・本文の
	// nostr:note・nevent・naddr。記事・プロフィール（kind:0）・絵文字セットなども）を並べ、1つずつ自分の書き込みリレーへ
	// ブロードキャストする。行の名前を押すと、その引用先の JSON のシートに切り替わる（リレーごとの結果もそこで見られる）
	import {
		applyOk,
		blockedByProtection,
		finishResults,
		okCount,
		startResults,
		type BroadcastResult
	} from '../nostr/broadcast';
	import {
		addressCache,
		addressKey,
		displayName,
		eventCache,
		missingAddresses,
		missingEvents,
		requestAddress,
		requestEvent
	} from '../nostr/cache.svelte';
	import { resendEvent, writeRelays } from '../nostr/client';
	import { quoteLine } from '../nostr/quoteLine';
	import { quotedRefs, type QuotedRef } from '../nostr/quotedRefs';
	import { session } from '../nostr/session.svelte';
	import { parsePack, parseSong, sfxTypeOfEvent } from '../nostr/sfx';
	import { eventTitle } from '../nostr/tags';
	import type { NostrEvent } from '../nostr/types';
	import { showEventInfo } from '../stores/eventInfo.svelte';
	import { errorText, toast } from '../stores/ui.svelte';
	import Icon from './Icon.svelte';
	import { t } from '../i18n';

	let { event }: { event: NostrEvent } = $props();

	const refs = $derived(quotedRefs(event));

	// 手元に無いものは読み込む（引用カードと同じ読み込み。見つからなければ作者の書き込みリレーまで探す）
	$effect(() => {
		for (const r of refs) {
			if (r.type === 'event') requestEvent(r.id, r.relays, r.author);
			else requestAddress(r.kind, r.pubkey, r.identifier, r.relays);
		}
	});

	function found(r: QuotedRef): NostrEvent | undefined {
		return r.type === 'event' ? eventCache.get(r.id) : addressCache.get(addressKey(r.kind, r.pubkey, r.identifier));
	}
	function missing(r: QuotedRef): boolean {
		return r.type === 'event'
			? missingEvents.has(r.id)
			: missingAddresses.has(addressKey(r.kind, r.pubkey, r.identifier));
	}
	/** 行の名前。記事・曲・絵文字セットなどは「種類「題名」」、ほかは投稿欄の引用の行と同じ説明 */
	function label(e: NostrEvent): string {
		const sfx = sfxTypeOfEvent(e);
		if (sfx) {
			const parsed = sfx === 'song' ? parseSong(e) : parsePack(e);
			const kind = sfx === 'song' ? t.embed.kindSfxSong : t.embed.kindSfxPack;
			return parsed.ok ? t.note.quotedNamed(kind, parsed.value.title) : kind;
		}
		const named: Record<number, string> = {
			30023: t.note.quotedArticle,
			30030: t.embed.kindEmojiSet,
			30311: t.embed.kindLive
		};
		if (named[e.kind]) return t.note.quotedNamed(named[e.kind], eventTitle(e));
		return quoteLine(e) || t.embed.kindOther(e.kind);
	}

	// 行ごとの結果（引用先のイベント ID ごと）
	let results = $state<Record<string, BroadcastResult[]>>({});
	let sending = $state<Record<string, boolean>>({});
	let done = $state<Record<string, boolean>>({});

	async function send(target: NostrEvent) {
		const id = target.id;
		if (sending[id]) return;
		const relays = writeRelays();
		results[id] = startResults(relays);
		done[id] = false;
		if (results[id].length === 0) {
			toast(t.note.broadcastNoRelays, true);
			return;
		}
		sending[id] = true;
		try {
			await resendEvent(target, relays, (packet) => {
				results[id] = applyOk(results[id], packet);
			});
		} catch (e) {
			toast(errorText(e), true);
		}
		results[id] = finishResults(results[id]);
		sending[id] = false;
		done[id] = true;
	}
</script>

{#if refs.length > 0}
	<section class="quoted">
		<h3>{t.note.quotedEventsHead(refs.length)}</h3>
		<ul>
			{#each refs as r (r.key)}
				{@const e = found(r)}
				<li>
					{#if e}
						{@const name = label(e)}
						{@const blocked = blockedByProtection(e, session.pubkey)}
						<button type="button" class="open" title={t.note.quotedOpenJson} onclick={() => showEventInfo(e)}>
							<span class="name">{name}</span>
							<small>{displayName(e.pubkey)}・kind:{e.kind}</small>
						</button>
						{#if done[e.id]}
							{@const rs = results[e.id] ?? []}
							<span class="st" class:ok={okCount(rs) > 0} role="status"
								><Icon name={okCount(rs) > 0 ? 'check' : 'close'} size="1em" />{t.note.quotedBroadcastDone(
									rs.length,
									okCount(rs)
								)}</span
							>
						{:else if sending[e.id]}
							<span class="st" role="status"><Icon name="refresh" size="1em" />{t.note.broadcastSending}</span>
						{:else if blocked}
							<span class="st"><Icon name="lock" size="1em" />{t.note.broadcastProtected}</span>
						{:else}
							<button
								type="button"
								class="bc"
								aria-label={t.note.quotedBroadcastLabel(name)}
								title={t.note.broadcast}
								onclick={() => send(e)}><Icon name="broadcast" size="1.2em" /></button
							>
						{/if}
					{:else}
						<span class="open">
							<span class="name">{r.type === 'address' ? t.embed.kindOther(r.kind) : t.note.quotedEventUnknown}</span>
							<small>{displayName(r.type === 'address' ? r.pubkey : (r.author ?? ''))}</small>
						</span>
						<span class="st">{missing(r) ? t.common.notFound : t.common.loading}</span>
					{/if}
				</li>
			{/each}
		</ul>
	</section>
{/if}

<style>
	.quoted {
		margin-top: 1rem;
	}
	h3 {
		margin: 0 0 0.4rem;
		font-size: 0.9rem;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
	}
	li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.3rem 0.6rem;
		padding: 0.4rem 0;
		border-top: 1px solid var(--border);
	}
	.open {
		all: unset;
		flex: 1;
		min-width: 10rem;
		display: grid;
		gap: 0.05rem;
		padding: 0.15rem 0.3rem;
		border-radius: 6px;
		font-size: 0.85rem;
	}
	button.open {
		cursor: pointer;
	}
	button.open:hover {
		background: var(--surface-2);
	}
	button.open:focus-visible,
	.bc:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.name {
		overflow-wrap: anywhere;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	small {
		color: var(--muted);
		font-size: 0.75rem;
		overflow-wrap: anywhere;
	}
	/* 上の「ブロードキャスト」と同じ字が並ばないよう、アイコンだけの丸いボタン（読み上げ名・ツールチップは付ける） */
	.bc {
		display: inline-grid;
		place-items: center;
		flex: none;
		width: 44px;
		height: 44px;
		padding: 0;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
	}
	.bc:hover {
		background: var(--surface-2);
	}
	.st {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		font-size: 0.78rem;
		color: var(--muted);
	}
	.st.ok {
		color: var(--accent);
		font-weight: 600;
	}
</style>
