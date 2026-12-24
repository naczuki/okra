<script lang="ts">
	import RelayMark from '../components/RelayMark.svelte';
	import { markOf, relayStates } from '../nostr/relayStatus.svelte';
	import { confirmNsec } from '../stores/nsecGuard';
	import Icon from '../components/Icon.svelte';
	import { tick, untrack } from 'svelte';
	import { listedFollowSets } from '../nostr/followSets.svelte';
	import { addressOf, dTag, emojiTags, eventTitle } from '../nostr/tags';
	import EmojiImage from '../components/EmojiImage.svelte';
	import EmojiSetCard from '../components/EmojiSetCard.svelte';
	import Sheet from '../components/Sheet.svelte';
	import { channels, loadChannel } from '../nostr/channels.svelte';
	import { restartStartedFeeds } from '../nostr/feeds.svelte';
	import { decodePointer, npubOf } from '../nostr/nip19';
	import { normalizeRelayUrl, relayKey } from '../nostr/relays';
	import {
		ownDataRelays,
		removeFromEmojiList,
		session,
		setListPinned,
		updatePinnedChannels,
		updateRelayList,
		type PinnedChannel
	} from '../nostr/session.svelte';
	import type { RelayConfig } from '../nostr/types';
	import { auth, deviceOnlyNsec, login, logout } from '../stores/auth.svelte';
	import { relogin } from '../stores/readOnly';
	import LogoutKeyDialog from '../components/LogoutKeyDialog.svelte';
	import NsecCopyDialog from '../components/NsecCopyDialog.svelte';
	import { confirmAction } from '../stores/confirm.svelte';
	import { allTabs, moveTab, resetTabOrder, setTabVisible, tabOrderChanged, markIcon, tabPrefix, tabSpokenName } from '../stores/tabs.svelte';
	import { savedSearches } from '../nostr/savedSearches.svelte';
	import {
		DEFAULT_FALLBACK_RELAYS,
		DEFAULT_INDEX_RELAYS,
		DEFAULT_SEARCH_RELAYS,
		ANIMATION_MODES,
		settings,
		type QualityLevel
	} from '../stores/settings.svelte';
	import { reducedMotion } from '../stores/animation.svelte';
	import { errorText, openDefaultReactionPicker, toast } from '../stores/ui.svelte';
	import ReactionContent from '../components/ReactionContent.svelte';
	import ViewFrame from './ViewFrame.svelte';
	import Avatar from '../components/Avatar.svelte';
	import UserName from '../components/UserName.svelte';
	import { displayName, eventCache, requestEvent, requestProfile } from '../nostr/cache.svelte';
	import { isPrivateMute, mutedHashtags, mutedPubkeys, mutedThreads, mutedWords, muteState } from '../nostr/mutes.svelte';
	import { openView } from '../stores/nav.svelte';
	import { copyPeekLink, peekLink } from '../stores/okraLink';
	import { muteHashtag, muteWord, unmuteHashtag, unmuteThread, unmuteUser, unmuteWord } from '../stores/mute';
	import { describeOtherMuteTag, normalizeMuteValue } from '../nostr/mutelist';
	import { NIP96_PRESETS, type UploadProtocol } from '../nostr/uploadServers';
	import FontSettings from '../components/FontSettings.svelte';
	import type { Theme } from '../theme';
	import { t } from '../i18n';
	import { HOME_NOTIFICATION_GROUPS, NOTIFICATION_SCOPES, type HomeNotificationGroup } from '../nostr/notifications';

	let { section }: { section?: 'relays' } = $props();

	/** 秘密鍵がこの端末にしか無いときは、ログアウトの前に保存を確かめる（LogoutKeyDialog） */
	let logoutKeyOpen = $state(false);
	let logoutNsec = $state('');
	function onLogoutClick() {
		const nsec = deviceOnlyNsec();
		if (!nsec) return logout();
		logoutNsec = nsec;
		logoutKeyOpen = true;
	}
	/** 秘密鍵がこの端末にあるときは、いつでもコピーできる（NsecCopyDialog）。押したときに読み直す */
	let nsecCopyOpen = $state(false);
	let copyNsec = $state('');
	const hasDeviceKey = $derived(auth.method === 'local' && !!auth.pubkey && deviceOnlyNsec() !== null);
	function onNsecCopyClick() {
		const nsec = deviceOnlyNsec();
		if (!nsec) return;
		copyNsec = nsec;
		nsecCopyOpen = true;
	}
	let relaysSection = $state<HTMLDetailsElement>();

	/** 追加のリレー（検索・予備・プロフィール探索）の数。たたんだ見出しに出す */
	const extraRelayCount = $derived(
		new Set([...settings.searchRelays, ...settings.fallbackRelays, ...settings.indexRelays].map(relayKey)).size
	);

	// ---- 補助リレー（わかる人用モード）：自分のリレーリスト以外に、アプリを開いてから接続したリレー ----
	/** 並び：エラー → 再接続中 → 接続中 → 最近使ったもの */
	const rank = (url: string) => ['error', 'retry', 'ok'].indexOf(markOf(url) ?? '') >>> 0;
	const auxRelays = $derived.by(() => {
		const own = new Set(relayDraft.map((r) => relayKey(r.url)));
		const has = (list: string[], key: string) => list.some((u) => relayKey(u) === key);
		return Object.entries(relayStates)
			.filter(([key]) => !own.has(key))
			.map(([key, { url }]) => ({
				key,
				url,
				use: has(settings.searchRelays, key)
					? ('search' as const)
					: has(settings.indexRelays, key)
						? ('index' as const)
						: has(settings.fallbackRelays, key)
							? ('fallback' as const)
							: ('other' as const)
			}))
			.sort((a, b) => rank(a.url) - rank(b.url) || a.url.localeCompare(b.url));
	});

	/** 「ログイン方法：ブラウザの拡張機能」。わかる人用モードでは nostr-login の値も添える（extension・nostr-login） */
	function loginMethodText(method: string): string {
		const names: Record<string, string> = t.settings.loginMethodNames;
		const name = names[method] ?? t.settings.loginMethodUnknown;
		return t.settings.loginMethod(name, settings.expertMode ? method || undefined : undefined);
	}
	/** マウスなどで操作している端末か（ホイールの設定はそのときだけ出す） */
	const canHover = typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
	// 項目を指定して開かれたら（自分のリレー一覧の「リレーを設定」）、その項目を開いてそこまで送る
	$effect(() => {
		if (section !== 'relays' || !relaysSection) return;
		const el = relaysSection;
		untrack(() => setSectionOpen('relays', true));
		// 開いて中身が出てから送る（閉じたままだと下に余白が足りず、そこまで送れない）
		void tick().then(() => el.scrollIntoView({ block: 'start' }));
	});

	// ---- {t.settings.compress}（前に使っていた eHagaki の画面と同じ4段階・同じ名前） ----
	const qualityOptions: { value: QualityLevel; label: string }[] = [
		{ value: 'none', label: t.settings.qualityNone },
		{ value: 'high', label: t.settings.qualityHigh },
		{ value: 'medium', label: t.settings.qualityMedium },
		{ value: 'low', label: t.settings.qualityLow }
	];

	// ---- テーマ ----
	const themeOptions: { value: Theme; label: string; icon: 'monitor' | 'sun' | 'moon' }[] = [
		{ value: 'system', label: t.settings.themeSystem, icon: 'monitor' },
		{ value: 'light', label: t.settings.themeLight, icon: 'sun' },
		{ value: 'dark', label: t.settings.themeDark, icon: 'moon' }
	];

	// ---- {t.settings.upload} ----
	let uploadProtocol = $state<UploadProtocol>(untrack(() => settings.uploadServer.protocol));
	let uploadUrl = $state(untrack(() => settings.uploadServer.url));
	let uploadInvalid = $state(false);
	let uploadInput = $state<HTMLInputElement>();

	function saveUploadServer(e: SubmitEvent) {
		e.preventDefault();
		const url = uploadUrl.trim();
		let ok = false;
		try {
			ok = new URL(url).protocol === 'https:';
		} catch {
			ok = false;
		}
		if (!ok) {
			uploadInvalid = true;
			uploadInput?.focus();
			return;
		}
		uploadInvalid = false;
		uploadUrl = url;
		settings.uploadServer = { protocol: uploadProtocol, url };
		toast(t.settings.toastUploadSaved);
	}

	// ---- 項目の折りたたみ（開いている項目をこの端末に覚えておく） ----
	const openSections = $derived(new Set(settings.openSettingsSections));
	function setHomeNotificationGroup(group: HomeNotificationGroup, on: boolean) {
		const off = settings.homeNotificationsOff.filter((g) => g !== group);
		settings.homeNotificationsOff = on ? off : [...off, group];
	}

	function setSectionOpen(key: string, open: boolean) {
		if (openSections.has(key) === open) return;
		settings.openSettingsSections = open
			? [...settings.openSettingsSections, key]
			: settings.openSettingsSections.filter((k) => k !== key);
	}

	// ---- リレー設定 ----
	function relaysToText(list: string[]) {
		return list.join('\n');
	}
	function textToRelays(text: string): string[] {
		return [
			...new Set(
				text
					.split(/\s+/)
					.map((s) => s.trim())
					.filter((s) => /^wss?:\/\/[^\s]+$/.test(s))
			)
		];
	}
	let searchText = $state(relaysToText(settings.searchRelays));
	let fallbackText = $state(relaysToText(settings.fallbackRelays));
	let indexText = $state(relaysToText(settings.indexRelays));

	function saveRelays(e: SubmitEvent) {
		e.preventDefault();
		const search = textToRelays(searchText);
		settings.searchRelays = search.length ? search : DEFAULT_SEARCH_RELAYS;
		settings.fallbackRelays = textToRelays(fallbackText);
		settings.indexRelays = textToRelays(indexText);
		searchText = relaysToText(settings.searchRelays);
		fallbackText = relaysToText(settings.fallbackRelays);
		indexText = relaysToText(settings.indexRelays);
		toast(t.settings.toastRelaySettingsSaved);
	}

	function resetRelays() {
		searchText = relaysToText(DEFAULT_SEARCH_RELAYS);
		fallbackText = relaysToText(DEFAULT_FALLBACK_RELAYS);
		indexText = relaysToText(DEFAULT_INDEX_RELAYS);
	}

	// ---- チャンネルのピン留め（NIP-78 kind:30078 に保存して端末間で同期） ----
	let busy = $state(false);
	let channelInput = $state('');

	$effect(() => {
		for (const p of session.pinnedChannels) void loadChannel(p.id, p.relays);
		for (const id of session.publicChats) void loadChannel(id);
	});

	const pinnedIds = $derived(new Set(session.pinnedChannels.map((p) => p.id)));
	const candidates = $derived(session.publicChats.filter((id) => !pinnedIds.has(id)));

	async function change(fn: (cur: PinnedChannel[]) => PinnedChannel[], done: string) {
		busy = true;
		try {
			await updatePinnedChannels(fn);
			toast(done);
		} catch (e) {
			toast(errorText(e), true);
		} finally {
			busy = false;
		}
	}

	function pin(id: string, relays: string[] = []) {
		return change(
			(cur) => (cur.some((c) => c.id === id) ? cur : [...cur, { id, relays }]),
			t.settings.toastPinned
		);
	}

	function unpin(id: string) {
		return change((cur) => cur.filter((c) => c.id !== id), t.settings.toastUnpinned);
	}

	// ---- リストのピン留め（設定の「タブ」から足す・外す） ----
	const listCandidates = $derived(
		listedFollowSets(session.followSets).filter((e) => !session.pinnedLists.includes(dTag(e)))
	);
	let pinChoice = $state('');
	// 選んでいたものがピン留めされて候補から消えたら、先頭を選び直す
	$effect(() => {
		const keys = [...candidates.map((id) => `channel:${id}`), ...listCandidates.map((e) => `list:${dTag(e)}`)];
		if (!keys.includes(pinChoice)) pinChoice = keys[0] ?? '';
	});

	async function setList(d: string, on: boolean) {
		busy = true;
		try {
			await setListPinned(d, on);
			toast(on ? t.settings.toastPinned : t.settings.toastUnpinned);
		} catch (e) {
			toast(errorText(e), true);
		} finally {
			busy = false;
		}
	}

	/** ピン留めで増えたタブか */
	const pinnedKey = (key: string) => key.startsWith('channel:') || key.startsWith('list:') || key.startsWith('search:');

	function unpinTab(key: string) {
		if (key.startsWith('channel:')) return unpin(key.slice('channel:'.length));
		if (key.startsWith('list:')) return setList(key.slice('list:'.length), false);
		if (key.startsWith('search:')) return removeSearch(key.slice('search:'.length));
	}

	/** 検索を保存したタブを外す */
	async function removeSearch(id: string) {
		busy = true;
		try {
			await savedSearches.remove(id, ownDataRelays());
			toast(t.search.toastTabRemoved);
		} catch (e) {
			toast(errorText(e), true);
		} finally {
			busy = false;
		}
	}

	function pinChosen() {
		const key = pinChoice;
		if (key.startsWith('channel:')) {
			const id = key.slice('channel:'.length);
			return pin(id, channels.get(id)?.relays ?? []);
		}
		if (key.startsWith('list:')) return setList(key.slice('list:'.length), true);
	}

	async function addFromInput(e: SubmitEvent) {
		e.preventDefault();
		const raw = channelInput.trim();
		let id: string | undefined;
		let relays: string[] = [];
		if (/^[0-9a-f]{64}$/.test(raw)) id = raw;
		else {
			const p = decodePointer(raw);
			if (p?.type === 'event') {
				id = p.id;
				relays = p.relays;
			}
		}
		if (!id) {
			toast(t.settings.toastNeedChannelId, true);
			return;
		}
		const info = await loadChannel(id, relays);
		if (!info) {
			toast(t.settings.toastChannelNotFound, true);
			return;
		}
		await pin(id, relays.filter((r) => r.startsWith('wss://')));
		channelInput = '';
	}

	// ---- ミュート（NIP-51 kind:10000） ----
	// ---- 自分の絵文字リスト（kind:10030）：入れたセット（a タグ）と、1つずつ足した絵文字（emoji タグ） ----
	const emojiSetRefs = $derived(
		(session.emojiList?.tags ?? []).filter((tag) => tag[0] === 'a' && tag[1]?.startsWith('30030:')).map((tag) => tag[1])
	);
	const singleEmojis = $derived(session.emojiList ? emojiTags(session.emojiList) : []);
	const emojiSetOf = (address: string) => session.referencedEmojiSets.find((e) => addressOf(e) === address);
	let emojiListBusy = $state(false);
	/** 中身をシートで開いている絵文字セットのアドレス */
	let openedEmojiSet = $state<string | undefined>();
	let emojiSetSheetOpen = $state(false);
	const openedEmojiSetEvent = $derived(openedEmojiSet ? emojiSetOf(openedEmojiSet) : undefined);
	// 名前の行はボタン（押すと中身）なので、作った人は押せる名前（UserName）ではなく文字で出す。その名前を読み込む
	$effect(() => {
		for (const a of emojiSetRefs) requestProfile(a.split(':')[1]);
	});
	// シートの中で「リストから外す」を押したら閉じる（一覧からも消えるので）
	$effect(() => {
		if (emojiSetSheetOpen && openedEmojiSet && !emojiSetRefs.includes(openedEmojiSet)) emojiSetSheetOpen = false;
	});

	async function removeEmojiListItem(
		item: { type: 'a'; address: string } | { type: 'emoji'; shortcode: string },
		name: string
	) {
		emojiListBusy = true;
		try {
			await removeFromEmojiList(item);
			toast(t.settings.toastEmojiListRemoved(name));
		} catch (e) {
			toast(errorText(e), true);
		} finally {
			emojiListBusy = false;
		}
	}

	const mutedUserList = $derived([...mutedPubkeys]);
	const mutedThreadList = $derived([...mutedThreads]);
	const mutedHashtagList = $derived([...mutedHashtags]);
	const mutedWordList = $derived([...mutedWords]);
	let hashtagInput = $state('');
	let wordInput = $state('');
	/** ミュートの「このアプリで使わない N 件」の中身を開いているか */
	let showMuteOthers = $state(false);

	async function addMutedHashtag(e: SubmitEvent) {
		e.preventDefault();
		const tag = normalizeMuteValue('t', hashtagInput);
		if (!tag) return;
		if (/\s/.test(tag)) {
			toast(t.settings.toastHashtagSpace, true);
			return;
		}
		if (await muteHashtag(tag)) hashtagInput = '';
	}

	async function addMutedWord(e: SubmitEvent) {
		e.preventDefault();
		const word = normalizeMuteValue('word', wordInput);
		if (!word) return;
		if (await muteWord(word)) wordInput = '';
	}
	$effect(() => {
		for (const id of mutedThreadList) requestEvent(id);
	});
	function threadPreview(id: string): string {
		const e = eventCache.get(id);
		if (!e) return `${id.slice(0, 12)}…`;
		const text = e.content.replace(/\s+/g, ' ').trim();
		return text.length > 60 ? `${text.slice(0, 60)}…` : text || t.common.noText;
	}

	// ---- タブの表示・非表示（この端末だけ） ----
	const tabList = $derived(allTabs());
	/** 読み上げ用のタブの名前（ピン留めしたリストには「リスト」と添える） */
	const tabName = tabSpokenName;
	const hiddenTabs = $derived(new Set(settings.hiddenTabs));
	const shownCount = $derived(tabList.filter((t) => !hiddenTabs.has(t.key)).length);

	// ---- タブの並べ替え（つまみをドラッグ。つまみにフォーカスして ↑↓ でも） ----
	let tabListEl = $state<HTMLElement>();
	/** ドラッグしているタブ（何番目から何番目へ）と、指の動いた量 */
	let tabDrag = $state<{ from: number; to: number; dy: number; step: number } | null>(null);
	/** 読み上げ用（動かしたあとの位置） */
	let tabMoveNote = $state('');

	function startTabDrag(e: PointerEvent, from: number) {
		if (!tabListEl || e.button !== 0) return;
		e.preventDefault();
		const rows = [...tabListEl.querySelectorAll<HTMLElement>(':scope > li')];
		const rects = rows.map((r) => r.getBoundingClientRect());
		if (!rects[from]) return;
		const step = rects.length > 1 ? rects[1].top - rects[0].top : rects[from].height;
		const startY = e.clientY;
		tabDrag = { from, to: from, dy: 0, step };
		const move = (ev: PointerEvent) => {
			if (!tabDrag) return;
			const dy = ev.clientY - startY;
			const mid = rects[from].top + rects[from].height / 2 + dy;
			let to = 0;
			rects.forEach((r, k) => {
				if (k !== from && mid > r.top + r.height / 2) to++;
			});
			tabDrag = { ...tabDrag, dy, to };
		};
		const end = () => {
			removeEventListener('pointermove', move);
			removeEventListener('pointerup', end);
			removeEventListener('pointercancel', end);
			if (tabDrag && tabDrag.to !== tabDrag.from) moveTabTo(tabDrag.from, tabDrag.to);
			tabDrag = null;
		};
		addEventListener('pointermove', move);
		addEventListener('pointerup', end);
		addEventListener('pointercancel', end);
	}

	/** ドラッグ中、ほかの行をよける量 */
	function tabShift(i: number): number {
		if (!tabDrag) return 0;
		if (i === tabDrag.from) return tabDrag.dy;
		if (tabDrag.from < tabDrag.to && i > tabDrag.from && i <= tabDrag.to) return -tabDrag.step;
		if (tabDrag.from > tabDrag.to && i < tabDrag.from && i >= tabDrag.to) return tabDrag.step;
		return 0;
	}

	function moveTabTo(from: number, to: number) {
		const label = tabList[from] ? tabName(tabList[from]) : '';
		moveTab(from, to);
		tabMoveNote = t.settings.tabMoved(label, to + 1, tabList.length);
	}

	async function onTabGripKey(e: KeyboardEvent, i: number) {
		const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
		if (!d) return;
		e.preventDefault();
		const to = i + d;
		if (to < 0 || to >= tabList.length) return;
		moveTabTo(i, to);
		await tick();
		tabListEl?.querySelectorAll<HTMLElement>(':scope > li .grip')[to]?.focus();
	}

	// ---- {t.settings.relayList}の編集 ----
	const cloneRelays = (rs: RelayConfig[]) => rs.map((r) => ({ url: r.url, read: r.read, write: r.write }));
	let relayDraft = $state<RelayConfig[]>(cloneRelays(session.relays));
	let relaysEdited = $state(false);
	let relayInput = $state('');
	let savingRelays = $state(false);

	// 保存済みのリストが変わった（裏で最新になった）ときは、編集していなければ合わせる
	$effect(() => {
		const base = cloneRelays(session.relays);
		if (!untrack(() => relaysEdited)) relayDraft = base;
	});

	const draftRead = $derived(relayDraft.filter((r) => r.read).length);
	const draftWrite = $derived(relayDraft.filter((r) => r.write).length);

	async function addRelay(e: SubmitEvent) {
		e.preventDefault();
		const url = normalizeRelayUrl(relayInput);
		if (!url) {
			toast(t.settings.toastNeedWss, true);
			return;
		}
		if (relayDraft.some((r) => relayKey(r.url) === relayKey(url))) {
			toast(t.settings.toastRelayExists, true);
			return;
		}
		if (!(await confirmNsec('publish', url))) return;
		relayDraft.push({ url, read: true, write: true });
		relaysEdited = true;
		relayInput = '';
	}

	function removeRelay(i: number) {
		relayDraft.splice(i, 1);
		relaysEdited = true;
	}

	function revertRelays() {
		relayDraft = cloneRelays(session.relays);
		relaysEdited = false;
	}

	async function saveRelayList() {
		const next = relayDraft.filter((r) => r.read || r.write);
		const ok = await confirmAction({
			title: t.settings.confirmRelaysTitle,
			message: t.settings.confirmRelaysMessage(next.filter((r) => r.read).length, next.filter((r) => r.write).length, !session.relaysFromList),
			okLabel: t.settings.confirmRelaysOk
		});
		if (!ok) return;
		savingRelays = true;
		const before = JSON.stringify(session.relays);
		try {
			await updateRelayList(next);
			relayDraft = cloneRelays(session.relays);
			relaysEdited = false;
			restartStartedFeeds();
			toast(t.settings.toastRelayListSaved);
		} catch (err) {
			// ほかの端末で変わっていて読み込み直したときは、編集中の内容をそれに合わせる
			if (JSON.stringify(session.relays) !== before) {
				relayDraft = cloneRelays(session.relays);
				relaysEdited = false;
			}
			toast(errorText(err), true);
		} finally {
			savingRelays = false;
		}
	}

	/**
	 * 引っ張って更新：設定の画面には読み直すものが無いので、ページごと読み直す（ホームでブラウザの
	 * 「引っ張って更新」をしたのと同じ。PWA でアプリの新しい版を取り込むのに使う）。ホームに戻って開き直す
	 */
	function reloadApp(): Promise<never> {
		location.reload();
		// 読み直しが始まるまで丸を回しておく
		return new Promise(() => {});
	}
</script>

<ViewFrame title={t.settings.title} onrefresh={reloadApp}>
	<div class="settings">
		<details
			class="disclosure section"
			open={openSections.has('display')}
			ontoggle={(e) => setSectionOpen('display', e.currentTarget.open)}
		>
			<summary>{t.settings.display}</summary>
			<fieldset class="protocol">
				<legend>{t.settings.theme}</legend>
				{#each themeOptions as o (o.value)}
					<label class="radio"
						><input type="radio" name="theme" value={o.value} bind:group={settings.theme} />
						<Icon name={o.icon} size="1.1em" />{o.label}</label
					>
				{/each}
			</fieldset>
			<div class="anim">
				<label class="field-label" for="settings-animation">{t.settings.animation}</label>
				<select id="settings-animation" bind:value={settings.animation} aria-describedby="settings-animation-hint">
					{#each ANIMATION_MODES as m (m)}
						<option value={m}>{t.settings.animationOption[m]}</option>
					{/each}
				</select>
				<small id="settings-animation-hint"
					>{t.settings.animationHint}{t.settings.animationDevice(reducedMotion())}</small
				>
			</div>
			<label class="check">
				<input type="checkbox" bind:checked={settings.dataSaver} />
				<span>
					{t.settings.dataSaver}
					<small>{t.settings.dataSaverHint}</small>
				</span>
			</label>
			<label class="check sub">
				<input type="checkbox" bind:checked={settings.customEmojiInDataSaver} />
				<span>
					{t.settings.emojiInSaver}
					<small>{t.settings.emojiInSaverHint}</small>
				</span>
			</label>
			<label class="check">
				<input type="checkbox" bind:checked={settings.showStatus} />
				<span>
					{t.settings.showStatus}
					<small>{t.settings.showStatusHint1}<Icon name="status" size="1em" />{t.settings.showStatusHint2}<Icon name="music" size="1em" />{t.settings.showStatusHint3}</small>
				</span>
			</label>
			<label class="check sub">
				<input type="checkbox" bind:checked={settings.showStatusInDataSaver} disabled={!settings.showStatus} />
				<span>
					{t.settings.statusInSaver}
					<small>{t.settings.statusInSaverHint}</small>
				</span>
			</label>
			<label class="check">
				<input type="checkbox" bind:checked={settings.showBirthday} />
				<span>
					{t.settings.showBirthday}
					<small>{t.settings.showBirthdayHint1}<Icon name="cake" size="1em" />{t.settings.showBirthdayHint2}</small>
				</span>
			</label>
			<label class="check">
				<input type="checkbox" bind:checked={settings.channelInHome} />
				<span>
					{t.settings.channelInHome}
					<small>{t.settings.channelInHomeHint}</small>
				</span>
			</label>
			<label class="check">
				<input type="checkbox" bind:checked={settings.keepSearch} />
				<span>
					{t.settings.keepSearch}
					<small>{t.settings.keepSearchHint}</small>
				</span>
			</label>
			<label class="check">
				<input type="checkbox" bind:checked={settings.expertMode} />
				<span>
					{t.settings.expertMode}
					<small>{t.settings.expertModeHint}</small>
				</span>
			</label>
		</details>

		<details
			class="disclosure section"
			open={openSections.has('notifications')}
			ontoggle={(e) => setSectionOpen('notifications', e.currentTarget.open)}
		>
			<summary>{t.settings.notifications}</summary>
			<fieldset class="scope">
				<legend>{t.settings.notificationScope}</legend>
				{#each NOTIFICATION_SCOPES as scope (scope)}
					<label class="check">
						<input type="radio" name="notification-scope" value={scope} bind:group={settings.notificationScope} />
						<span>
							{t.settings.notificationScopeOption[scope]}
							{#if scope === 'fof'}<small>{t.settings.notificationScopeFofHint}</small>{/if}
						</span>
					</label>
				{/each}
			</fieldset>
			<label class="check sub">
				<input type="checkbox" bind:checked={settings.notificationZapAlways} disabled={settings.notificationScope === 'all'} />
				<span>{t.settings.notificationZapAlways}</span>
			</label>
			<label class="check">
				<input type="checkbox" bind:checked={settings.mixNotificationsInHome} />
				<span>
					{t.settings.homeNotifications}
					<small>{t.settings.homeNotificationsHint}</small>
				</span>
			</label>
			<div role="group" aria-label={t.settings.homeNotificationTypesLabel}>
				{#each HOME_NOTIFICATION_GROUPS as group (group)}
					<label class="check sub">
						<input
							type="checkbox"
							checked={!settings.homeNotificationsOff.includes(group)}
							disabled={!settings.mixNotificationsInHome}
							onchange={(e) => setHomeNotificationGroup(group, e.currentTarget.checked)}
						/>
						<span>{t.settings.homeNotificationGroup[group]}</span>
					</label>
				{/each}
			</div>
		</details>

		<details
			class="disclosure section"
			open={openSections.has('text')}
			ontoggle={(e) => setSectionOpen('text', e.currentTarget.open)}
		>
			<summary>{t.settings.text}</summary>
			{#if openSections.has('text')}<FontSettings />{/if}
		</details>

		<details
			class="disclosure section"
			open={openSections.has('tabs')}
			ontoggle={(e) => setSectionOpen('tabs', e.currentTarget.open)}
		>
			<summary>{t.settings.tabs}</summary>
			<p class="muted small">{t.settings.tabsHint}</p>
			<ul class="list tabs" bind:this={tabListEl}>
				{#each tabList as tab, i (tab.key)}
					{@const shown = !hiddenTabs.has(tab.key)}
					<li
						class:dragging={tabDrag?.from === i}
						class:shifting={tabDrag !== null}
						style:transform={tabShift(i) ? `translateY(${tabShift(i)}px)` : null}
					>
						<button
							type="button"
							class="grip"
							aria-label={t.settings.tabReorder(tabName(tab))}
							title={t.settings.tabReorderTip}
							onpointerdown={(e) => startTabDrag(e, i)}
							onkeydown={(e) => onTabGripKey(e, i)}><Icon name="grip" size={20} /></button
						>
						<label class="check">
							<input
								type="checkbox"
								checked={shown}
								disabled={shown && shownCount <= 1}
								onchange={(e) => setTabVisible(tab.key, e.currentTarget.checked)}
							/>
							<span
								>{#if tab.mark}<span class="mark"><Icon name={markIcon(tab.mark)} size="1em" /></span><span class="visually-hidden"
										>{tabPrefix(tab)}</span
									>{/if}{tab.label}</span
							>
						</label>
						{#if pinnedKey(tab.key)}
							<button
								type="button"
								class="unpin"
								disabled={busy}
								aria-label={tab.mark === 'search' ? t.settings.searchTabRemoveLabel(tab.label) : t.settings.tabUnpin(tabName(tab))}
								onclick={() => unpinTab(tab.key)}
								><Icon name="pin" size="1em" />{tab.mark === 'search' ? t.settings.searchTabRemove : t.settings.unpin}</button
							>
						{/if}
					</li>
				{/each}
			</ul>
			<p class="visually-hidden" aria-live="polite">{tabMoveNote}</p>
			{#if tabOrderChanged()}
				<button
					type="button"
					class="tab-reset"
					onclick={() => {
						resetTabOrder();
						tabMoveNote = t.settings.tabOrderReset;
					}}>{t.settings.tabOrderReset}</button
				>
			{/if}
			<!-- ピン留めしてタブを足す。ふだんはチャンネル・リストのタブのピンから。タブを隠しているときの入口 -->
			{#if auth.pubkey}
				<h3>{t.settings.pinAdd}</h3>
				<p class="muted small">{t.settings.pinAddHint}</p>
				{#if candidates.length > 0 || listCandidates.length > 0}
					<div class="row pin-add">
						<label class="pick">
							<span class="visually-hidden">{t.settings.pinPick}</span>
							<select bind:value={pinChoice}>
								{#if candidates.length > 0}
									<optgroup label={t.settings.pinGroupChannels}>
										{#each candidates as id (id)}
											<option value={`channel:${id}`}>#{channels.get(id)?.name ?? id.slice(0, 12) + '…'}</option>
										{/each}
									</optgroup>
								{/if}
								{#if listCandidates.length > 0}
									<optgroup label={t.settings.pinGroupLists}>
										{#each listCandidates as l (dTag(l))}
											<option value={`list:${dTag(l)}`}>{eventTitle(l)}</option>
										{/each}
									</optgroup>
								{/if}
							</select>
						</label>
						<button type="button" disabled={busy || !pinChoice} onclick={pinChosen}
							><Icon name="pin" size="1em" />{t.settings.pin}</button
						>
					</div>
				{:else}
					<p class="muted small">{t.settings.pinAddNone}</p>
				{/if}
				<form class="row" onsubmit={addFromInput}>
					<input
						type="text"
						bind:value={channelInput}
						placeholder={t.settings.pinPlaceholder}
						aria-label={t.settings.pinPlaceholder}
					/>
					<button type="submit" disabled={busy}>{t.settings.add}</button>
				</form>
				<p class="muted small">{t.settings.pinNip28Note}</p>
			{/if}
			<!-- ホイールはマウスなどで操作している端末（PC）だけ。スマホでは意味がないので出さない -->
			{#if canHover}
				<label class="check wheel">
					<input type="checkbox" bind:checked={settings.wheelSwitchTabs} />
					<span>
						{t.settings.wheelSwitchTabs}
						<small>{t.settings.wheelSwitchTabsHint}</small>
					</span>
				</label>
			{/if}
		</details>

		<details
			class="disclosure section"
			open={openSections.has('reaction')}
			ontoggle={(e) => setSectionOpen('reaction', e.currentTarget.open)}
		>
			<summary>{t.settings.reaction}</summary>
			{#if !auth.pubkey}
				<p class="muted">{t.settings.loginRequired}</p>
			{:else}
				<div class="row default-reaction">
					<span>{t.settings.defaultReaction}</span>
					<span class="current"
						><ReactionContent
							content={session.appSettings.defaultReaction.content}
							emojiUrl={session.appSettings.defaultReaction.emoji?.url}
						/></span
					>
					<button type="button" onclick={openDefaultReactionPicker}>{t.settings.change}</button>
				</div>
				<p class="muted small">
					{t.settings.defaultReactionHint1}<Icon name="plus" size="1em" />{t.settings.defaultReactionHint2}<Icon name="chevron-down" size="1em" />{t.settings.defaultReactionHint3}
				</p>
				<details
					class="disclosure mute-cat"
					open={openSections.has('emoji-list')}
					ontoggle={(e) => setSectionOpen('emoji-list', e.currentTarget.open)}
				>
					<summary
						>{t.settings.emojiList}<span class="count">（{emojiSetRefs.length + singleEmojis.length}）</span></summary
					>
					<ul class="list emoji-list">
						{#each emojiSetRefs as address (address)}
							{@const set = emojiSetOf(address)}
							{@const name = set ? eventTitle(set) : address.split(':').slice(2).join(':')}
							{@const author = address.split(':')[1]}
							<li>
								<span class="emoji-preview" aria-hidden="true">
									{#each set ? emojiTags(set).slice(0, 3) : [] as e (e.shortcode)}
										<EmojiImage shortcode={e.shortcode} url={e.url} />
									{/each}
								</span>
								{#if set}
									<button
										type="button"
										class="name open-set"
										aria-label={t.settings.emojiListOpenLabel(name)}
										onclick={() => {
											openedEmojiSet = address;
											emojiSetSheetOpen = true;
										}}
										><span class="open-set-text"
											>{name}<span class="sub"
												>{t.settings.emojiListSet(emojiTags(set).length)}・{displayName(author)}</span
											></span
										><Icon name="chevron-right" size="1.1em" /></button
									>
								{:else}
									<span class="name"
										>{name}<span class="sub">{t.settings.emojiListSetLoading}・<UserName pubkey={author} /></span></span
									>
								{/if}
								<button
									type="button"
									disabled={emojiListBusy}
									aria-label={t.settings.emojiListRemoveLabel(name)}
									onclick={() => removeEmojiListItem({ type: 'a', address }, name)}>{t.settings.emojiListRemove}</button
								>
							</li>
						{/each}
						{#each singleEmojis as e (e.shortcode)}
							<li>
								<span class="emoji-preview"><EmojiImage shortcode={e.shortcode} url={e.url} address={e.address} tappable /></span>
								<span class="name">:{e.shortcode}:<span class="sub">{t.settings.emojiListSingle}</span></span>
								<button
									type="button"
									disabled={emojiListBusy}
									aria-label={t.settings.emojiListRemoveLabel(`:${e.shortcode}:`)}
									onclick={() => removeEmojiListItem({ type: 'emoji', shortcode: e.shortcode }, `:${e.shortcode}:`)}
									>{t.settings.emojiListRemove}</button
								>
							</li>
						{:else}
							{#if emojiSetRefs.length === 0}
								<li class="muted">{t.settings.emojiListNone}</li>
							{/if}
						{/each}
					</ul>
				</details>
			{/if}
		</details>

		<details
			class="disclosure section"
			open={openSections.has('post')}
			ontoggle={(e) => setSectionOpen('post', e.currentTarget.open)}
		>
			<summary>{t.settings.post}</summary>
			<p class="muted small">{t.settings.postHint}</p>

			<label class="check">
				<input type="checkbox" bind:checked={settings.clientTag} />
				<span>
					{t.settings.clientTag}
					<small>{t.settings.clientTagHint}</small>
				</span>
			</label>

			<h3>{t.settings.compress}</h3>
			<p class="muted small">{t.settings.compressHint}</p>
			{#each [{ key: 'imageQuality', legend: t.settings.compressImage, hint: t.settings.compressImageHint }, { key: 'videoQuality', legend: t.settings.compressVideo, hint: t.settings.compressVideoHint }] as group (group.key)}
				<fieldset class="protocol" aria-describedby={group.hint ? `${group.key}-hint` : undefined}>
					<legend>{group.legend}</legend>
					{#each qualityOptions as o (o.value)}
						<label class="radio"
							><input
								type="radio"
								name={group.key}
								value={o.value}
								checked={settings[group.key as 'imageQuality' | 'videoQuality'] === o.value}
								onchange={() => (settings[group.key as 'imageQuality' | 'videoQuality'] = o.value)}
							/>
							{o.label}</label
						>
					{/each}
				</fieldset>
				{#if group.hint}<p id="{group.key}-hint" class="muted small">{group.hint}</p>{/if}
			{/each}

			<form class="upload" aria-labelledby="upload-heading" onsubmit={saveUploadServer} novalidate>
				<h3 id="upload-heading">{t.settings.upload}</h3>
				<p class="muted small">{t.settings.uploadHint}</p>
				<fieldset class="protocol">
					<legend>{t.settings.uploadProtocol}</legend>
					<label class="radio"
						><input type="radio" name="upload-protocol" value="nip96" bind:group={uploadProtocol} /> NIP-96</label
					>
					<label class="radio"
						><input type="radio" name="upload-protocol" value="blossom" bind:group={uploadProtocol} /> Blossom</label
					>
				</fieldset>
				<label for="upload-url" class="field-label"
					>{uploadProtocol === 'nip96' ? t.settings.uploadNip96Url : t.settings.uploadBlossomUrl}</label
				>
				<input
					bind:this={uploadInput}
					id="upload-url"
					name="upload-url"
					type="url"
					inputmode="url"
					autocomplete="off"
					autocorrect="off"
					autocapitalize="none"
					spellcheck="false"
					enterkeyhint="done"
					list={uploadProtocol === 'nip96' ? 'nip96-presets' : undefined}
					placeholder={uploadProtocol === 'nip96' ? NIP96_PRESETS[0].url : 'https://blossom.example.com'}
					aria-invalid={uploadInvalid ? 'true' : undefined}
					aria-describedby="upload-url-help"
					bind:value={uploadUrl}
					oninput={() => (uploadInvalid = false)}
				/>
				<datalist id="nip96-presets">
					{#each NIP96_PRESETS as p (p.url)}<option value={p.url}>{p.label}</option>{/each}
				</datalist>
				<p id="upload-url-help" class="small" class:error={uploadInvalid} class:muted={!uploadInvalid} aria-live="polite">
					{#if uploadInvalid}{t.settings.uploadInvalid}{:else if uploadProtocol === 'nip96'}{t.settings.uploadNip96Hint(NIP96_PRESETS.map((p) => p.label).join('・'))}{:else}{t.settings.uploadBlossomHint}{/if}
				</p>
				<div class="row">
					<button type="submit">{t.common.save}</button>
				</div>
				<p class="muted small">{t.settings.uploadCurrent(settings.uploadServer.protocol === 'nip96' ? 'NIP-96' : 'Blossom', settings.uploadServer.url)}</p>
			</form>
		</details>

		<details
			class="disclosure section"
			open={openSections.has('mute')}
			ontoggle={(e) => setSectionOpen('mute', e.currentTarget.open)}
		>
			<summary>{t.settings.mute}</summary>
			{#if !auth.pubkey}
				<p class="muted">{t.settings.loginRequired}</p>
			{:else}
				<p class="muted small">
					{t.settings.muteHint}
				</p>
				{#if muteState.privateError}
					<p class="error small">
						{t.settings.mutePrivateFailed(muteState.privateError)}
					</p>
				{/if}
				<details
					class="disclosure mute-cat"
					open={openSections.has('mute-users')}
					ontoggle={(e) => setSectionOpen('mute-users', e.currentTarget.open)}
				>
					<summary>{t.settings.muteUsers}<span class="count">（{mutedUserList.length}）</span></summary>
					<ul class="list">
						{#each mutedUserList as pk (pk)}
							<li>
								<Avatar pubkey={pk} size={24} link />
								<span class="name"><UserName pubkey={pk} full /></span>
								<span class="badge">{isPrivateMute('p', pk) ? t.settings.mutePrivate : t.settings.mutePublic}</span>
								<button type="button" disabled={muteState.busy} onclick={() => unmuteUser(pk)}>{t.settings.unmute}</button>
							</li>
						{:else}
							<li class="muted">{t.settings.muteUsersNone}</li>
						{/each}
					</ul>
				</details>
				<details
					class="disclosure mute-cat"
					open={openSections.has('mute-threads')}
					ontoggle={(e) => setSectionOpen('mute-threads', e.currentTarget.open)}
				>
					<summary>{t.settings.muteThreads}<span class="count">（{mutedThreadList.length}）</span></summary>
					<ul class="list">
						{#each mutedThreadList as id (id)}
							<li>
								<button type="button" class="link name" onclick={() => openView({ type: 'thread', id })}
									>{threadPreview(id)}</button
								>
								<span class="badge">{isPrivateMute('e', id) ? t.settings.mutePrivate : t.settings.mutePublic}</span>
								<button type="button" disabled={muteState.busy} onclick={() => unmuteThread(id)}>{t.settings.unmute}</button>
							</li>
						{:else}
							<li class="muted">{t.settings.muteThreadsNone}</li>
						{/each}
					</ul>
				</details>
				<details
					class="disclosure mute-cat"
					open={openSections.has('mute-hashtags')}
					ontoggle={(e) => setSectionOpen('mute-hashtags', e.currentTarget.open)}
				>
					<summary>{t.settings.muteHashtags}<span class="count">（{mutedHashtagList.length}）</span></summary>
					<ul class="list">
						{#each mutedHashtagList as tag (tag)}
							<li>
								<span class="name">#{tag}</span>
								<span class="badge">{isPrivateMute('t', tag) ? t.settings.mutePrivate : t.settings.mutePublic}</span>
								<button type="button" disabled={muteState.busy} onclick={() => unmuteHashtag(tag)}>{t.settings.unmute}</button>
							</li>
						{:else}
							<li class="muted">{t.settings.muteHashtagsNone}</li>
						{/each}
					</ul>
					<form class="row" onsubmit={addMutedHashtag}>
						<input type="text" bind:value={hashtagInput} placeholder={t.settings.hashtagPlaceholder} aria-label={t.settings.hashtagLabel} autocapitalize="off" />
						<button type="submit" disabled={muteState.busy || !hashtagInput.trim()}>{t.settings.add}</button>
					</form>
				</details>
				<details
					class="disclosure mute-cat"
					open={openSections.has('mute-words')}
					ontoggle={(e) => setSectionOpen('mute-words', e.currentTarget.open)}
				>
					<summary>{t.settings.muteWords}<span class="count">（{mutedWordList.length}）</span></summary>
					<ul class="list">
						{#each mutedWordList as word (word)}
							<li>
								<span class="name">{word}</span>
								<span class="badge">{isPrivateMute('word', word) ? t.settings.mutePrivate : t.settings.mutePublic}</span>
								<button type="button" disabled={muteState.busy} onclick={() => unmuteWord(word)}>{t.settings.unmute}</button>
							</li>
						{:else}
							<li class="muted">{t.settings.muteWordsNone}</li>
						{/each}
					</ul>
					<form class="row" onsubmit={addMutedWord}>
						<input type="text" bind:value={wordInput} placeholder={t.settings.wordPlaceholder} aria-label={t.settings.wordLabel} autocapitalize="off" />
						<button type="submit" disabled={muteState.busy || !wordInput.trim()}>{t.settings.add}</button>
					</form>
					<p class="muted small">{t.settings.muteWordsHint}</p>
				</details>
				{#if muteState.otherCount > 0}
					<p class="muted small">
						{t.settings.muteOthersBefore}<button
							type="button"
							class="inline-link"
							aria-expanded={showMuteOthers}
							aria-controls="mute-others"
							aria-label={t.settings.muteOthersLabel(muteState.otherCount)}
							onclick={() => (showMuteOthers = !showMuteOthers)}>{t.settings.muteOthersCount(muteState.otherCount)}</button
						>{t.settings.muteOthersAfter}
					</p>
					<!-- hidden 属性は .list の display: grid に負けるので、#if で出し入れする -->
					{#if showMuteOthers}
					<ul id="mute-others" class="list others">
						{#each muteState.others as item, i (i)}
							{@const d = describeOtherMuteTag(item.tag)}
							<li>
								<div class="other-body">
									<span class="other-kind">{d.kind}</span>
									{#each d.values.length ? d.values : [t.settings.muteOtherNoValue] as v, j (j)}
										<span class="other-value">{v}</span>
									{/each}
									{#if d.reason}<span class="muted small">{d.reason}</span>{/if}
								</div>
								<span class="badge">{item.private ? t.settings.mutePrivate : t.settings.mutePublic}</span>
							</li>
						{/each}
					</ul>
					{/if}
				{/if}
			{/if}
		</details>


			<!-- ログアウト中は、わかる人用モードのときだけ（中身が「ほかのリレー」だけになるので） -->
			{#if auth.pubkey || settings.expertMode}
			<details
				class="disclosure section"
				bind:this={relaysSection}
				open={openSections.has('relays')}
				ontoggle={(e) => setSectionOpen('relays', e.currentTarget.open)}
			>
				<summary>{t.settings.relays}</summary>
				{#if auth.pubkey && session.ready}
					<h3>{t.settings.relayList}</h3>
					<p class="muted small">
						{session.relaysFromList
							? t.settings.relayListSaved
							: t.settings.relayListFallback}
					</p>
					<ul class="list relay-list">
						{#each relayDraft as r, i (r.url)}
							<li>
								<span class="url">{#if settings.expertMode}<RelayMark url={r.url} />{/if}{r.url}</span>
								<span class="modes">
									<label><input type="checkbox" bind:checked={r.read} onchange={() => (relaysEdited = true)} /> {t.settings.relayRead}</label>
									<label><input type="checkbox" bind:checked={r.write} onchange={() => (relaysEdited = true)} /> {t.settings.relayWrite}</label>
									<button type="button" disabled={savingRelays} onclick={() => removeRelay(i)}>{t.settings.relayRemove}</button>
								</span>
							</li>
						{:else}
							<li class="muted">{t.settings.relaysNone}</li>
						{/each}
					</ul>
					<form class="row" onsubmit={addRelay}>
						<input type="text" bind:value={relayInput} placeholder="wss://…" aria-label={t.settings.relayAddLabel} inputmode="url" autocapitalize="off" />
						<button type="submit" disabled={savingRelays || !relayInput.trim()}>{t.settings.add}</button>
					</form>
					<div class="row">
						<button
							type="button"
							class="primary"
							disabled={savingRelays || !relaysEdited || draftRead === 0 || draftWrite === 0}
							onclick={saveRelayList}>{savingRelays ? t.common.saving : t.settings.relayListSave}</button
						>
						<button type="button" class="ghost" disabled={savingRelays || !relaysEdited} onclick={revertRelays}>{t.settings.revert}</button>
					</div>
					<p class="muted small">
						{t.settings.relayCount(draftRead, draftWrite)}{#if draftRead === 0 || draftWrite === 0}{t.settings.relayNeedBoth}{/if}{#if draftRead > 4 || draftWrite > 4}{t.settings.relayTooMany}{/if}{t.settings.relaySaveNote}
					</p>
				{/if}
				<!-- 検索・探しに行く・見つからないときのリレーは、わかる人用モードのときだけ。
				     自分のリレーリストはいつも開いたまま、わかる人用の2つの区画だけたためる（開いた状態はこの端末に覚えておく） -->
				{#if settings.expertMode}
				<details
					class="disclosure mute-cat relay-cat"
					open={openSections.has('relays-extra')}
					ontoggle={(e) => setSectionOpen('relays-extra', e.currentTarget.open)}
				>
					<summary
						><span class="cat-title">{t.settings.otherRelays}<span class="count">（{extraRelayCount}）</span></span><span
							class="cat-sub">{t.settings.otherRelaysSub}</span
						></summary
					>
				<form class="relays" onsubmit={saveRelays}>
					<label>
						{t.settings.searchRelays}
						<textarea rows="3" bind:value={searchText}></textarea>
					</label>
					<label>
						{t.settings.fallbackRelays}
						<textarea rows="3" bind:value={fallbackText}></textarea>
					</label>
					<label>
						{t.settings.indexRelays}
						<textarea rows="2" bind:value={indexText}></textarea>
					</label>
					<div class="row">
						<button type="submit">{t.common.save}</button>
						<button type="button" class="ghost" onclick={resetRelays}>{t.settings.resetRelays}</button>
					</div>
					<p class="muted small">{t.settings.fallbackRelaysNote}</p>
				</form>
				</details>
				<!-- 補助リレー：自分のリレーリストと分けて、読み取り専用。行からそのリレーの画面（タイムラインと NIP-11）へ -->
				<details
					class="disclosure mute-cat relay-cat"
					open={openSections.has('relays-aux')}
					ontoggle={(e) => setSectionOpen('relays-aux', e.currentTarget.open)}
				>
					<summary
						><span class="cat-title">{t.settings.auxRelays}<span class="count">（{auxRelays.length}）</span></span><span
							class="cat-sub">{t.settings.auxRelaysSub}</span
						></summary
					>
				<p class="muted small">{t.settings.auxRelaysNote}</p>
				<ul class="muted small aux-uses">
					{#each t.settings.auxRelaysUses as use (use)}<li>{use}</li>{/each}
				</ul>
				<p class="muted small">{t.settings.auxRelaysLegend}</p>
				<ul class="list aux-relays">
					{#each auxRelays as r (r.key)}
						<li>
							<button
								type="button"
								class="aux"
								class:recent={!markOf(r.url)}
								onclick={() => openView({ type: 'relay', url: r.url })}
							>
								<span class="url"><RelayMark url={r.url} />{r.url}</span>
								<span class="use">{t.settings.auxRelayUse[r.use]}</span>
							</button>
						</li>
					{:else}
						<li class="muted">{t.settings.auxRelaysNone}</li>
					{/each}
				</ul>
				</details>
				{/if}
			</details>
			{/if}

			<details
				class="disclosure section"
				open={openSections.has('account')}
				ontoggle={(e) => setSectionOpen('account', e.currentTarget.open)}
			>
				<summary>{t.settings.account}</summary>
				{#if auth.pubkey}
					<p class="npub">{npubOf(auth.pubkey)}</p>
					{#if auth.method === 'readOnly'}
						<p class="muted small">{loginMethodText('readOnly')}</p>
						<p class="small">{t.readOnly.settingsNote}</p>
						<button type="button" onclick={relogin}>{t.readOnly.relogin}</button>
					{:else}
						<p class="muted small">{loginMethodText(auth.method)}</p>
						{#if t.settings.nsecElsewhere[auth.method]}
							<p class="muted small">{t.settings.nsecElsewhere[auth.method]}</p>
						{/if}
					{/if}
					<div class="account-actions">
						{#if hasDeviceKey}
							<button type="button" class="nsec-copy" onclick={onNsecCopyClick}
								><Icon name="key" size="1.1em" />{t.settings.nsecCopy}</button
							>
						{/if}
						<button type="button" onclick={onLogoutClick}>{t.settings.logout}</button>
					</div>
					<NsecCopyDialog bind:open={nsecCopyOpen} nsec={copyNsec} />
					<LogoutKeyDialog bind:open={logoutKeyOpen} nsec={logoutNsec} onlogout={logout} />
				{:else}
					<button type="button" onclick={login}>{t.nav.login}</button>
				{/if}
			</details>

			<!-- ご新規さんに送るリンク（ログインせずにのぞける画面 /nozoku）。設定の項目とは区切って、バージョンの上に小さく置く（12-07） -->
			<section class="introduce" aria-labelledby="introduce-heading">
				<h3 id="introduce-heading">{t.settings.introduce}</h3>
				<p class="muted small">{t.settings.introduceNote}</p>
				<p class="introduce-url">{peekLink()}</p>
				<div class="account-actions">
					<button type="button" onclick={copyPeekLink}>{t.peek.copyLink}</button>
					<button type="button" onclick={() => openView({ type: 'peek' })}>{t.peek.openPeek}</button>
				</div>
			</section>

			<p class="version">
				v.{__APP_VERSION__}{#if __APP_COMMIT__}（<a
						href="https://github.com/naczuki/okra/commit/{__APP_COMMIT__}"
						target="_blank"
						rel="noopener noreferrer"
						aria-label={t.settings.commitLink(__APP_COMMIT__)}>{__APP_COMMIT__}</a
					>）{/if}
			</p>
		</div>
	</ViewFrame>
<Sheet bind:open={emojiSetSheetOpen} title={openedEmojiSetEvent ? eventTitle(openedEmojiSetEvent) : ''}>
	{#if openedEmojiSetEvent}
		<div class="emoji-set-sheet"><EmojiSetCard event={openedEmojiSetEvent} showAll /></div>
	{/if}
</Sheet>

	<style>
		.settings {
			padding: 0 1rem 4rem;
			max-width: 100%;
			overflow-wrap: anywhere;
		}
		.settings :global(*) {
			min-width: 0;
			max-width: 100%;
		}
		.section {
			border-bottom: 1px solid var(--border);
		}
		.section[open] {
			padding-bottom: 1rem;
		}
		.section > summary {
			padding: 0.9rem 0;
			min-height: 44px;
			font-weight: 700;
		}
		.section[open] > summary {
			padding-bottom: 0.5rem;
		}
		/* ミュートのカテゴリ（ユーザー・スレッドなど）。開いた状態はほかの項目と同じくこの端末に覚えておく */
		.mute-cat > summary {
			min-height: 40px;
			font-size: 0.9rem;
			font-weight: 700;
		}
		.mute-cat > summary .count {
			color: var(--muted);
			font-weight: 400;
		}
		/* リレーの区画：見出しの下に、設定か状態かが分かる小さい説明を出す */
		.relay-cat > summary {
			flex-wrap: wrap;
			padding: 0.35rem 0;
			min-height: 44px;
		}
		.relay-cat > summary .cat-title {
			flex: 1 1 auto;
		}
		.relay-cat > summary .cat-sub {
			flex-basis: 100%;
			padding-left: 1.3rem;
			color: var(--muted);
			font-size: 0.8rem;
			font-weight: 400;
		}
		.relay-cat > :not(summary) {
			margin-left: 1.3rem;
		}
		.mute-cat > .list {
			margin: 0.1rem 0 0.6rem 1.3rem;
		}
		h3 {
			margin: 0.8rem 0 0.4rem;
			font-size: 0.9rem;
		}
		.check {
			display: flex;
			gap: 0.6rem;
			align-items: flex-start;
			margin: 0.5rem 0;
		}
		.upload {
			margin-top: 0.8rem;
		}
		.protocol {
			border: none;
			margin: 0.4rem 0;
			padding: 0;
			display: flex;
			flex-wrap: wrap;
			gap: 0.25rem 1.2rem;
		}
.scope {
			border: none;
			margin: 0.5rem 0 0;
			padding: 0;
		}
		.scope legend {
			padding: 0;
			margin-bottom: 0.1rem;
			font-size: 0.85rem;
		}
		.scope .check {
			margin: 0.2rem 0;
		}
				.protocol legend {
			padding: 0;
			margin-bottom: 0.2rem;
			font-size: 0.85rem;
		}
		.radio {
			display: inline-flex;
			align-items: center;
			gap: 0.35rem;
			min-height: 44px;
		}
		.radio input {
			width: 1.1rem;
			height: 1.1rem;
			accent-color: var(--accent);
		}
		.field-label {
			display: block;
			font-size: 0.85rem;
			margin: 0.3rem 0 0.25rem;
		}
		.upload input[aria-invalid='true'] {
			border-color: var(--danger);
		}
		.check input {
			/* 説明が長い項目でもチェックボックスが縮まないように */
			flex: none;
			margin-top: 0.3rem;
			width: 1.1rem;
			height: 1.1rem;
			accent-color: var(--accent);
		}
		.check small {
			display: block;
			color: var(--muted);
			font-size: 0.8rem;
		}
		.muted {
			color: var(--muted);
		}
		.small {
			font-size: 0.8rem;
			overflow-wrap: anywhere;
		}
		.aux-uses {
			margin: 0.25rem 0;
			padding-left: 1.25rem;
		}
		.aux-uses li + li {
			margin-top: 0.15rem;
		}
		.list {
			list-style: none;
			margin: 0.5rem 0;
			padding: 0;
			display: grid;
			gap: 0.35rem;
		}
		.list li {
			display: flex;
			align-items: center;
			gap: 0.35rem;
		}
		.name {
			flex: 1;
			min-width: 0;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
		.row {
			display: flex;
			flex-wrap: wrap;
			gap: 0.5rem;
			margin-top: 0.5rem;
		}
		.row input {
			flex: 1;
			min-width: 0;
		}
		input[type='text'],
		input[type='url'],
		textarea {
			font: inherit;
			font-size: 0.9rem;
			padding: 0.4rem 0.6rem;
			border-radius: var(--r-s);
			border: 1px solid var(--border-strong);
			background: var(--surface);
			color: var(--text);
			width: 100%;
			box-sizing: border-box;
		}
		textarea {
			font-family: ui-monospace, monospace;
			resize: vertical;
		}
		.relays {
			display: grid;
			gap: 0.6rem;
		}
		.relays label {
			display: grid;
			gap: 0.2rem;
			font-size: 0.85rem;
		}
		button {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			gap: 0.25rem;
			font: inherit;
			padding: 0.35rem 0.8rem;
			border-radius: var(--r-s);
			border: 1px solid var(--border-strong);
			background: var(--surface);
			color: var(--text);
			cursor: pointer;
			min-height: 36px;
		}
		button:disabled {
			opacity: 0.45;
			cursor: default;
		}
		.ghost {
			border-color: transparent;
		}
		.primary {
			background: var(--accent);
			border-color: var(--accent);
			color: var(--on-accent);
			font-weight: 600;
		}
		.check.sub {
			margin-left: 1.7rem;
		}
		.tabs .check {
			margin: 0;
			align-items: center;
			flex: 1;
			min-width: 0;
		}
		.tabs li {
			padding: 0.15rem 0.3rem 0.15rem 0.1rem;
			border: 1px solid var(--border);
			border-radius: var(--r-s);
			background: var(--surface);
		}
		.tabs li.shifting {
			transition: transform 0.15s ease;
		}
		.tabs li.dragging {
			position: relative;
			z-index: 1;
			transition: none;
			box-shadow: 0 4px 14px rgb(0 0 0 / 0.2);
		}
		@media (prefers-reduced-motion: reduce) {
			.tabs li.shifting {
				transition: none;
			}
		}
		/* 左手の親指でも届くように左に置く */
		.tabs .grip {
			display: inline-grid;
			place-items: center;
			width: 2.2rem;
			height: 2.2rem;
			flex: none;
			padding: 0;
			border: none;
			border-radius: var(--r-s);
			background: none;
			color: var(--muted);
			cursor: grab;
			/* 指でドラッグしたときに画面がスクロールしないように */
			touch-action: none;
		}
		.tabs .grip:hover {
			background: var(--surface-2);
			color: var(--text);
		}
		/* ピン留めで増えたタブを外す（アイコンと文字） */
		.tabs .unpin {
			flex: none;
			font-size: 0.8rem;
			padding: 0.15rem 0.65rem;
			min-height: 32px;
			border-radius: 999px;
		}
		.pin-add {
			align-items: center;
		}
		.pick {
			flex: 1;
			min-width: 0;
			display: flex;
		}
		.anim {
			margin: 0.5rem 0 0.8rem;
		}
		.anim .field-label {
			font-size: inherit;
		}
		.anim select {
			display: block;
			max-width: 100%;
			min-height: 36px;
			font: inherit;
			font-size: 0.9rem;
			padding: 0.35rem 0.5rem;
			border-radius: var(--r-s);
			border: 1px solid var(--border-strong);
			background: var(--surface);
			color: var(--text);
		}
		.anim small {
			display: block;
			margin-top: 0.3rem;
			color: var(--muted);
			font-size: 0.8rem;
		}
		.pick select {
			flex: 1;
			min-width: 0;
			font: inherit;
			font-size: 0.9rem;
			padding: 0.4rem 0.5rem;
			border-radius: var(--r-s);
			border: 1px solid var(--border-strong);
			background: var(--surface);
			color: var(--text);
		}
		.tabs li.dragging .grip {
			cursor: grabbing;
		}
		.tab-reset {
			all: unset;
			cursor: pointer;
			color: var(--link);
			font-size: 0.9rem;
			text-decoration: underline;
			text-underline-offset: 2px;
		}
		.tab-reset:focus-visible {
			outline: 2px solid var(--accent);
			outline-offset: 2px;
			border-radius: 4px;
		}
		.tabs .check input {
			margin-top: 0;
		}
		.check.wheel {
			margin-top: 0.8em;
		}
		.relay-list li {
			display: grid;
			gap: 0.2rem;
			padding: 0.4rem 0;
			border-bottom: 1px solid var(--border);
		}
		.relay-list .url,
		.aux-relays .url {
			display: flex;
			align-items: center;
			gap: 0.4rem;
			font-family: ui-monospace, monospace;
			font-size: 0.85rem;
			overflow-wrap: anywhere;
		}
		.aux-relays li {
			border-bottom: 1px solid var(--border);
		}
		.aux {
			display: grid;
			justify-items: start;
			justify-content: start;
			gap: 0.15rem;
			width: 100%;
			min-height: 44px;
			padding: 0.4rem 0;
			font: inherit;
			text-align: left;
			background: none;
			border: 0;
			color: var(--text);
			cursor: pointer;
		}
		.aux:hover {
			background: var(--surface-2);
		}
		/* 最近使ったもの（いまは接続していない）は薄く。文字は muted の色で、コントラストは保つ */
		.aux.recent .url {
			color: var(--muted);
		}
		.aux .use {
			font-size: 0.78rem;
			color: var(--muted);
		}
		.relay-list .modes {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: 0.75rem;
			font-size: 0.85rem;
		}
		.relay-list .modes label {
			display: inline-flex;
			align-items: center;
			gap: 0.25rem;
		}
		.relay-list .modes button {
			margin-left: auto;
			min-height: 32px;
			padding: 0.2rem 0.7rem;
		}
		.default-reaction {
			align-items: center;
		}
		.default-reaction .current {
			font-size: 1.4rem;
			margin-left: auto;
		}
		.default-reaction .current :global(.custom-emoji) {
			height: 1.6rem;
		}
		.error {
			color: var(--danger);
		}
		/* 自分の絵文字リスト：左に絵文字（セットは最初の3つ）、名前の下に種類と数を小さく */
		.emoji-list .emoji-preview {
			flex: none;
			display: inline-flex;
			gap: 2px;
			min-width: 1.6rem;
		}
		.emoji-list .emoji-preview :global(.custom-emoji) {
			height: 1.4rem;
			width: auto;
			max-width: 2.8rem;
		}
		.emoji-list .name {
			white-space: normal;
			overflow-wrap: anywhere;
		}
		/* セットの名前のところ（押すとシートで中身を見る）。右に › */
		.emoji-list .open-set {
			display: flex;
			align-items: center;
			gap: 0.3rem;
			min-height: 44px;
			padding: 0 0.25rem;
			margin: 0;
			font: inherit;
			color: inherit;
			text-align: left;
			background: none;
			border: 0;
			border-radius: var(--r-s);
			cursor: pointer;
		}
		.emoji-list .open-set:hover {
			background: var(--surface-2);
		}
		.emoji-list .open-set:focus-visible {
			outline: 2px solid var(--accent);
			outline-offset: 2px;
		}
		.emoji-list .open-set :global(svg) {
			flex: none;
			color: var(--muted);
		}
		.emoji-list .open-set-text {
			flex: 1;
			min-width: 0;
		}
		.emoji-list .sub {
			display: block;
			font-size: 0.78rem;
			color: var(--muted);
		}
		.badge {
			flex: none;
			font-size: 0.75rem;
			padding: 0.05rem 0.5rem;
			border-radius: 999px;
			border: 1px solid var(--border);
			color: var(--muted);
		}
		/* 文の中の「1 件」。押すと使わない項目の中身を開く */
		.inline-link {
			all: unset;
			cursor: pointer;
			color: var(--link);
			text-decoration: underline;
			text-underline-offset: 2px;
			padding: 0 0.15em;
			border-radius: 3px;
		}
		.inline-link:focus-visible {
			outline: 2px solid var(--accent);
			outline-offset: 2px;
		}
		.others li {
			align-items: flex-start;
			padding: 0.35rem 0;
			border-bottom: 1px solid var(--border);
		}
		.other-body {
			flex: 1;
			min-width: 0;
			display: grid;
			gap: 0.1rem;
		}
		.other-kind {
			font-weight: 700;
			font-size: 0.85rem;
		}
		.other-value {
			font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
			font-size: 0.8rem;
			overflow-wrap: anywhere;
		}
		.link {
			all: unset;
			cursor: pointer;
			font-size: 0.9rem;
		}
		.link:focus-visible {
			outline: 2px solid var(--accent);
			outline-offset: 2px;
		}
		.link:hover {
			text-decoration: underline;
		}
		/* okra を紹介する：設定の項目とは線で区切る */
		.introduce {
			margin-top: 2rem;
			padding-top: 1rem;
			border-top: 1px solid var(--border);
		}
		.introduce h3 {
			margin: 0 0 0.25rem;
			font-size: var(--fs-s);
		}
		.introduce-url {
			margin: 0.4rem 0;
			font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
			font-size: var(--fs-xs);
			overflow-wrap: anywhere;
		}
		/* 一番下のバージョン。目立たないよう説明文と同じ薄い色・小さめ */
		.version {
			margin: 1.5rem 0 0;
			color: var(--muted);
			font-size: var(--fs-xs);
			font-variant-numeric: tabular-nums;
		}
		.version a {
			color: inherit;
			font-family: ui-monospace, monospace;
			text-underline-offset: 2px;
		}
		.version a:focus-visible {
			outline: 2px solid var(--accent);
			outline-offset: 2px;
		}
		.account-actions {
			display: flex;
			flex-wrap: wrap;
			gap: 0.5rem;
		}
		.nsec-copy {
			display: inline-flex;
			align-items: center;
			gap: 0.4rem;
		}
		.npub {
			font-family: ui-monospace, monospace;
			font-size: 0.8rem;
			overflow-wrap: anywhere;
		}
		/* ピン留めしたリストの印（タブの見出しと同じ） */
	.tabs .mark {
		display: inline-block;
		vertical-align: -0.125em;
		margin-right: 0.2em;
	}
</style>
