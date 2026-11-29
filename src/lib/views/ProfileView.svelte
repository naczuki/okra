<script lang="ts">
	import Avatar from '../components/Avatar.svelte';
	import EmojiText from '../components/EmojiText.svelte';
	import FeedList from '../components/FeedList.svelte';
	import Note from '../components/Note.svelte';
	import { onDestroy } from 'svelte';
	import {
		displayName,
		eventCache,
		missingEvents,
		profileEvent,
		profiles,
		refreshProfile,
		requestEvent,
		requestProfile
	} from '../nostr/cache.svelte';
	import { isDeleted } from '../nostr/deletions.svelte';
	import { PIN_LIST_KIND, pinnedIdsOf, pinTagOf } from '../nostr/pinlist';
	import { myPins } from '../nostr/pins.svelte';
	import BookmarkList from '../components/BookmarkList.svelte';
	import { fetchLatest, fetchLatestEarly, readRelays, seenRelays } from '../nostr/client';
	import { Feed } from '../nostr/feed.svelte';
	import {
		profilePostFilters,
		profileMediaFilters,
		profileReactionFilters,
		userHomeFilters
	} from '../nostr/feeds.svelte';
	import { followState, loadFollowList } from '../nostr/follows.svelte';
	import { followsOf, isFollowing } from '../nostr/followlist';
	import { parseRelayList } from '../nostr/relays';
	import { session } from '../nostr/session.svelte';
	import { followUser, unfollowUser } from '../stores/follow';
	import { hasMedia, previewText } from '../nostr/content';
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
	import { showEventInfo } from '../stores/eventInfo.svelte';
	import { openView } from '../stores/nav.svelte';
	import type { RelayConfig } from '../nostr/types';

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
	const npub = $derived(npubOf(pubkey));
	// display_name と name が両方あって違うときは name も出す
	const handle = $derived.by(() => {
		const disp = profile?.display_name?.trim();
		const name = profile?.name?.trim();
		return disp && name && disp !== name ? name : undefined;
	});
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

	// その人の書き込みリレー（NIP-65）も使って投稿を探す
	let writeRelays: string[] = [];
	// その人の読み込みリレー（NIP-65）。「TL」タブは、その人が npub でログインしたときと同じくここから読む
	let theirReadRelays = $state.raw<string[]>([]);
	// その人のリレーリスト（NIP-65 kind:10002）そのものと、読み終えたか（「リレー」の一覧に出す）
	let relayListEvent = $state.raw<NostrEvent | undefined>();
	let relayListChecked = $state(false);
	const theirRelays = $derived<RelayConfig[]>(parseRelayList(relayListEvent));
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
	/** 何も出なかったときに出す、探した先の説明 */
	const searchedText = $derived.by(() => {
		if (!searched) return '';
		// 自分の読み込みリレーと重なるものは「自分の読み込みリレー」に含めて、名前を出さない
		const mine = new Set(readRelays().map(host));
		const list = searched.relays
			.map(host)
			.filter((r) => !mine.has(r))
			.join('、');
		if (searched.fromList) {
			return list
			? `このアカウントの書き込みリレー（${list}）と自分の読み込みリレーから取得しました`
			: 'このアカウントの書き込みリレーは自分の読み込みリレーと同じだったため、自分の読み込みリレーから取得しました';
		}
		return `このアカウントのリレーリスト（kind:10002）に書き込みリレーがないため、自分の読み込みリレー${
			list ? `と、イベントを受け取ったリレーヒント（${list}）` : 'だけ'
		}から取得しました`;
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

	/** bookmarks は自分のページだけ（Feed ではなく、自分のブックマークのリストを出す） */
	type Tab = 'notes' | 'media' | 'articles' | 'reactions' | 'tl' | 'bookmarks';
	const TABS: { id: Tab; label: string; feed: Feed; empty: string }[] = [
		{ id: 'notes', label: '投稿', feed, empty: '投稿がありません' },
		{ id: 'media', label: 'メディア', feed: media, empty: 'メディアがありません' },
		{ id: 'articles', label: '記事', feed: articles, empty: '記事がありません' },
		{ id: 'reactions', label: 'リアクション', feed: reactions, empty: 'リアクションがありません' },
		{ id: 'tl', label: 'TL', feed: userTl, empty: '投稿がありません' }
	];
	let tab = $state<Tab>('notes');
	const current = $derived(TABS.find((t) => t.id === tab) ?? TABS[0]);
	let relaysReady = $state(false);
	// 「投稿」以外のタブは、開いたときに読み込む（書き込みリレーが分かってから。「TL」はフォロー一覧も読んでから）。
	// 再読み込みで止めたタブも、次に開いたときにここで読み込む（「投稿」も含む）
	$effect(() => {
		if (relaysReady && (current.id !== 'tl' || contactsReady)) void current.feed.start();
	});

	/** 画面を閉じた（閉じたあとに読み込みを始めない） */
	let closed = false;
	onDestroy(() => (closed = true));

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
		const ev = await first;
		if (closed) return;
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
	/**
	 * ピン留めした投稿を探す先。ほかの人の投稿もピン留めできるので、作者は決めつけない
	 * （ヒントのリレー・この人の書き込みリレー。既定のリレーは requestEvent・スレッド画面が足す）
	 */
	function pinRelays(id: string): string[] {
		const hint = pinTagOf(pinList, id)?.[2];
		return hint?.startsWith('wss://') ? [hint, ...writeRelays] : writeRelays;
	}
	$effect(() => {
		for (const id of pinnedIds) requestEvent(id, pinRelays(id));
	});
	/** 出すもの（削除されたもの・見つからなかったものは出さない。取れるまでは「読み込み中」） */
	const pinnedShown = $derived(
		pinnedIds.flatMap((id): { id: string; event: NostrEvent | undefined }[] => {
			const e = eventCache.get(id);
			if (e) return isDeleted(e) ? [] : [{ id, event: e }];
			return missingEvents.has(id) ? [] : [{ id, event: undefined }];
		})
	);
	/** 2つ目からのピン留めのアイコンの説明（読み上げ・マウスを乗せたときの吹き出し）。本文は1行で40文字まで */
	function pinLabel(event: NostrEvent | undefined): string {
		if (!event) return 'ピン留めした投稿（読み込み中）を開く';
		const text = previewText(event);
		const excerpt = text.length > 40 ? `${text.slice(0, 40)}…` : text;
		return `${displayName(event.pubkey)}${excerpt ? `「${excerpt}」` : 'の投稿'}を開く`;
	}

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

	$effect(() => {
		let alive = true;
		void loadWriteRelays().finally(() => {
			if (!alive || closed) return;
			relaysReady = true;
			void feed.start();
			void loadContacts();
			void loadPins();
		});
		return () => {
			alive = false;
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
		await loadWriteRelays();
		if (closed) return;
		relaysReady = true;
		for (const t of TABS) t.feed.stop();
		const contactsLoaded = loadContacts();
		void loadPins();
		// 「TL」はフォロー一覧を読み直してから（フォローが変わっていれば新しい一覧で読む）
		if (current.id === 'tl') await contactsLoaded;
		if (closed) return;
		void current.feed.start();
		await Promise.all([refreshProfile(pubkey, writeRelays), status, contactsLoaded]);
	}

	// 個人ページ内検索（NIP-50、authors にこの人だけ）
	let query = $state('');
	let results = $state<NostrEvent[] | null>(null);
	let searching = $state(false);

	async function search(e: SubmitEvent) {
		e.preventDefault();
		if (!query.trim()) {
			results = null;
			return;
		}
		if (!(await confirmNsec('search', query))) return;
		searching = true;
		try {
			results = await searchNotes(query, [pubkey]);
		} catch (err) {
			toast(errorText(err), true);
		} finally {
			searching = false;
		}
	}

	// 「その他」：プロフィール（kind:0）の JSON・受け取ったリレーと、その人のリレー（kind:10002）
	const uid = $props.id();
	let moreOpen = $state(false);
	let moreButton = $state<HTMLElement>();
	let relaysOpen = $state(false);

	function showProfileJson() {
		const kind0 = profileEvent(pubkey);
		if (kind0) showEventInfo(kind0, 'プロフィール（kind:0）');
		else toast('プロフィール（kind:0）が見つかりませんでした', true);
	}

	function openRelay(url: string) {
		relaysOpen = false;
		openView({ type: 'relay', url });
	}

	function relayMode(r: RelayConfig): string {
		return r.read && r.write ? '読み込み・書き込み' : r.read ? '読み込みのみ' : '書き込みのみ';
	}

	async function copyNpub() {
		try {
			await navigator.clipboard.writeText(npub);
			toast('npub をコピーしました');
		} catch {
			toast('コピーできませんでした', true);
		}
	}
</script>

<ViewFrame title={displayName(pubkey)} onrefresh={refresh}>
	<div>
		{#if profile?.banner && !settings.dataSaver}
			<img class="banner" src={profile.banner} alt="" referrerpolicy="no-referrer" />
		{/if}
		<div class="profile">
			<Avatar {pubkey} size={72} />
			<div class="names">
				<strong><EmojiText text={displayName(pubkey)} emojis={profile?.emojis} sets={profile?.emojiSets} tappable /></strong>
				{#if handle}<span class="sub">@<EmojiText text={handle} emojis={profile?.emojis} sets={profile?.emojiSets} tappable /></span>{/if}
				{#if profile?.nip05}<span class="sub">{profile.nip05}</span>{/if}
				<button type="button" class="npub" onclick={copyNpub} title="コピー">{npub.slice(0, 16)}…</button>
				{#if followsMe}<span class="follows-you">フォローされています</span>{/if}
			</div>
			<div class="actions">
				{#if auth.pubkey && !isMe}
					<button
						type="button"
						class="follow"
						class:on={following}
						disabled={followState.busy || !session.ready}
						onclick={() => (following ? unfollowUser(pubkey) : followUser(pubkey))}
						>{following ? 'フォロー中' : 'フォロー'}</button
					>
					<ZapButton {pubkey} variant="pill" />
					<button
						type="button"
						class="mute"
						class:on={muted}
						disabled={muteState.busy}
						onclick={() => (muted ? unmuteUser(pubkey) : muteUser(pubkey))}
						>{muted ? 'ミュート解除' : 'ミュート'}</button
					>
				{/if}
				<button
					bind:this={moreButton}
					type="button"
					class="more"
					aria-label="その他"
					title="その他"
					aria-expanded={moreOpen}
					popovertarget="{uid}-more"><Icon name="more" /></button
				>
				<PopupMenu id="{uid}-more" anchor={moreButton} bind:open={moreOpen} label="その他">
					<MenuItem icon="relay" onclick={() => (relaysOpen = true)}>リレー</MenuItem>
					<MenuItem icon="code" onclick={showProfileJson}>JSON・リレー（kind:0）</MenuItem>
					<MenuItem icon="copy" onclick={copyNpub}>npub をコピー</MenuItem>
				</PopupMenu>
			</div>
		</div>
		<div class="status-row">
			<UserStatus {pubkey} always wrap />
			{#if isMe}
				<button type="button" class="edit-status" onclick={() => (statusEditorOpen = true)}>
					<Icon name={hasStatus ? 'pencil' : 'plus'} size="1.05em" />{hasStatus ? 'ステータスを編集' : 'ステータスを設定'}
				</button>
			{/if}
		</div>
		{#if muted}
			<p class="muted-note">ミュート中</p>
		{/if}
		{#if profile?.about || profile?.website}
			<ProfileAbout {profile} />
		{/if}

		<form class="search" onsubmit={search}>
			<input
				type="search"
				bind:value={query}
				placeholder="このアカウントから検索"
				aria-label="このアカウントから検索"
				enterkeyhint="search"
			/>
			<button type="submit" disabled={searching}>検索</button>
			{#if results}
				<button type="button" class="ghost" onclick={() => ((results = null), (query = ''))}>クリア</button>
			{/if}
		</form>

		<div class="tabs" role="tablist" aria-label="表示するもの">
			{#each TABS as t (t.id)}
				<button type="button" role="tab" aria-selected={tab === t.id} onclick={() => (tab = t.id)}>{t.label}</button>
			{/each}
			{#if isMe}
				<button type="button" role="tab" aria-selected={tab === 'bookmarks'} onclick={() => (tab = 'bookmarks')}
					>ブックマーク</button
				>
			{/if}
		</div>

		{#if tab === 'bookmarks' && isMe}
			<BookmarkList />
		{:else if results}
			{#if results.length === 0}
				<p class="msg">見つかりませんでした</p>
			{/if}
			{#each results as event (event.id)}
				<Note {event} />
			{/each}
		{:else}
			{@const shown = current.feed}
			{#if tab === 'notes' && pinnedShown.length > 0}
				{@const [firstPin, ...otherPins] = pinnedShown}
				<section class="pinned" aria-label="ピン留め">
					<h3><Icon name="pin" size="1em" /> ピン留め</h3>
					<!-- 1つ目（いちばん新しくピン留めしたもの）はふつうの投稿の形で出す -->
					{#if firstPin.event}
						<Note event={firstPin.event} />
					{:else}
						<p class="msg">ピン留めした投稿を読み込み中…</p>
					{/if}
					<!-- 2つ目からは場所を取らないよう、投稿した人のアイコンだけを並べる。押すとその投稿を開く -->
					{#if otherPins.length > 0}
						<ul class="pinned-more" aria-label="ほかのピン留め">
							{#each otherPins as p (p.id)}
								{@const label = pinLabel(p.event)}
								<li>
									<button
										type="button"
										aria-label={label}
										title={label}
										onclick={() => openView({ type: 'thread', id: p.id, relays: pinRelays(p.id) })}
									>
										{#if p.event}
											<Avatar pubkey={p.event.pubkey} seenIn={p.event.id} size={32} />
										{:else}
											<span class="pin-loading" aria-hidden="true"></span>
										{/if}
									</button>
								</li>
							{/each}
						</ul>
					{/if}
				</section>
			{/if}
			{#if tab === 'tl' && contactsReady}
				<p class="tl-note">
					{#if contacts}フォローしている{theirFollows.length}人と本人の投稿{:else}フォロー一覧（kind:3）を取得できないため、本人の投稿のみ{/if}を、{theirReadRelays.length
						? 'このアカウントの読み込みリレー'
						: 'このアカウントのリレーリストが見つからないため、自分の読み込みリレー'}から読んでいます
				</p>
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
				<!-- 何も出なかったとき、どこを探したか（リレーリストが見つからない人などで、理由を確かめられるように） -->
				<p class="searched">{searchedText}</p>
			{/if}
		{/if}
	</div>
</ViewFrame>

{#if isMe}
	<StatusEditor bind:open={statusEditorOpen} />
{/if}

<!-- プロフィール画面でも（どのタブでも）投稿ボタンを出す。押したときはホームと同じふつうの新規投稿
     （この人へのリプライ・メンションなどは入れない） -->
{#if auth.pubkey}
	<PostButton hidden={composer.open} label="投稿" layer={21} onclick={() => openNewPost()} />
{/if}

<Sheet bind:open={relaysOpen} title="{displayName(pubkey)} のリレー">
	{#if !relayListChecked}
		<p class="sheet-note">読み込み中…</p>
	{:else if !relayListEvent}
		<p class="sheet-note">リレーリスト（NIP-65 kind:10002）が見つかりませんでした。</p>
	{:else}
		{#if theirRelays.length === 0}
			<p class="sheet-note">リレーリスト（kind:10002）が空です。</p>
		{:else}
			<ul class="relay-list">
				{#each theirRelays as r (r.url)}
					<li>
						<button type="button" class="relay-row" onclick={() => openRelay(r.url)} title="このリレーのタイムラインを表示">
							<Icon name="relay" size="1.05em" />
							<span class="relay-url">{r.url}</span>
							<span class="relay-mode">{relayMode(r)}</span>
						</button>
					</li>
				{/each}
			</ul>
		{/if}
		<p class="sheet-note">
			リレーリスト（NIP-65 kind:10002）の一覧です。選択すると、該当リレーのタイムラインを表示します。
		</p>
		<button
			type="button"
			class="sheet-link"
			onclick={() => {
				relaysOpen = false;
				if (relayListEvent) showEventInfo(relayListEvent, 'リレーリスト（kind:10002）');
			}}><Icon name="code" size="1em" />JSON・リレー（kind:10002）</button
		>
	{/if}
</Sheet>

<style>
	.banner {
		display: block;
		width: 100%;
		max-height: 160px;
		object-fit: cover;
	}
	/* 名前の列が狭くなりすぎるときは、ボタン（フォロー・zap・ミュート）を次の行の右端に回す。
	   アイコンは上端に置く（名前が長くて何行にもなっても、アイコンは名前の横） */
	.profile {
		display: flex;
		flex-wrap: wrap;
		gap: 0.8rem;
		align-items: flex-start;
		padding: 0.8rem 1rem 0.4rem;
	}
	/* 名前の列がアイコン（72px）より低いときは、アイコンの高さの中で上下の真ん中に置く */
	.names {
		display: flex;
		flex-direction: column;
		justify-content: center;
		flex: 1 1 7rem;
		min-width: 0;
		min-height: 72px;
		gap: 0.1rem;
	}
	.actions {
		margin-left: auto;
		align-self: flex-start;
		flex: none;
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 0.4rem;
	}
	.follow {
		font: inherit;
		font-size: 0.85rem;
		padding: 0.3rem 0.9rem;
		border-radius: 999px;
		border: 1px solid var(--accent);
		background: var(--accent);
		color: var(--on-accent);
		cursor: pointer;
		min-height: 34px;
	}
	.follow.on {
		border-color: var(--border-strong);
		background: var(--surface);
		color: var(--text);
	}
	.follow:disabled {
		opacity: 0.5;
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
	/* ピン留め：「投稿」タブの一番上。下の投稿との間に区切りを入れる */
	.pinned {
		border-bottom: 6px solid var(--surface-2);
	}
	.pinned h3 {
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
	/* 2つ目からのピン留め：1つ目の投稿の下に、アイコンを横に並べる（入りきらなければ折り返す） */
	.pinned-more {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin: 0;
		padding: 0.6rem 1rem 0.7rem;
		list-style: none;
	}
	.pinned-more button {
		all: unset;
		display: inline-flex;
		border-radius: var(--avatar-radius);
		cursor: pointer;
	}
	.pinned-more button:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.pin-loading {
		width: 32px;
		height: 32px;
		border-radius: var(--avatar-radius);
		background: var(--surface-2);
	}
	.searched {
		margin: 0;
		padding: 0 1rem 1rem;
		color: var(--muted);
		font-size: 0.8rem;
		text-align: center;
		overflow-wrap: anywhere;
	}
	.tl-note {
		margin: 0;
		padding: 0.5rem 1rem;
		color: var(--muted);
		font-size: 0.8rem;
		border-bottom: 1px solid var(--border);
	}
	.mute {
		font: inherit;
		font-size: 0.85rem;
		padding: 0.3rem 0.9rem;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		min-height: 34px;
	}
	.mute.on {
		border-color: var(--danger);
		color: var(--danger);
	}
	.mute:disabled {
		opacity: 0.5;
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
	.muted-note {
		margin: 0;
		padding: 0.2rem 1rem 0.6rem;
		color: var(--muted);
		font-size: 0.85rem;
	}
	.names strong {
		font-size: 1.1rem;
		overflow-wrap: anywhere;
	}
	.sub {
		color: var(--muted);
		font-size: 0.85rem;
		overflow-wrap: anywhere;
	}
	.npub {
		all: unset;
		cursor: pointer;
		color: var(--muted);
		font-size: 0.8rem;
		font-family: ui-monospace, monospace;
	}
	.more {
		display: inline-grid;
		place-items: center;
		font: inherit;
		min-width: 34px;
		min-height: 34px;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
	}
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
		border-radius: 8px;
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
		border-radius: 10px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
	}
	.search button {
		font: inherit;
		padding: 0.4rem 0.9rem;
		border-radius: 10px;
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
	.tabs {
		display: flex;
		border-bottom: 1px solid var(--border);
	}
	.tabs button {
		/* 4つ並ぶので、文字数の違う見出しが狭い画面でも1行に収まるよう、文字の幅に合わせて分ける */
		flex: 1 1 auto;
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
