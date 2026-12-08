<script lang="ts" module>
	/** 出している PeekTimeline の数（peekFeed を止めるのは最後の1つ） */
	let peekUsers = 0;
</script>

<script lang="ts">
	// ご新規さんが覗ける TL（「いまの日本語 Nostr」）。絞り込みの決まりは nostr/peek.ts。
	// ログイン前の「ログインせずにのぞく」と、フォローが0人のホームの両方で使う
	import { untrack, type Snippet } from 'svelte';
	import FeedList from './FeedList.svelte';
	import Note from './Note.svelte';
	import {
		eventCache,
		missingEvents,
		missingProfiles,
		profiles,
		requestEvent,
		requestProfile
	} from '../nostr/cache.svelte';
	import { peekFeed } from '../nostr/feeds.svelte';
	import { reportBlocked, reportChecked, requestReportCheck } from '../nostr/peekReports.svelte';
	import {
		kanaWriters,
		PEEK_RELAYS,
		repostInner,
		repostTarget,
		showInnerInPeek,
		showInPeek
	} from '../nostr/peek';
	import type { NostrEvent } from '../nostr/types';
	import { providePeekBlur } from '../stores/peekBlur';
	import { provideTimelineSource } from '../stores/timelineSource';
	import { t } from '../i18n';

	let {
		active = true,
		blur = true,
		heading = true,
		about = true,
		top
	}: {
		/** 画像・動画をぼかす（ログインしていない人に見せるとき。ログイン中の画面ではぼかさない） */
		blur?: boolean;
		/** 見出し（いまの日本語 Nostr）を出す。画面の題名に出しているときは出さない */
		heading?: boolean;
		/** 説明（見出し＋説明文）を出す。グローバルの日本語TL では ⓘ を押したときだけ自分で出すので出さない */
		about?: boolean;
		/** 出している間だけ読み込む */
		active?: boolean;
		/** 説明の下・TL の上に出すもの（フォローが0人のホームのカード） */
		top?: Snippet<[NostrEvent[]]>;
	} = $props();

	// ぼかすかは最初に決めたまま（Media が初期化のときに読むため）
	if (untrack(() => blur)) providePeekBlur();
	provideTimelineSource(() => ({ type: 'global', relays: [...PEEK_RELAYS] }));

	// 同じ peekFeed を、ホーム（フォロー0人）と重ねた画面（/nozoku）の両方で使うことがある。
	// 片方を閉じたときにもう片方の読み込みまで止めないよう、使っている数を数えて最後の1つで止める
	// （12-07 のぞく画面で鍵を作ってホームに戻ると「投稿を探しています…」のまま止まっていた）
	$effect(() => {
		if (!active) return;
		peekUsers++;
		void peekFeed.start();
		return () => {
			if (--peekUsers === 0) peekFeed.stop();
		};
	});

	// 投稿したユーザーのプロフィールと通報を取りに行く（届くまでは出さない。届いたら bot・日本語か・通報の多さを見る）
	$effect(() => {
		for (const e of peekFeed.items) {
			requestProfile(e.pubkey);
			requestReportCheck(e.pubkey);
			// 中身の無いリポストは、元の投稿を取ってきて proxy などを見る（届くまでは出さない）
			const target = repostTarget(e);
			if (target) requestEvent(target.id, [...target.relays, ...PEEK_RELAYS], target.author);
			// リポストの元の投稿の作者も、外側と同じくプロフィールと通報を見る
			const inner = innerEvent(e);
			if (inner) {
				requestProfile(inner.pubkey);
				requestReportCheck(inner.pubkey);
			}
		}
	});

	/** リポストの元の投稿（content に入っているか、取ってきたもの）。リポストでないかまだ無ければ undefined */
	function innerEvent(e: NostrEvent): NostrEvent | undefined {
		const target = repostTarget(e);
		return target ? eventCache.get(target.id) : repostInner(e);
	}

	// プロフィールか通報をまだ待っているユーザー
	const undecided = (pk: string) => !reportChecked.has(pk) || (!profiles.has(pk) && !missingProfiles.has(pk));

	/**
	 * リポストの元の投稿で決まる分。true は出してよい、false は出さない、undefined はまだ決まらない。
	 * 元の投稿にも外側と同じ条件を当てる（showInnerInPeek と通報の多さ）。
	 * 見つからなかった元の投稿のリポストも出さない（中身の分からないリポストを見せても仕方がないので）
	 */
	function innerOk(e: NostrEvent): boolean | undefined {
		const target = repostTarget(e);
		const inner = innerEvent(e);
		if (!inner) {
			if (!target) return true; // リポストでない（中身の読めない kind:6 も、元からの扱いのまま）
			return missingEvents.has(target.id) ? false : undefined;
		}
		if (undecided(inner.pubkey)) return undefined;
		if (reportBlocked.has(inner.pubkey)) return false;
		return showInnerInPeek(inner, profiles.get(inner.pubkey), writers);
	}

	const writers = $derived(kanaWriters(peekFeed.items));
	const items = $derived(peekFeed.items.filter(
			(e) =>
				reportChecked.has(e.pubkey) &&
				!reportBlocked.has(e.pubkey) &&
				innerOk(e) === true &&
				showInPeek(e, profiles.get(e.pubkey), writers)
		)
	);

	// 読み込んだのに、まだ出すか決まっていない投稿（リポストは元の投稿を待っているものも）があるあいだは「読み込み中」にする。
	// 終わったことにすると、TL は「出ている一番古い投稿が変わらなかった＝進めなかった」と見て、
	// 下まで来ても続きを読まずに「もっと見る」で止まる（12-07 のぞく TL で毎回そうなっていた）
	const deciding = $derived(peekFeed.items.some((e) => undecided(e.pubkey) || innerOk(e) === undefined));
</script>

{#if about}
	<div class="about">
		{#if heading}<h2>{t.peek.title}</h2>{/if}
		<p>{t.peek.explain}</p>
	</div>
{/if}

{@render top?.(items)}

<FeedList
	feed={peekFeed}
	{items}
	loading={peekFeed.loading || deciding}
	exhausted={peekFeed.exhausted}
	empty={t.peek.empty}
	onmore={() => peekFeed.loadMore()}
>
	{#snippet item(event: NostrEvent)}
		<Note {event} />
	{/snippet}
</FeedList>

<style>
	.about {
		padding: 0.6rem 1rem 0.7rem;
		border-bottom: 1px solid var(--border);
	}
	h2 {
		margin: 0;
		font-size: var(--fs-m);
	}
	p {
		margin: 0.15rem 0 0;
		color: var(--muted);
		font-size: var(--fs-s);
		line-height: 1.6;
	}
</style>
