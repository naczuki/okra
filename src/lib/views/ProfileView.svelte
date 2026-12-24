<script lang="ts">
	import { copyOkraLink } from '../stores/okraLink';
	import { viewImageLink } from '../stores/imageViewer.svelte';
	import { isSafeUrl } from '../nostr/tags';
	import AnimatedImage from '../components/AnimatedImage.svelte';
	import Avatar from '../components/Avatar.svelte';
	import EmojiText from '../components/EmojiText.svelte';
	import FeedList from '../components/FeedList.svelte';
	import ItemBoundary from '../components/ItemBoundary.svelte';
	import Note from '../components/Note.svelte';
	import { onDestroy, untrack } from 'svelte';
	import {
		displayName,
		eventCache,
		missingEvents,
		profileEvent,
		profiles,
		refreshProfile,
		requestEvent,
		requestProfile,
		wideRelays
	} from '../nostr/cache.svelte';
	import { isDeleted } from '../nostr/deletions.svelte';
	import { PIN_LIST_KIND, pinnedIdsOf, pinTagOf } from '../nostr/pinlist';
	import { myPins } from '../nostr/pins.svelte';
	import ArticleWriteBar from '../components/ArticleWriteBar.svelte';
	import BookmarkList from '../components/BookmarkList.svelte';
	import { fetchLatest, fetchLatestEarly, readRelays, seenRelays } from '../nostr/client';
	import { Feed } from '../nostr/feed.svelte';
	import { cachedRelayList, rememberRelayList } from '../nostr/relayListCache';
	import { releaseBackground } from '../stores/background.svelte';
	import { pauseWhenCovered } from '../stores/covered.svelte';
	import {
		profilePostFilters,
		profileMediaFilters,
		profileReactionFilters,
		userHomeFilters
	} from '../nostr/feeds.svelte';
	import { followState, loadFollowList } from '../nostr/follows.svelte';
	import { followsOf, isFollowing } from '../nostr/followlist';
	import { parseLegacyRelays, parseRelayList, relayKey } from '../nostr/relays';
	import { session } from '../nostr/session.svelte';
	import { followUser, unfollowUser } from '../stores/follow';
	import { hasMedia } from '../nostr/content';
	import { npubOf } from '../nostr/nip19';
	import { searchNotes } from '../nostr/search';
	import { confirmNsec } from '../stores/nsecGuard';
	import type { NostrEvent } from '../nostr/types';
	import { settings } from '../stores/settings.svelte';
	import { errorText, toast } from '../stores/ui.svelte';
	import ViewFrame from './ViewFrame.svelte';
	import { auth } from '../stores/auth.svelte';
	import { composer, openNewPost } from '../stores/composer.svelte';
	import { mutedPubkeys, muteState } from '../nostr/mutes.svelte';
	import { muteUser, unmuteUser } from '../stores/mute';
	import UserStatus from '../components/UserStatus.svelte';
	import StatusEditor from '../components/StatusEditor.svelte';
	import ZapButton from '../components/ZapButton.svelte';
	import Icon from '../components/Icon.svelte';
	import PostButton from '../components/PostButton.svelte';
	import { refreshStatus, statuses } from '../nostr/statuses.svelte';
	import { isActiveStatus } from '../nostr/status';
	import { clock } from '../stores/ui.svelte';
	import { provideTimelineSource } from '../stores/timelineSource';
	import PopupMenu from '../components/PopupMenu.svelte';
	import MenuItem from '../components/MenuItem.svelte';
	import Sheet from '../components/Sheet.svelte';
	import ProfileAbout from '../components/ProfileAbout.svelte';
	import UserEventsSheet from '../components/UserEventsSheet.svelte';
	import { showEventInfo } from '../stores/eventInfo.svelte';
	import { blockedByProtection } from '../nostr/broadcast';
	import { copyHexId, copyId, copyIdLabel } from '../stores/copyId';
	import { openView } from '../stores/nav.svelte';
	import type { RelayConfig } from '../nostr/types';
	import { parseNip05 } from '../nostr/nip05';
	import { forgetNip05, nip05State } from '../nostr/nip05.svelte';
	import { petnameOf } from '../nostr/followlist';
	import { ownContactsInfo } from '../nostr/session.svelte';
	import { IDENTITY_LIST_KIND, identitiesOf } from '../nostr/profileExtras';
	import { newestProfileBadges, profileBadgeRefs } from '../nostr/badges';
	import { ensureMyBadges, loadProfileBadges, myBadges, requestBadge, shownBadges } from '../nostr/badges.svelte';
	import ProfileDetails from '../components/ProfileDetails.svelte';
	import BadgeManager from '../components/BadgeManager.svelte';
	import FollowSetPicker from '../components/FollowSetPicker.svelte';
	import { isGroupMuted, kindMuteState, setGroupMuted, type KindMuteGroup } from '../nostr/kindMutes.svelte';
	import { t } from '../i18n';

	let {
		pubkey,
		relays: hints = []
	}: {
		pubkey: string;
		/** その人の投稿がありそうなリレー（nprofile のヒント・その人のイベントを受け取ったリレー） */
		relays?: string[];
	} = $props();

	$effect(() => requestProfile(pubkey));
	const profile = $derived(profiles.get(pubkey));
	/** プロフィールの元のイベント（kind:0）。⋯ の「ブロードキャスト」で送る（profiles が変わったら読み直す） */
	const kind0Event = $derived(profile ? profileEvent(pubkey) : undefined);
	const npub = $derived(npubOf(pubkey));
	// プロフィールでは name があればいつも @name を出す（display_name と同じでも・display_name が空でも）。
	// TL などは UserName.svelte で、違うときだけ出す（2026-12-04 にユーザーと決めた）
	const handle = $derived(profile?.name?.trim() || undefined);
	const isMe = $derived(auth.pubkey === pubkey);
	let statusEditorOpen = $state(false);
	const hasStatus = $derived(isActiveStatus(statuses.get(pubkey)?.general, clock.now));
	const muted = $derived(mutedPubkeys.has(pubkey));
	// 自分がこの人をフォローしているか（フォロー一覧を読み終えるまでは押せない）
	const following = $derived(session.follows.includes(pubkey));

	// その人のフォロー一覧（NIP-02 kind:3）。「フォローされています」と「TL」タブに使う
	let contacts = $state.raw<NostrEvent | undefined>();
	let contactsReady = $state(false);
	const theirFollows = $derived(followsOf(contacts));
	const followsMe = $derived(!!auth.pubkey && !isMe && isFollowing(contacts, auth.pubkey));
	/** 名前の段に出すフォロー数（自分は手元の一覧、ほかのユーザーは読めたら） */
	const followCount = $derived(isMe ? (session.ready ? session.follows.length : undefined) : contacts ? theirFollows.length : undefined);

	// その人の書き込みリレー（NIP-65）も使って投稿を探す
	let writeRelays: string[] = [];
	// その人の読み込みリレー（NIP-65）。「TL」タブは、その人が npub でログインしたときと同じくここから読む
	let theirReadRelays = $state.raw<string[]>([]);
	// その人のリレーリスト（NIP-65 kind:10002）そのものと、読み終えたか（「リレーリスト」の一覧に出す）
	let relayListEvent = $state.raw<NostrEvent | undefined>();
	let relayListChecked = $state(false);
	const theirRelays = $derived<RelayConfig[]>(parseRelayList(relayListEvent));
	// kind:10002 が無い人は、フォロー一覧（kind:3）の content に書かれた古い形式のリレーを見せる（見せるだけで、探す先には使わない）
	const legacyRelays = $derived<RelayConfig[]>(relayListEvent ? [] : parseLegacyRelays(contacts));
	/**
	 * リレーリスト（kind:10002）が見つからないときに、自分の読み込みリレーに加えて探すリレー：
	 * 開いたときのヒント（nprofile・その人のイベントを受け取ったリレー）と、プロフィール（kind:0）を受け取ったリレー
	 */
	/** リレーの URL を見比べ・表示用に（wss:// と末尾の / を外す） */
	const host = (url: string) => url.replace(/^wss:\/\//, '').replace(/\/$/, '');
	function fallbackRelays(): string[] {
		const kind0 = profileEvent(pubkey);
		// インデックスリレー（プロフィール・リレーリストなどだけを置くもの）は、投稿を探しても無いので外す
		const index = new Set(settings.indexRelays.map(host));
		return [...new Set([...hints, ...(kind0 ? seenRelays(kind0.id) : [])])].filter(
			(r) => r.startsWith('wss://') && !index.has(host(r))
		);
	}
	let extraRelays: string[] = [];
	/** 投稿などを探したリレー（何も出なかったときに出す） */
	let searched = $state<{ fromList: boolean; relays: string[] } | undefined>();
	/** 何も出なかったときの説明を開いているか（右下の ⓘ で開け閉めする） */
	let searchedOpen = $state(false);
	/** 何も出なかったときに出す、探した先の説明 */
	const searchedText = $derived.by(() => {
		if (!searched) return '';
		// 自分のプロフィールで「このアカウントの書き込みリレーは自分の読み込みリレーと同じ」は当たり前なので、別の文にする
		if (isMe) return t.profile.searchFromOwn;
		// 自分の読み込みリレーと重なるものは「自分の読み込みリレー」に含めて、名前を出さない
		const mine = new Set(readRelays().map(host));
		const list = searched.relays
			.map(host)
			.filter((r) => !mine.has(r))
			.join('、');
		if (searched.fromList) {
			return list
			? t.profile.searchFromLists(list)
			: t.profile.searchFromMine;
		}
		return t.profile.searchFromHints(list);
	});
	/** その人の投稿などを探すリレー（自分の読み込みリレーにも聞く） */
	function postRelays(): string[] | undefined {
		if (writeRelays.length) return writeRelays;
		return extraRelays.length ? extraRelays : undefined;
	}
	const feedOpts = {
		relays: postRelays,
		withDefault: true
	};
	// 「投稿」タブ：その人の投稿・リポスト・記事と、チャンネルへの書き込み（チャンネル名を添える）
	const feed = new Feed(() => profilePostFilters(pubkey), feedOpts);
	// 「前後のタイムライン」は、この人の投稿の前後（同じリレーで探す）。「TL」タブの投稿は、この人のTLの前後
	provideTimelineSource(() =>
		tab === 'tl' && !results
			? { type: 'userHome', pubkey, relays: [...theirReadRelays] }
			: { type: 'profile', pubkey, relays: [...writeRelays] }
	);
	// 「メディア」タブ：その人の投稿のうち、本文に画像・動画があるもの（リレーでは絞れないので手元で絞る。
	// 1回に多めに読み、出せた件数が少なければ続けて遡る）
	const media = new Feed(() => profileMediaFilters(pubkey), {
		...feedOpts,
		accept: hasMedia,
		sparse: true,
		pageSize: 100
	});
	// 「記事」タブ：その人の長文記事（NIP-23 kind:30023）だけ
	const articles = new Feed(() => [{ kinds: [30023], authors: [pubkey] }], feedOpts);
	// 「リアクション」タブ：その人が付けたリアクション（NIP-25 kind:7）
	const reactions = new Feed(() => profileReactionFilters(pubkey), feedOpts);
	// 「TL」タブ：その人がフォローしている人＋本人の投稿（その人のホーム）。フォロー一覧を読んでから始める。
	// 読み込みリレーが分からなければ、自分の読み込みリレーで読む
	const userTl = new Feed(() => (contactsReady ? userHomeFilters(pubkey, theirFollows) : null), {
		relays: () => (theirReadRelays.length ? theirReadRelays : undefined)
	});
	pauseWhenCovered(feed, media, articles, reactions, userTl);

	/** bookmarks は自分のページだけ（Feed ではなく、自分のブックマークのリストを出す） */
	type Tab = 'notes' | 'media' | 'articles' | 'reactions' | 'tl' | 'bookmarks';
	const TABS: { id: Tab; label: string; feed: Feed; empty: string }[] = [
		{ id: 'notes', label: t.profile.tabNotes, feed, empty: t.profile.emptyNotes },
		{ id: 'media', label: t.profile.tabMedia, feed: media, empty: t.profile.emptyMedia },
		{ id: 'articles', label: t.profile.tabArticles, feed: articles, empty: t.profile.emptyArticles },
		{ id: 'reactions', label: t.profile.tabReactions, feed: reactions, empty: t.profile.emptyReactions },
		{ id: 'tl', label: t.profile.tabTl, feed: userTl, empty: t.profile.emptyNotes }
	];
	let tab = $state<Tab>('notes');
	const current = $derived(TABS.find((t) => t.id === tab) ?? TABS[0]);

	// タブの列。1行のまま横にスクロールする（幅が狭いと「ブックマーク」が画面の外に切れて押せなかった。2026-12-22）。
	// 選んだタブが見えるように、列だけを横にずらす。列の中は ←→・Home・End で移り、Enter かスペースで開く
	// （開くと読み込みが始まるので、移っただけでは開かない）
	const tabList = $derived<{ id: Tab; label: string }[]>([
		...TABS,
		...(isMe ? [{ id: 'bookmarks' as const, label: t.profile.tabBookmarks }] : [])
	]);
	let tabRow = $state<HTMLElement>();
	/** タブの列だけを、btn が見えるところまで横にずらす（scrollIntoView だと画面の縦の位置まで動くことがある） */
	function revealTab(btn: HTMLElement | null | undefined) {
		const row = tabRow;
		if (!row || !btn) return;
		// 端の薄くしてあるところ（.tabs の --fade）に隠れない分を空ける
		const pad = 24;
		const left = btn.offsetLeft - row.offsetLeft;
		if (left - pad < row.scrollLeft) row.scrollLeft = left - pad;
		else if (left + btn.offsetWidth + pad > row.scrollLeft + row.clientWidth) row.scrollLeft = left + btn.offsetWidth + pad - row.clientWidth;
	}
	$effect(() => {
		revealTab(tabRow?.children[tabList.findIndex((x) => x.id === tab)] as HTMLElement | undefined);
	});
	function onTabKey(e: KeyboardEvent) {
		if (!tabRow || e.altKey || e.ctrlKey || e.metaKey) return;
		const all = [...tabRow.querySelectorAll<HTMLElement>('[role="tab"]')];
		const at = all.indexOf(e.target as HTMLElement);
		if (at < 0) return;
		const to =
			e.key === 'ArrowRight'
				? (at + 1) % all.length
				: e.key === 'ArrowLeft'
					? (at - 1 + all.length) % all.length
					: e.key === 'Home'
						? 0
						: e.key === 'End'
							? all.length - 1
							: -1;
		if (to < 0) return;
		e.preventDefault();
		all[to].focus({ preventScroll: true });
		revealTab(all[to]);
	}
	let relaysReady = $state(false);
	// 「投稿」以外のタブは、開いたときに読み込む（書き込みリレーが分かってから。「TL」はフォロー一覧も読んでから）。
	// 再読み込みで止めたタブも、次に開いたときにここで読み込む（「投稿」も含む）
	$effect(() => {
		if (relaysReady && (current.id !== 'tl' || contactsReady)) void current.feed.start();
	});

	/** 画面を閉じた（閉じたあとに読み込みを始めない） */
	let closed = false;
	onDestroy(() => {
		closed = true;
		releaseBackground();
	});
	// リロードでこの画面を開いたときは、後ろのタブ（ホームなど）を「投稿」が出るまで待たせている（Main.svelte）。
	// 1件出たか、読み終えた（何も無かった）ら、後ろも読み始める
	$effect(() => {
		if (feed.items.length > 0 || (feed.started && !feed.loading)) releaseBackground();
	});

	/** 同じリレーの集まりか（並び順は見ない） */
	function sameSet(a: readonly string[], b: readonly string[]): boolean {
		const set = new Set(a);
		return set.size === new Set(b).size && b.every((x) => set.has(x));
	}

	/**
	 * 条件・問い合わせ先が変わったタイムラインを読み直す。開いているタブは一番上を見ているときだけ
	 * （見ていなければ一番上に戻ったときに）読み直し、ほかのタブは止めておいて次に開いたときに読む。
	 * まだ読み込んでいないものはそのまま（読み始めるときに新しい条件で読む）
	 */
	function reloadFeeds(list: Feed[]) {
		for (const f of list) {
			if (!f.started) continue;
			if (f === current.feed) f.restartAtTop();
			else f.stop();
		}
	}

	/**
	 * その人の書き込みリレー（NIP-65、最大4つ）と読み込みリレー（全部）を調べる。見つからなければ前の値のまま。
	 * 最初に届いた版で先に進み（ほかのリレーの返事を待たない）、もっと新しい版があとから届いたら差し替える
	 */
	async function loadWriteRelays() {
		extraRelays = fallbackRelays();
		// 端末に覚えている版があれば、それで先に投稿を読み始める（届くのを待つと、リロードのたびに1往復遅れるため。
		// 2026-12-11）。取りに行くのは毎回で、もっと新しい版が届いたら差し替えて読み直す
		const cached = cachedRelayList(pubkey);
		if (cached) applyRelayList(cached, false);
		const { first } = fetchLatestEarly(
			{ kinds: [10002], authors: [pubkey] },
			{
				relays: [...new Set([...settings.indexRelays, ...extraRelays])],
				withDefault: true,
				timeout: 5000,
				onNewer: (ev) => {
					if (!closed) applyRelayList(ev, true);
				}
			}
		);
		if (cached) {
			relayListChecked = true;
			void first.then((ev) => {
				if (ev && !closed) applyRelayList(ev, true);
			});
			return;
		}
		let ev = await first;
		if (closed) return;
		// インデックスリレー・読み込みリレーに無ければ、広く探すリレーでも探す（kind:10002 をそこに置いていない人もいる）
		if (!ev) {
			const asked = new Set([...settings.indexRelays, ...extraRelays, ...readRelays()].map(relayKey));
			const wide = wideRelays().filter((r) => !asked.has(relayKey(r)));
			if (wide.length > 0) ev = await fetchLatest({ kinds: [10002], authors: [pubkey] }, { relays: wide, timeout: 5000 });
			if (closed) return;
		}
		relayListChecked = true;
		// 見つからないときは前の値のまま。探す先は、そのときのものを出す
		if (!ev) {
			searched = { fromList: writeRelays.length > 0, relays: postRelays() ?? [] };
			return;
		}
		applyRelayList(ev, false);
	}

	/**
	 * 届いたリレーリストを使う（手元の版より古ければ使わない）。later はあとから届いた新しい版：
	 * リレーが変わっていれば、読み込んだタイムラインを読み直し、フォロー一覧とピン留めも新しいリレーで探し直す
	 */
	function applyRelayList(ev: NostrEvent, later: boolean) {
		if (relayListEvent && relayListEvent.created_at > ev.created_at) return;
		relayListEvent = ev;
		rememberRelayList(ev);
		const beforePost = postRelays() ?? [];
		const beforeWrite = writeRelays;
		const beforeRead = theirReadRelays;
		const list = parseRelayList(ev).filter((r) => r.url.startsWith('wss://'));
		writeRelays = list
			.filter((r) => r.write)
			.map((r) => r.url)
			.slice(0, 4);
		theirReadRelays = list.filter((r) => r.read).map((r) => r.url);
		searched = { fromList: writeRelays.length > 0, relays: postRelays() ?? [] };
		if (!later) return;
		if (!sameSet(beforePost, postRelays() ?? [])) reloadFeeds([feed, media, articles, reactions]);
		if (!sameSet(beforeRead, theirReadRelays)) reloadFeeds([userTl]);
		if (!sameSet(beforeWrite, writeRelays)) {
			void loadContacts();
			void loadPins();
		}
	}

	// ---- ピン留め（NIP-51 kind:10001）：「投稿」タブの一番上に出す ----
	let theirPins = $state.raw<NostrEvent | undefined>();
	/** その人のピン留めのリストを読む（書き込みリレーが分かってから。見つからなければ前の値のまま） */
	async function loadPins() {
		const ev = await fetchLatest(
			{ kinds: [PIN_LIST_KIND], authors: [pubkey] },
			{ relays: [...new Set([...writeRelays, ...settings.indexRelays])], withDefault: true, timeout: 5000 }
		);
		if (closed || !ev) return;
		if (!theirPins || theirPins.created_at < ev.created_at) theirPins = ev;
	}
	// 自分のページは、投稿の「その他」で足し外ししたものもすぐ出す（新しい方を使う）
	const pinList = $derived.by(() => {
		const mineList = isMe && myPins.pubkey === pubkey ? myPins.event : undefined;
		if (!mineList) return theirPins;
		return !theirPins || mineList.created_at >= theirPins.created_at ? mineList : theirPins;
	});
	// 新しくピン留めしたものから（リストは足した順に並んでいる。NIP-51）
	const pinnedIds = $derived(pinnedIdsOf(pinList).toReversed());
	$effect(() => {
		for (const id of pinnedIds) {
			const hint = pinTagOf(pinList, id)?.[2];
			// ほかの人の投稿もピン留めできるので、作者は決めつけない（ヒントのリレー・この人の書き込みリレー・既定のリレーで探す）
			requestEvent(id, hint?.startsWith('wss://') ? [hint, ...writeRelays] : writeRelays);
		}
	});
	/** 出すもの（削除されたもの・見つからなかったものは出さない。取れるまでは「読み込み中」） */
	const pinnedShown = $derived(
		pinnedIds.flatMap((id): { id: string; event: NostrEvent | undefined }[] => {
			const e = eventCache.get(id);
			if (e) return isDeleted(e) ? [] : [{ id, event: e }];
			return missingEvents.has(id) ? [] : [{ id, event: undefined }];
		})
	);

	/**
	 * その人のフォロー一覧（kind:3）を読む（書き込みリレーが分かってから。見つからなければ前の値のまま）。
	 * 最初に届いた版で「TL」を読み始め、もっと新しい版があとから届いたら差し替える
	 */
	async function loadContacts() {
		const ev = await loadFollowList(pubkey, writeRelays, (newer) => {
			if (!closed) applyContacts(newer);
		});
		if (closed) return;
		if (ev) applyContacts(ev);
		contactsReady = true;
	}

	/** 届いたフォロー一覧を使う（手元の版より古ければ使わない）。フォローしている人が変わったら「TL」を読み直す */
	function applyContacts(ev: NostrEvent) {
		if (contacts && contacts.created_at >= ev.created_at) return;
		const before = theirFollows;
		contacts = ev;
		if (!sameSet(before, theirFollows)) reloadFeeds([userTl]);
	}

	// ---- 「もっと見る」：ほかのサービスのアカウント（NIP-39 kind:10011）とバッジ（NIP-58 kind:10008） ----
	let identityEvent = $state.raw<NostrEvent | undefined>();
	const identities = $derived(identitiesOf(identityEvent));
	let theirBadgeList = $state.raw<NostrEvent | undefined>();
	// 自分のページは、「バッジを管理」・通知の「受け取る」で変えたものもすぐ出す（新しい方を使う）
	const badgeList = $derived(
		isMe && myBadges.pubkey === pubkey ? newestProfileBadges([theirBadgeList, myBadges.list]) : theirBadgeList
	);
	const badges = $derived(shownBadges(badgeList, pubkey));
	let detailsOpen = $state(false);
	let manageOpen = $state(false);
	// バッジの定義と贈られたバッジは「もっと見る」を開いたときに取りに行く
	$effect(() => {
		if (!detailsOpen) return;
		for (const r of profileBadgeRefs(badgeList)) requestBadge(r);
	});
	$effect(() => {
		if (isMe) void ensureMyBadges(pubkey);
	});

	/** アカウントとバッジの一覧を読む（書き込みリレーが分かってから。見つからなければ前の値のまま） */
	async function loadExtras() {
		const [ids, list] = await Promise.all([
			fetchLatest(
				{ kinds: [IDENTITY_LIST_KIND], authors: [pubkey] },
				{ relays: [...new Set([...writeRelays, ...settings.indexRelays])], withDefault: true, timeout: 5000 }
			),
			loadProfileBadges(pubkey, writeRelays)
		]);
		if (closed) return;
		if (ids && (!identityEvent || identityEvent.created_at < ids.created_at)) identityEvent = ids;
		if (list && (!theirBadgeList || theirBadgeList.created_at < list.created_at)) theirBadgeList = list;
	}

	// ---- 名前の段 ----
	// NIP-05：nostr.json の公開鍵と一致したら印を付ける（確かめるのはプロフィール画面だけ。2026-11-30 にユーザーと決めた）
	const nip05Id = $derived(parseNip05(profile?.nip05));
	const nip05Check = $derived(profile?.nip05 ? nip05State(pubkey, profile.nip05) : undefined);
	const NIP05_TITLE = {
		pending: t.profile.nip05Pending,
		ok: t.profile.nip05Ok,
		ng: t.profile.nip05Ng,
		unknown: t.profile.nip05Unknown
	} as const;
	// 自分がこの人に付けた呼び名（NIP-02 の petname）。今は「もっと見る」に出すだけ
	const petname = $derived.by(() => {
		void session.followsVersion;
		return isMe ? undefined : petnameOf(ownContactsInfo().event, pubkey);
	});
	// 表示名がアイコンの横で2行を超えるときだけ、名前の列をアイコンの下に回す（名前は省略しない）。
	// アイコンの横に置いたときの幅で、見えない複製の高さを測る（回したあとの幅で測ると行き来するため）
	let bandWidth = $state(0);
	let measureHeight = $state(0);
	let measureEl = $state<HTMLElement>();
	const AVATAR = 72;
	const stacked = $derived.by(() => {
		if (!measureEl || !measureHeight) return false;
		const line = parseFloat(getComputedStyle(measureEl).lineHeight);
		return Number.isFinite(line) && measureHeight > line * 2 + 1;
	});

	let frame = $state<ViewFrame>();

	// ---- 「その他」：リストに追加・リポスト／リアクションだけのミュート（NIP-51 kind:30007） ----
	let listsOpen = $state(false);
	const repostsMuted = $derived(isGroupMuted(pubkey, 'repost'));
	const reactionsMuted = $derived(isGroupMuted(pubkey, 'reaction'));
	async function toggleKindMute(group: KindMuteGroup, mute: boolean) {
		const what = group === 'repost' ? t.profile.whatReposts : t.profile.whatReactions;
		try {
			await setGroupMuted(pubkey, group, mute);
			toast(mute ? t.profile.toastGroupMuted(what) : t.profile.toastGroupUnmuted(what));
		} catch (err) {
			toast(errorText(err), true);
		}
	}

	// 読み始めるのは、この人（pubkey）が変わったときだけ。投稿を開く・戻るたびに、履歴の状態から画面の情報（view）が
	// 渡し直されて、pubkey を読んでいるだけでやり直しになる（値が同じでも）。$derived を挟んで、値が変わったときだけにする。
	// loadWriteRelays の中で読むもの（リレーのヒントなど）も依存にしない。やり直されるとタイムラインが全部止まって読み直しになり、
	// 開いていた「メディア」「記事」などのタブが「読み込み中」のまま進まない・見ていた位置からずれる、となっていた
	const loadKey = $derived(pubkey);
	$effect(() => {
		void loadKey;
		let alive = true;
		untrack(() =>
			loadWriteRelays().finally(() => {
				if (!alive || closed) return;
				relaysReady = true;
				void feed.start();
				void loadContacts();
				void loadPins();
				void loadExtras();
			})
		);
		return () => {
			alive = false;
			// やり直したときも、開いているタブを読み直せるように（relaysReady が変わると上の $effect で読み始める）
			relaysReady = false;
			for (const t of TABS) t.feed.stop();
		};
	});

	/**
	 * 画面の再読み込み（引っ張って更新・ヘッダーのボタン）。ステータス・書き込みリレーを取り直し、
	 * 開いているタブを読み直す（ほかのタブは次に開いたとき）。プロフィールは、前に見つからなかった人でも
	 * その人の書き込みリレーまで探し直す。取れたプロフィールはアプリ全体で使うので、ホームなどの表示も変わる
	 */
	async function refresh() {
		const status = refreshStatus(pubkey);
		if (profile?.nip05) forgetNip05(pubkey, profile.nip05);
		await loadWriteRelays();
		if (closed) return;
		relaysReady = true;
		for (const t of TABS) t.feed.stop();
		const contactsLoaded = loadContacts();
		void loadPins();
		void loadExtras();
		if (isMe) void ensureMyBadges(pubkey, true);
		// 「TL」はフォロー一覧を読み直してから（フォローが変わっていれば新しい一覧で読む）
		if (current.id === 'tl') await contactsLoaded;
		if (closed) return;
		void current.feed.start();
		await Promise.all([refreshProfile(pubkey, [...writeRelays, ...extraRelays]), status, contactsLoaded]);
	}

	// 個人ページ内検索（NIP-50、authors にこの人だけ）
	let query = $state('');
	let results = $state.raw<NostrEvent[] | null>(null);
	let searching = $state(false);
	// 前の検索の結果が遅れて届いても、新しい検索・クリアのあとには出さない
	let searchRun = 0;

	async function search(e: SubmitEvent) {
		e.preventDefault();
		if (!query.trim()) {
			clearSearch();
			return;
		}
		if (!(await confirmNsec('search', query))) return;
		const id = ++searchRun;
		searching = true;
		// 前の結果は消して「検索中…」にする（残したままだと、検索し直したのか分からないため）
		results = [];
		try {
			const found = await searchNotes(query, [pubkey], {
				// 届いた分から出す（search.nos.today などが EOSE を返さないと、全部待つと12秒かかるため。検索画面と同じ）
				onUpdate: (events) => {
					if (id === searchRun) results = events;
				}
			});
			if (id === searchRun) results = found;
		} catch (err) {
			if (id === searchRun) {
				results = null;
				toast(errorText(err), true);
			}
		} finally {
			if (id === searchRun) searching = false;
		}
	}

	function clearSearch() {
		searchRun++;
		searching = false;
		results = null;
	}

	// 「その他」：その人のリレーリスト（kind:10002）と、イベントの JSON
	const uid = $props.id();
	let moreOpen = $state(false);
	let moreButton = $state<HTMLElement>();
	let relaysOpen = $state(false);

	// 「イベントの JSON」：プロフィール・フォローリスト・リレーリストと、kind を指定して探す（UserEventsSheet）
	let eventsOpen = $state(false);

	function openRelay(url: string) {
		relaysOpen = false;
		openView({ type: 'relay', url });
	}

	function relayMode(r: RelayConfig): string {
		return r.read && r.write ? t.profile.relayReadWrite : r.read ? t.profile.relayRead : t.profile.relayWrite;
	}

	// 見出しのコピーボタンは、押したあと少しのあいだチェックの印に変える（色だけで伝えない）
	let npubCopied = $state(false);
	let npubCopiedTimer: ReturnType<typeof setTimeout> | undefined;
	onDestroy(() => clearTimeout(npubCopiedTimer));

	async function copyNpub() {
		if (!(await copyId(npub))) return;
		npubCopied = true;
		clearTimeout(npubCopiedTimer);
		npubCopiedTimer = setTimeout(() => (npubCopied = false), 2000);
	}
</script>

<ViewFrame bind:this={frame} title={displayName(pubkey)} onrefresh={refresh}>
	{#snippet actions()}
		<!-- フォローはヘッダーの右端（2026-11-30 にユーザーと決めた） -->
		{#if auth.pubkey && !isMe}
			<button
				type="button"
				class="follow"
				class:on={following}
				disabled={followState.busy || !session.ready}
				onclick={() => (following ? unfollowUser(pubkey) : followUser(pubkey))}
				>{following ? t.profile.following : t.profile.follow}</button
			>
		{:else if auth.pubkey && isMe}
			<!-- 自分の npub をすぐコピーできるように、編集の左にアイコンだけのボタン（2026-12-02 にユーザーと決めた。右端は編集のまま） -->
			<button
				type="button"
				class="copy-npub"
				class:done={npubCopied}
				aria-label={npubCopied ? t.profile.npubCopied : copyIdLabel(npub)}
				title={npubCopied ? t.profile.npubCopied : copyIdLabel(npub)}
				onclick={copyNpub}><Icon name={npubCopied ? 'check' : 'copy'} size="1.25em" /></button
			>
			<!-- 自分のページはフォローの場所に「プロフィールを編集」（2026-12-01 にユーザーと決めた） -->
			<button type="button" class="follow on" onclick={() => openView({ type: 'profile-edit' })}>{t.profile.edit}</button>
		{/if}
	{/snippet}
	<div>
		{#if profile?.banner && !settings.dataSaver}
			<!-- アイコン・バナーも投稿の画像と同じく、押すと大きく出し、長押しでブラウザのメニュー（2026-12-07 にユーザーと決めた） -->
			{#if isSafeUrl(profile.banner)}
				{@const banner = profile.banner}
				<a
					class="banner-link"
					href={banner}
					target="_blank"
					rel="noopener noreferrer"
					aria-label={t.profile.viewBanner}
					onclick={(e) => viewImageLink(e, banner)}
					><AnimatedImage class="banner" src={profile.banner} alt="" referrerpolicy="no-referrer" cover /></a
				>
			{:else}
				<AnimatedImage class="banner" src={profile.banner} alt="" referrerpolicy="no-referrer" cover />
			{/if}
		{/if}
		<!-- 名前の段：アイコン・名前・@name・nip05・「フォローされています」 -->
		<div class="profile" class:stacked bind:clientWidth={bandWidth}>
			<Avatar {pubkey} size={AVATAR} birthdayAlways viewable />
			<div class="names">
				<strong><EmojiText text={displayName(pubkey)} emojis={profile?.emojis} sets={profile?.emojiSets} tappable /></strong>
				{#if handle}<span class="sub">@<EmojiText text={handle} emojis={profile?.emojis} sets={profile?.emojiSets} tappable /></span>{/if}
				{#if profile?.nip05}
					<span class="nip05 {nip05Check}" title={nip05Check ? NIP05_TITLE[nip05Check] : undefined}>
						{#if nip05Check === 'ok'}<Icon name="check" size="1em" />{:else if nip05Check === 'ng'}<Icon
								name="close"
								size="1em"
							/>{:else if nip05Check === 'unknown'}<Icon name="help" size="1em" />{/if}
						<span class="visually-hidden">{nip05Check ? NIP05_TITLE[nip05Check] : ''}</span>
						<span class="id">{nip05Id?.display ?? profile.nip05}</span>
					</span>
				{/if}
				{#if followsMe}<span class="follows-you">{t.profile.followsYou}</span>{/if}
				<!-- フォローしている数。押すとフォロー一覧（2026-12-04 にユーザーと決めた。ほかのユーザーのものも見られる） -->
				{#if followCount !== undefined}
					<button
						type="button"
						class="follow-count"
						aria-label={t.profile.followCountAria(followCount)}
						onclick={() => openView({ type: 'follows', pubkey, relays: writeRelays.length ? writeRelays : hints })}
						><b>{followCount}</b> {t.profile.followCountLabel}</button
					>
				{/if}
			</div>
			<!-- 表示名をアイコンの横に置いたときに何行になるかを測る（見えない） -->
			<strong
				class="measure"
				aria-hidden="true"
				bind:this={measureEl}
				bind:clientHeight={measureHeight}
				style:width="{Math.max(0, bandWidth - AVATAR - 32 - 13)}px"
				><EmojiText text={displayName(pubkey)} emojis={profile?.emojis} sets={profile?.emojiSets} /></strong
			>
		</div>
		{#if muted && auth.pubkey && !isMe}
			<div class="mute-band">
				<Icon name="user-mute" size="1.05em" /><span>{t.profile.muted}</span>
				<button type="button" disabled={muteState.busy} onclick={() => unmuteUser(pubkey)}>{t.profile.unmute}</button>
			</div>
		{/if}
		<div class="status-row">
			<UserStatus {pubkey} always wrap />
			{#if isMe}
				<button type="button" class="edit-status" onclick={() => (statusEditorOpen = true)}>
					<Icon name={hasStatus ? 'pencil' : 'plus'} size="1.05em" />{hasStatus ? t.profile.editStatus : t.profile.setStatus}
				</button>
			{/if}
		</div>
		{#if profile?.about || profile?.website}
			<ProfileAbout {profile} />
		{/if}
		{#if detailsOpen}
			<ProfileDetails
				{profile}
				{npub}
				{petname}
				{identities}
				{badges}
				onmanage={isMe ? () => (manageOpen = true) : undefined}
			/>
		{/if}
		<!-- 本文の下の1行：左に「もっと見る」、右に zap と「その他」（枠なし。タイムラインの投稿のボタンと同じ） -->
		<div class="more-row">
			<button type="button" class="details-toggle" aria-expanded={detailsOpen} onclick={() => (detailsOpen = !detailsOpen)}
				>{detailsOpen ? t.profile.detailsClose : t.profile.detailsOpen}<Icon name={detailsOpen ? 'chevron-up' : 'chevron-down'} size="1em" /></button
			>
			<ZapButton {pubkey} />
			<button
				bind:this={moreButton}
				type="button"
				class="more"
				aria-label={t.common.more}
				title={t.common.more}
				aria-expanded={moreOpen}
				popovertarget="{uid}-more"><Icon name="more" /></button
			>
			<PopupMenu id="{uid}-more" anchor={moreButton} bind:open={moreOpen} label={t.common.more}>
				<MenuItem icon="relay" onclick={() => (relaysOpen = true)}>{t.profile.relays}</MenuItem>
				{#if settings.expertMode}
					<MenuItem icon="code" onclick={() => (eventsOpen = true)}>{t.profile.profileJson}</MenuItem>
					<!-- 投稿の ⋯ と同じ「ブロードキャスト」：この人のプロフィール（kind:0）を送り直す。JSON のシートが開いてすぐ送る -->
					<MenuItem
						icon="broadcast"
						disabled={!kind0Event || blockedByProtection(kind0Event, session.pubkey)}
						onclick={() => kind0Event && showEventInfo(kind0Event, t.profile.profileJsonTitle, true)}
						>{t.common.broadcast}</MenuItem
					>
				{/if}
				<MenuItem icon="copy" onclick={copyNpub}>{copyIdLabel(npub)}</MenuItem>
				{#if settings.expertMode}
					<MenuItem icon="copy" onclick={() => copyHexId(pubkey)}>{t.common.copyHexId}</MenuItem>
				{/if}
				<MenuItem icon="link" onclick={() => copyOkraLink(npub)}>{t.common.copyOkraLink}</MenuItem>
				{#if auth.pubkey && !isMe}
					<MenuItem icon="plus" onclick={() => (listsOpen = true)}>{t.profile.addToList}</MenuItem>
					<!-- ミュート→リポストをミュート→リアクションをミュートの順（2026-12-01 にユーザーと決めた） -->
					<MenuItem
						icon="user-mute"
						danger={!muted}
						disabled={muteState.busy}
						onclick={() => (muted ? unmuteUser(pubkey) : muteUser(pubkey))}>{muted ? t.profile.unmute : t.profile.mute}</MenuItem
					>
					<MenuItem
						icon="repost-mute"
						disabled={kindMuteState.busy}
						onclick={() => toggleKindMute('repost', !repostsMuted)}
						>{repostsMuted ? t.profile.unmuteReposts : t.profile.muteReposts}</MenuItem
					>
					<MenuItem
						icon="okra-mute"
						disabled={kindMuteState.busy}
						onclick={() => toggleKindMute('reaction', !reactionsMuted)}
						>{reactionsMuted ? t.profile.unmuteReactions : t.profile.muteReactions}</MenuItem
					>
				{/if}
				<!-- 再読み込みはいつも一番下（PC は引っ張って更新ができないため。2026-11-30 にユーザーと決めた） -->
				<MenuItem icon="refresh" onclick={() => void frame?.refresh()}>{t.common.reload}</MenuItem>
			</PopupMenu>
		</div>

		<form class="search" onsubmit={search}>
			<input
				type="search"
				bind:value={query}
				placeholder={t.profile.searchPlaceholder}
				aria-label={t.profile.searchPlaceholder}
				enterkeyhint="search"
			/>
			<button type="submit">{t.common.search}</button>
			{#if results}
				<button type="button" class="ghost" onclick={() => (clearSearch(), (query = ''))}>{t.common.clear}</button>
			{/if}
		</form>

		<!-- svelte-ignore a11y_interactive_supports_focus -->
		<div class="tabs" role="tablist" aria-label={t.profile.tabs} bind:this={tabRow} onkeydown={onTabKey}>
			{#each tabList as item (item.id)}
				<button
					type="button"
					role="tab"
					id="{uid}-tab-{item.id}"
					aria-selected={!results && tab === item.id}
					tabindex={tab === item.id ? 0 : -1}
					onclick={() => (clearSearch(), (tab = item.id))}>{item.label}</button
				>
			{/each}
		</div>

		{#if results}
			{#if searching && results.length === 0}
				<p class="msg">{t.common.searching}</p>
			{:else if results.length === 0}
				<p class="msg">{t.common.notFound}</p>
			{/if}
			{#each results as event (event.id)}
				<ItemBoundary><Note {event} /></ItemBoundary>
			{/each}
		{:else}
			<div role="tabpanel" aria-labelledby="{uid}-tab-{tab}">
				{#if tab === 'bookmarks' && isMe}
					<BookmarkList />
				{:else}
					{@const shown = current.feed}
					{#if tab === 'notes' && pinnedShown.length > 0}
						<section class="pinned" aria-label={t.profile.pinned}>
							<h3 class="pin-head"><Icon name="pin" size="1em" /> {t.profile.pinned}</h3>
							{#each pinnedShown as p, i (p.id)}
								<!-- 2つ目からは、文字なしでピンのマークだけ出す（どこまでがピン留めか分かるように） -->
								{#if i > 0}
									<div class="pin-head" aria-hidden="true"><Icon name="pin" size="1em" /></div>
								{/if}
								{#if p.event}
									<ItemBoundary><Note event={p.event} /></ItemBoundary>
								{:else}
									<p class="msg">{t.profile.pinnedLoading}</p>
								{/if}
							{/each}
						</section>
					{/if}
					{#if tab === 'tl' && contactsReady}
						<p class="tl-note">
							{t.profile.tlNote(
								contacts ? t.profile.tlFollows(theirFollows.length) : t.profile.tlNoFollows,
								theirReadRelays.length ? t.profile.tlTheirRelays : t.profile.tlMyRelays
							)}
						</p>
					{/if}
					{#if tab === 'articles' && isMe}
						<ArticleWriteBar />
					{/if}
					<!-- 読み込みを始める前（書き込みリレーを調べている間）も「読み込み中」にする -->
					<FeedList
						feed={shown}
						items={shown.items}
						loading={shown.loading || !shown.started}
						exhausted={shown.exhausted}
						onmore={() => shown.loadMore()}
						empty={current.empty}
						muteExcept={pubkey}
					>
						{#snippet item(event: NostrEvent)}
							<Note {event} />
						{/snippet}
					</FeedList>
					{#if tab !== 'tl' && shown.started && !shown.loading && shown.items.length === 0 && searchedText}
						<!-- 何も出なかったとき、どこを探したか（リレーリストが見つからない人などで、理由を確かめられるように）。
						     ふだんは右下の ⓘ だけにして、押したときだけ出す（2026-12-05 にユーザーと決めた案A） -->
						<div class="searched">
							<p id="searched-note" class="searched-note" hidden={!searchedOpen}>{searchedText}</p>
							<button
								type="button"
								class="searched-toggle"
								aria-expanded={searchedOpen}
								aria-controls="searched-note"
								aria-label={t.profile.searchedToggle}
								title={t.profile.searchedToggle}
								onclick={() => (searchedOpen = !searchedOpen)}><Icon name="info" size="1.15em" /></button
							>
						</div>
					{/if}
				{/if}
			</div>
		{/if}
	</div>
</ViewFrame>

{#if isMe}
	<StatusEditor bind:open={statusEditorOpen} />
	<BadgeManager bind:open={manageOpen} me={pubkey} />
{/if}

{#if auth.pubkey && !isMe}
	<FollowSetPicker bind:open={listsOpen} {pubkey} name={displayName(pubkey)} />
{/if}

<!-- プロフィール画面でも（どのタブでも）投稿ボタンを出す。押したときはホームと同じふつうの新規投稿
     （この人へのリプライ・メンションなどは入れない） -->
{#if auth.pubkey}
	<PostButton hidden={composer.open} label={t.profile.post} layer={21} onclick={() => openNewPost()} />
{/if}

<UserEventsSheet
	bind:open={eventsOpen}
	{pubkey}
	name={displayName(pubkey)}
	follows={contacts}
	followsReady={contactsReady}
	relayList={relayListEvent}
	relayListReady={relayListChecked}
	relays={() => [...new Set([...writeRelays, ...settings.indexRelays])]}
/>

<Sheet bind:open={relaysOpen} title={t.profile.relaysOf(displayName(pubkey))}>
	{#if !relayListChecked}
		<p class="sheet-note">{t.common.loading}</p>
	{:else if !relayListEvent}
		<p class="sheet-note">{t.profile.relayListNotFound}</p>
		{#if !contactsReady}
			<p class="sheet-note">{t.common.loading}</p>
		{:else if contacts && legacyRelays.length > 0}
			{@const legacy = contacts}
			<h3 class="relay-sub">{t.profile.relayLegacyHeading}</h3>
			<ul class="relay-list">
				{#each legacyRelays as r (r.url)}
					<li>
						<button type="button" class="relay-row" onclick={() => openRelay(r.url)} title={t.note.eventInfoOpenRelay}>
							<Icon name="relay" size="1.05em" />
							<span class="relay-url">{r.url}</span>
							<span class="relay-mode">{relayMode(r)}</span>
						</button>
					</li>
				{/each}
			</ul>
			<p class="sheet-note">{t.profile.relayLegacyNote}</p>
			{#if settings.expertMode}
				<button
					type="button"
					class="sheet-link"
					onclick={() => {
						relaysOpen = false;
						showEventInfo(legacy, t.profile.followListJsonTitle);
					}}><Icon name="code" size="1em" />{t.profile.followListJson}</button
				>
			{/if}
		{/if}
	{:else}
		{#if theirRelays.length === 0}
			<p class="sheet-note">{t.profile.relayListEmpty}</p>
		{:else}
			<ul class="relay-list">
				{#each theirRelays as r (r.url)}
					<li>
						<button type="button" class="relay-row" onclick={() => openRelay(r.url)} title={t.note.eventInfoOpenRelay}>
							<Icon name="relay" size="1.05em" />
							<span class="relay-url">{r.url}</span>
							<span class="relay-mode">{relayMode(r)}</span>
						</button>
					</li>
				{/each}
			</ul>
		{/if}
		<p class="sheet-note">
			{t.profile.relayListNote}
		</p>
		{#if settings.expertMode}
		<button
				type="button"
				class="sheet-link"
				onclick={() => {
					relaysOpen = false;
					if (relayListEvent) showEventInfo(relayListEvent, t.profile.relayListJsonTitle);
				}}><Icon name="code" size="1em" />{t.profile.relayListJson}</button
			>
		{/if}
	{/if}
	{#if isMe}
		<!-- 自分のリレーは、設定の「リレー」で変える（リレーリストが無いときもここから作れる） -->
		<button
			type="button"
			class="sheet-link"
			onclick={() => {
				relaysOpen = false;
				openView({ type: 'settings', section: 'relays' });
			}}><Icon name="relay" size="1em" />{t.profile.relaySettings}</button
		>
	{/if}
</Sheet>

<style>
	/* img と止めたときの canvas は AnimatedImage の中にあるので :global */
	.banner-link {
		display: block;
		cursor: zoom-in;
	}
	.banner-link:focus-visible {
		outline-offset: -3px;
	}
	:global(.banner) {
		display: block;
		width: 100%;
		max-height: 160px;
		object-fit: cover;
	}
	/* 名前の段：アイコンの横に名前の列。アイコンは上端に置く */
	.profile {
		position: relative;
		display: flex;
		gap: 0.8rem;
		align-items: flex-start;
		padding: 0.8rem 1rem 0.4rem;
	}
	/* 表示名がアイコンの横で2行を超えるときは、名前の列をアイコンの下に回して横幅いっぱいに使う */
	.profile.stacked {
		flex-direction: column;
		gap: 0.5rem;
	}
	/* 名前の列がアイコン（72px）より低いときは、アイコンの高さの中で上下の真ん中に置く */
	.names {
		display: flex;
		flex-direction: column;
		justify-content: center;
		flex: 1 1 auto;
		min-width: 0;
		min-height: 72px;
		gap: 0.1rem;
	}
	.stacked .names {
		min-height: 0;
		width: 100%;
	}
	.names strong,
	.measure {
		font-size: 1.1rem;
		font-weight: 700;
		line-height: 1.4;
		overflow-wrap: anywhere;
	}
	.measure {
		position: absolute;
		top: 0;
		left: 0;
		visibility: hidden;
		pointer-events: none;
	}
	/* NIP-05：印は1行目の頭にそろえる（折り返しても上下の真ん中にしない） */
	.nip05 {
		display: inline-flex;
		align-items: flex-start;
		gap: 0.25em;
		max-width: 100%;
		font-size: 0.85rem;
		color: var(--muted);
		overflow-wrap: anywhere;
	}
	.nip05 > :global(svg) {
		margin-top: calc((1lh - 1em) / 2);
	}
	.nip05.ok {
		color: var(--accent);
	}
	.nip05.ng {
		color: var(--danger);
	}
	.nip05.ng .id {
		text-decoration: line-through;
	}
	.nip05 .id {
		min-width: 0;
	}
	/* ヘッダーのフォローボタン（小さめ） */
	.follow {
		font: inherit;
		font-size: 0.82rem;
		padding: 0.2rem 0.85rem;
		border-radius: 999px;
		border: 1px solid var(--accent);
		background: var(--accent);
		color: var(--on-accent);
		cursor: pointer;
		min-height: 32px;
	}
	.copy-npub {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		border-radius: 50%;
		border: none;
		background: none;
		color: var(--text);
		cursor: pointer;
	}
	.copy-npub:hover {
		background: var(--surface-2);
	}
	.copy-npub.done {
		color: var(--accent);
	}
	.follow.on {
		border-color: var(--border-strong);
		background: var(--surface);
		color: var(--text);
	}
	.follow:disabled {
		opacity: 0.5;
	}
	.follow-count {
		align-self: flex-start;
		margin-top: 0.2rem;
		padding: 0.1rem 0.2rem;
		margin-left: -0.2rem;
		font: inherit;
		font-size: 0.85rem;
		color: var(--text);
		background: none;
		border: none;
		border-radius: 6px;
		cursor: pointer;
		text-decoration: underline;
		text-decoration-color: var(--border-strong);
		text-underline-offset: 0.2em;
	}
	.follow-count:hover {
		color: var(--accent);
		text-decoration-color: var(--accent);
	}
	.follow-count b {
		font-variant-numeric: tabular-nums;
	}
	.follows-you {
		align-self: flex-start;
		margin-top: 0.15rem;
		font-size: 0.75rem;
		padding: 0.05rem 0.5rem;
		border-radius: 999px;
		background: var(--surface-2);
		color: var(--muted);
	}
	/* ミュート中の帯（名前の段の下） */
	.mute-band {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		margin: 0 1rem 0.5rem;
		padding: 0.3rem 0.4rem 0.3rem 0.7rem;
		border-radius: var(--r-s);
		background: var(--surface-2);
		color: var(--muted);
		font-size: 0.85rem;
	}
	.mute-band span {
		flex: 1;
	}
	.mute-band button {
		font: inherit;
		font-size: 0.8rem;
		padding: 0.15rem 0.75rem;
		min-height: 30px;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
	}
	/* 本文の下の1行：「もっと見る」と zap・その他 */
	.more-row {
		display: flex;
		align-items: center;
		gap: 0.1rem;
		padding: 0 0.6rem 0.4rem 0.5rem;
	}
	.details-toggle {
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
		margin-right: auto;
		font: inherit;
		font-size: 0.85rem;
		font-weight: 600;
		padding: 0.15rem 0.5rem;
		min-height: 32px;
		border: none;
		border-radius: 999px;
		background: none;
		color: var(--accent);
		cursor: pointer;
	}
	.details-toggle:hover {
		background: var(--surface-2);
	}
	/* ピン留め：「投稿」タブの一番上。下の投稿との間に区切りを入れる */
	.pinned {
		border-bottom: 6px solid var(--surface-2);
	}
	.pin-head {
		display: flex;
		align-items: center;
		gap: 0.3rem;
		margin: 0;
		padding: 0.5rem 1rem 0;
		font-size: 0.8rem;
		color: var(--muted);
		font-weight: 600;
	}
	.pinned > :global(.note:last-child) {
		border-bottom: none;
	}
	.searched {
		display: flex;
		align-items: flex-end;
		justify-content: flex-end;
		gap: 0.25rem;
		padding: 0 0.4rem 0.4rem 1rem;
	}
	.searched-note {
		flex: 1;
		margin: 0;
		color: var(--muted);
		font-size: 0.8rem;
		text-align: right;
		overflow-wrap: anywhere;
		align-self: center;
	}
	.searched-note[hidden] {
		display: none;
	}
	.searched-toggle {
		display: grid;
		place-items: center;
		flex: none;
		width: 44px;
		height: 44px;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: none;
		color: var(--muted);
		cursor: pointer;
	}
	.searched-toggle[aria-expanded='true'] {
		color: var(--accent);
	}
	.tl-note {
		margin: 0;
		padding: 0.5rem 1rem;
		color: var(--muted);
		font-size: 0.8rem;
		border-bottom: 1px solid var(--border);
	}
	.status-row {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.2rem;
		padding: 0 1rem 0.4rem;
		font-size: 1.05rem;
	}
	.status-row:empty {
		display: none;
	}
	.edit-status {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		font: inherit;
		font-size: 0.8rem;
		padding: 0.2rem 0.75rem;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		min-height: 30px;
	}
	.sub {
		color: var(--muted);
		font-size: 0.85rem;
		overflow-wrap: anywhere;
	}
	/* その他（枠なし。タイムラインの投稿のボタンと同じ大きさ） */
	.more {
		display: inline-grid;
		place-items: center;
		font: inherit;
		padding: 0.15rem 0.55rem;
		min-height: 32px;
		border-radius: 999px;
		border: 1px solid transparent;
		background: none;
		color: var(--muted);
		cursor: pointer;
	}
	.more:hover,
	.more[aria-expanded='true'] {
		background: var(--surface-2);
	}
	.relay-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.3rem;
	}
	.relay-row {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		width: 100%;
		font: inherit;
		font-size: 0.88rem;
		text-align: left;
		padding: 0.4rem 0.65rem;
		border-radius: var(--r-s);
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		min-height: 40px;
	}
	.relay-row:hover {
		background: var(--surface-2);
	}
	.relay-url {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.relay-mode {
		flex: none;
		font-size: 0.75rem;
		padding: 0.05rem 0.5rem;
		border-radius: 999px;
		background: var(--surface-2);
		color: var(--muted);
	}
	.sheet-note {
		margin: 0.5rem 0 0;
		color: var(--muted);
		font-size: 0.8rem;
		line-height: 1.6;
	}
	/* 古い形式のリレー（kind:3）の小見出し */
	.relay-sub {
		margin: 0.75rem 0 0.35rem;
		font-size: 0.8rem;
		font-weight: 700;
		color: var(--muted);
	}
	.sheet-link {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		margin-top: 0.6rem;
		font: inherit;
		font-size: 0.82rem;
		padding: 0.3rem 0.85rem;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		min-height: 34px;
	}
	.search {
		display: flex;
		gap: 0.5rem;
		padding: 0.5rem 1rem;
		border-top: 1px solid var(--border);
		border-bottom: 1px solid var(--border);
	}
	.search input {
		flex: 1;
		min-width: 0;
		font: inherit;
		padding: 0.4rem 0.7rem;
		border-radius: var(--r-s);
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
	}
	.search button {
		font: inherit;
		padding: 0.4rem 0.9rem;
		border-radius: var(--r-s);
		border: none;
		background: var(--accent);
		color: var(--on-accent);
		cursor: pointer;
	}
	.search .ghost {
		background: none;
		color: var(--text);
		border: 1px solid var(--border-strong);
	}
	/* 1行のまま横にスクロールする。続きがある側の端を薄くして、まだあることが分かるようにする
	   （スクロールに合わせたアニメーションで、端に着いたら薄くしない。全部入っていれば何も出ない） */
	.tabs {
		display: flex;
		overflow-x: auto;
		scroll-padding-inline: 24px;
		scrollbar-width: none;
		border-bottom: 1px solid var(--border);
	}
	.tabs::-webkit-scrollbar {
		display: none;
	}
	@supports (animation-timeline: scroll()) {
		.tabs {
			mask:
				linear-gradient(#000, #000) no-clip subtract,
				linear-gradient(to right, #000, transparent) 0 0 / var(--tab-fade-start) 100% no-repeat no-clip,
				linear-gradient(to right, transparent, #000) 100% 0 / var(--tab-fade-end) 100% no-repeat no-clip;
			/* 長さは書いておく（スクロールの幅に合わせて伸び縮みするので値は何でもよい）。省くと、ビルドのときの圧縮で
			   0s と書き出され、一番左にいるときも左の端が薄くなる */
			animation:
				tab-fade-start 1s linear both,
				tab-fade-end 1s linear both;
			animation-timeline: scroll(self inline);
			animation-range:
				0 24px,
				calc(100% - 24px) 100%;
		}
	}
	/* 上のアニメーションが使えないブラウザでは、背景の影で続きがあることを示す（端に着くと、文字と一緒に動く面が影を隠す） */
	@supports not (animation-timeline: scroll()) {
		.tabs {
			background:
				linear-gradient(to right, var(--surface) 30%, transparent) left / 2.5rem 100% no-repeat local,
				linear-gradient(to left, var(--surface) 30%, transparent) right / 2.5rem 100% no-repeat local,
				radial-gradient(farthest-side at 0 50%, rgb(0 0 0 / 0.3), transparent) left / 0.75rem 100% no-repeat scroll,
				radial-gradient(farthest-side at 100% 50%, rgb(0 0 0 / 0.3), transparent) right / 0.75rem 100% no-repeat scroll,
				var(--surface);
		}
	}
	@property --tab-fade-start {
		syntax: '<length>';
		inherits: false;
		initial-value: 0px;
	}
	@property --tab-fade-end {
		syntax: '<length>';
		inherits: false;
		initial-value: 0px;
	}
	@keyframes tab-fade-start {
		to {
			--tab-fade-start: 24px;
		}
	}
	@keyframes tab-fade-end {
		from {
			--tab-fade-end: 24px;
		}
	}
	.tabs button:focus-visible {
		outline-offset: -2px;
	}
	.tabs button {
		/* 余りがあれば文字の幅に合わせて分け、足りなければ縮めずに横へはみ出させる（列がスクロールする） */
		flex: 1 0 auto;
		white-space: nowrap;
		font: inherit;
		padding: 0.55rem 0.4rem;
		background: none;
		border: none;
		border-bottom: 2px solid transparent;
		color: var(--muted);
		cursor: pointer;
	}
	.tabs button[aria-selected='true'] {
		color: var(--text);
		font-weight: 600;
		border-bottom-color: var(--accent);
	}
	.msg {
		padding: 1rem;
		margin: 0;
		color: var(--muted);
	}
</style>
