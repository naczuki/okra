<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import Avatar from '../components/Avatar.svelte';
	import Note from '../components/Note.svelte';
	import ProfileResult from '../components/ProfileResult.svelte';
	import FeedList from '../components/FeedList.svelte';
	import ProfileCard from '../components/ProfileCard.svelte';
	import { dateToUnix, parseKinds, quotedWord, SEARCH_KINDS, searchNotes, todayInput, userPostFilters } from '../nostr/search';
	import { Feed } from '../nostr/feed.svelte';
	import type { NostrEvent } from '../nostr/types';
	import { ownDataRelays, session } from '../nostr/session.svelte';
	import { settings } from '../stores/settings.svelte';
	import { errorText, toast } from '../stores/ui.svelte';
	import { isMuted, mutedPubkeys } from '../nostr/mutes.svelte';
	import { parseInput } from '../nostr/links';
	import { openInput } from '../stores/openTarget';
	import { confirmNsec } from '../stores/nsecGuard';
	import { authorWriteRelays, displayName, profiles, requestProfile } from '../nostr/cache.svelte';
	import {
		extractMentions,
		insertMentionText,
		mentionAlias,
		mentionLabel,
		mentionQueryAt,
		searchMentions,
		type MentionCandidate
	} from '../nostr/compose';
	import { requestFollowProfiles } from '../stores/composer.svelte';
	import { followSetDecrypted, followSetError, followSetLabel, followSetMembers, listedFollowSets } from '../nostr/followSets.svelte';
	import { dTag, eventTitle } from '../nostr/tags';
	import { searchState as s } from '../stores/search.svelte';
	import Icon from '../components/Icon.svelte';
	import { planOf, type SavedSearch } from '../nostr/savedSearch';
	import { savedSearchSummary } from '../nostr/savedSearchSummary';
	import { savedSearches } from '../nostr/savedSearches.svelte';
	import { pushView } from '../stores/nav.svelte';
	import ViewFrame from './ViewFrame.svelte';
	import { t } from '../i18n';

	let {
		query: initial = '',
		entry,
		steps = 0,
		saved,
		tab
	}: {
		query?: string;
		/** 保存した検索のタブから開いたとき、その検索（条件を入れて検索する） */
		saved?: string;
		/** 履歴の検索の見分け（検索し直して積んだもの）。開いたときの最初の検索は無し */
		entry?: number;
		/** この画面の中で検索し直して積んだ数 */
		steps?: number;
		/** 保存した検索のタブから開いて検索し直したとき、元のタブ（「タブを更新」の相手。条件は読み込まない） */
		tab?: string;
	} = $props();

	// 開いたときの値だけを使う。検索語を渡されて開いた（ハッシュタグを押したなど）ときは、前の検索を消してそれで探す。
	// 何も渡されずに開いたときは、設定「直近の検索結果を保持」がオンなら前の検索（入力・絞り込み・結果）をそのまま出し、
	// オフなら空から始める（重ねた画面を閉じて戻ってきたときは、画面が残っているのでそのまま）
	const start = untrack(() => initial);
	const savedStart = untrack(() => (saved ? savedSearches.get(saved) : undefined));
	if (start || savedStart || !settings.keepSearch) s.reset();
	if (start) {
		s.query = start;
		if (start.startsWith('#')) s.scope = 'all';
	}
	if (savedStart) {
		s.query = savedStart.query;
		s.mentions = { ...savedStart.mentions };
		s.from = savedStart.from;
		s.scope = savedStart.scope;
		s.list = savedStart.list;
		s.kinds = savedStart.kinds.filter((k) => SEARCH_KINDS.some((x) => x.kind === k));
		s.otherKindsText = savedStart.kinds.filter((k) => !SEARCH_KINDS.some((x) => x.kind === k)).join(' ');
		if (s.from) requestProfile(s.from);
	}

	// ---- 前の検索に戻る ----
	// 別の条件で検索し直すたびに履歴に積み（pushView）、「戻る」で前の検索の入力・絞り込み・結果を出し直す。
	// 結果は探し直さずに取っておいたものを出す（スクロール位置も）。途中で戻った検索だけは探し直す

	/** 開いたときの最初の検索（entry 無し）の見分け */
	const firstEntry = s.newEntry();
	/** 今出している検索 */
	let shown = untrack(() => entry ?? firstEntry);
	let root = $state<HTMLDivElement>();
	/** 結果をスクロールしている欄（ViewFrame の中身） */
	const scroller = () => root?.closest<HTMLElement>('.body') ?? undefined;

	// 戻る・進むで entry が変わったら、今の検索を取っておいて、その検索を出し直す
	$effect(() => {
		const next = entry ?? firstEntry;
		untrack(() => {
			if (next === shown) return;
			s.save(shown, scroller()?.scrollTop ?? 0);
			shown = next;
			const back = s.restore(next);
			if (!back) return;
			fromText = '';
			setSuggest(null);
			requestAnimationFrame(() => {
				const el = scroller();
				if (el) el.scrollTop = back.scrollTop;
			});
			if (back.unfinished) void run();
		});
	});

	// ---- 絞り込み（from・kind・期間） ----
	const today = todayInput();

	const otherKinds = $derived(parseKinds(s.otherKindsText));
	const allKinds = $derived([...new Set([...s.kinds, ...otherKinds])]);
	/** 検索欄の @名前（候補から選んだもの）のユーザー */
	const barUsers = $derived(extractMentions(s.query, s.mentions).pubkeys);
	/** 探すユーザー（検索欄の @ と、絞り込みの from）。いれば、プロフィール画面の検索と同じくその人たちの投稿だけを探す */
	const fromUsers = $derived([...new Set([...barUsers, ...(s.from ? [s.from] : [])])]);
	/** 検索欄が npub・nprofile だけ（"…" で囲んでいない）なら、そのユーザー（その人の投稿を出すので、範囲は使わない） */
	const idUser = $derived.by(() => {
		if (quotedWord(s.query) !== undefined) return undefined;
		const target = parseInput(s.query);
		return target?.type === 'profile' ? target.pubkey : undefined;
	});
	/** 範囲（フォロー内・リスト・全体）を使わない（ユーザーを指定している） */
	const scopeOff = $derived(fromUsers.length > 0 || !!idUser);

	// ---- 範囲の「リスト」（自分のリスト＝NIP-51 フォローセット kind:30000。リストタブと同じ並び） ----
	const lists = $derived(session.pubkey ? listedFollowSets(session.followSets) : []);
	/** 選んでいるリスト。まだ選んでいなければ、リストタブで表示しているもの（無ければ最初のもの） */
	const selectedList = $derived(
		lists.find((l) => dTag(l) === s.list) ?? lists.find((l) => dTag(l) === settings.selectedList) ?? lists[0]
	);
	/** リストのメンバーで探すか（from のユーザーを選んでいるときは、範囲を使わない） */
	const useList = $derived(s.scope === 'list' && !scopeOff && !!selectedList);
	// リストが無くなった（ログアウトした・消した）ら、範囲をフォロー内に戻す
	$effect(() => {
		if (s.scope === 'list' && session.ready && lists.length === 0) s.scope = 'follows';
	});

	const filterSummary = $derived.by(() => {
		const names = [
			...SEARCH_KINDS.filter((k) => s.kinds.includes(k.kind)).map((k) => k.label),
			...otherKinds.filter((k) => !SEARCH_KINDS.some((x) => x.kind === k)).map((k) => `kind:${k}`)
		];
		const kindText = names.length ? names.join('・') : t.search.summaryNoKind;
		const sinceText = dateLabel(s.sinceDate, s.sinceTime);
		const untilText = dateLabel(s.untilDate, s.untilTime);
		const dateText =
			sinceText && untilText
				? t.search.summaryRange(sinceText, untilText)
				: sinceText
					? t.search.summarySince(sinceText)
					: untilText
						? t.search.summaryUntil(untilText)
						: t.search.summaryNoDate;
		const fromText = s.from ? `from ${displayName(s.from)}／` : '';
		const listText = useList && selectedList ? t.search.summaryList(eventTitle(selectedList)) : '';
		return `${fromText}${listText}${kindText}／${dateText}`;
	});

	/** 条件の行に出す期間の端（時刻だけなら今日の日付を付ける） */
	function dateLabel(date: string, time: string): string {
		if (!date && !time) return '';
		return time ? `${date || today} ${time}` : date;
	}

	function clearDates() {
		s.sinceDate = '';
		s.sinceTime = '';
		s.untilDate = '';
		s.untilTime = '';
	}

	// ---- ユーザーの候補（検索欄の @ と、絞り込みの from。リプライのメンション・リストへの追加と同じ探し方） ----

	/** 自分を先に、次にフォロー中のユーザー、ほかに手元にプロフィールがあるユーザー。ミュート中は除く */
	function userCandidates(): MentionCandidate[] {
		const out: MentionCandidate[] = [];
		const seen = new Set<string>();
		const push = (pubkey: string, rank: number) => {
			if (!pubkey || seen.has(pubkey) || mutedPubkeys.has(pubkey)) return;
			seen.add(pubkey);
			const p = profiles.get(pubkey);
			out.push({ pubkey, displayName: p?.display_name ?? '', name: p?.name ?? '', nip05: p?.nip05 ?? '', rank });
		};
		if (session.pubkey) push(session.pubkey, 0);
		for (const pk of session.follows) push(pk, 1);
		for (const pk of profiles.keys()) push(pk, 2);
		return out;
	}

	/** 候補を出している欄と、検索欄なら入力中の @xx の範囲 */
	type Suggest = { where: 'bar' | 'from'; start: number; end: number; query: string };
	let suggest = $state<Suggest | null>(null);
	let active = $state(0);
	/** 候補。届いたプロフィールで並びが変わり続けると押しにくいので、打ったときと 0.3 秒ごとにまとめて作る */
	let candidates = $state<MentionCandidate[]>([]);
	let queryInput = $state<HTMLInputElement>();
	let fromInput = $state<HTMLInputElement>();
	/** 絞り込みの from の欄に打っている文字 */
	let fromText = $state('');

	function refreshCandidates() {
		if (!suggest) {
			candidates = [];
			return;
		}
		const q = suggest.query.trim();
		if (suggest.where === 'from') {
			// npub・nprofile・16 進 64 桁なら、そのユーザー
			const target = parseInput(q);
			const pk = target?.type === 'profile' ? target.pubkey : target?.type === 'hex' ? target.hex : undefined;
			if (pk) {
				requestProfile(pk);
				candidates = [{ pubkey: pk, displayName: '', name: '', nip05: '', rank: 0 }];
				return;
			}
			if (!q) {
				candidates = [];
				return;
			}
		}
		candidates = searchMentions(userCandidates(), q.replace(/^[@＠]+/, ''), 8);
	}

	$effect(() => {
		if (!suggest) return;
		void profiles.size;
		const timer = setTimeout(() => untrack(refreshCandidates), 300);
		return () => clearTimeout(timer);
	});

	function setSuggest(next: Suggest | null) {
		const changed = !next || !suggest || next.where !== suggest.where || next.query !== suggest.query || next.start !== suggest.start;
		suggest = next;
		if (changed) {
			active = 0;
			if (next) requestFollowProfiles();
			refreshCandidates();
		}
	}

	/** 検索欄：カーソルの直前が @xx なら候補を出す（変換中の文字も見る） */
	function updateBarSuggest() {
		const el = queryInput;
		if (!el || el.selectionStart === null || el.selectionStart !== el.selectionEnd) return setSuggest(null);
		const m = mentionQueryAt(el.value, el.selectionStart);
		setSuggest(m ? { where: 'bar', start: m.start, end: el.selectionStart, query: m.query } : null);
	}

	function updateFromSuggest() {
		setSuggest(fromText.trim() ? { where: 'from', start: 0, end: 0, query: fromText } : null);
	}

	async function pick(pubkey: string) {
		const where = suggest?.where;
		if (where === 'bar' && suggest) {
			const label = mentionAlias(mentionLabel(displayName(pubkey), displayName(pubkey)), pubkey, s.mentions, s.query);
			const r = insertMentionText(s.query, suggest.start, suggest.end, label);
			s.mentions[label] = pubkey;
			s.query = r.text;
			setSuggest(null);
			queryInput?.focus({ preventScroll: true });
			requestAnimationFrame(() => queryInput?.setSelectionRange(r.caret, r.caret));
		} else if (where === 'from') {
			s.from = pubkey;
			requestProfile(pubkey);
			fromText = '';
			setSuggest(null);
			// 入力欄は「外す」に替わるので、そちらへ
			requestAnimationFrame(() => fromRemove?.focus());
		}
	}
	let fromRemove = $state<HTMLButtonElement>();

	function removeFrom() {
		s.from = '';
		requestAnimationFrame(() => fromInput?.focus());
	}

	/** 候補を出しているとき：↑↓で選び、Enter・Tab で入れる、Esc で候補だけ閉じる（変換中のキーは使わない） */
	function onSuggestKey(e: KeyboardEvent) {
		if (e.isComposing || e.keyCode === 229) return;
		if (!suggest) {
			// 絞り込みの欄の Enter で検索しない（候補が無いときは何もしない）
			if (e.key === 'Enter' && e.currentTarget === fromInput) e.preventDefault();
			return;
		}
		const n = candidates.length;
		if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && n > 0) {
			e.preventDefault();
			active = (active + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
		} else if ((e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) && n > 0) {
			e.preventDefault();
			void pick(candidates[active].pubkey);
		} else if (e.key === 'Enter' && suggest.where === 'from') {
			e.preventDefault();
		} else if (e.key === 'Escape') {
			e.preventDefault();
			e.stopPropagation();
			setSuggest(null);
		}
	}

	/** 欄から離れたら候補を消す（候補を押したときは欄から離れないようにしてある） */
	function onBlur() {
		setTimeout(() => {
			if (document.activeElement !== queryInput && document.activeElement !== fromInput) setSuggest(null);
		}, 200);
	}

	// ---- 検索 ----

	/** 検索の条件（検索欄・ユーザー・範囲・種類・期間）。検索中にこれが変わったら「検索」をまた押せる */
	const conditionKey = $derived(
		JSON.stringify([
			s.query.trim(),
			fromUsers,
			fromUsers.length ? '' : useList && selectedList ? `list:${dTag(selectedList)}` : s.scope,
			[...allKinds].sort((a, b) => a - b),
			s.sinceDate,
			s.sinceTime,
			s.untilDate,
			s.untilTime
		])
	);
	/** 同じ条件で検索中なので、「検索」を押しても何もしない */
	const busySame = $derived(s.searching && conditionKey === s.runKey);

	/** 条件が正しくなくて検索し直せなかったときは、実行中の前の検索も止める（押したのは止めて探し直すため） */
	function stopRunning() {
		if (!s.searching) return;
		s.cancel();
		s.runId++;
		s.searching = false;
	}

	async function run(e?: SubmitEvent) {
		e?.preventDefault();
		setSuggest(null);
		if (e && busySame) return;
		// 検索欄全体を "…" で囲んだ1語は、ID として開かずに文字として探す（npub などを本文から探すとき）
		const quoted = quotedWord(s.query);
		const keyword = quoted ?? extractMentions(s.query, s.mentions).text;
		if (!s.query.trim() && fromUsers.length === 0) return;
		// ID（npub・nevent・note・naddr・16 進 64 桁、nostr: 付きや URL の中のものも）。
		// npub・nprofile はユーザーだけを指定したのと同じく、その人の投稿を出す。ほかは検索せずにそれを開く
		const target = fromUsers.length === 0 && quoted === undefined ? parseInput(s.query) : undefined;
		if (target && target.type !== 'profile') {
			const { id } = s.begin(conditionKey);
			s.error = '';
			s.searching = true;
			try {
				await openInput(target);
			} finally {
				if (id === s.runId) s.searching = false;
			}
			return;
		}
		/** キーワード無しで指定したユーザー（いれば、検索せずにその人たちの投稿を読む） */
		const users = target ? [target.pubkey] : keyword ? [] : fromUsers;
		const hints = target ? target.relays : [];
		if (!keyword && users.length === 0) return;
		const since = dateToUnix(s.sinceDate, false, s.sinceTime, today);
		const until = dateToUnix(s.untilDate, true, s.untilTime, today);
		if (allKinds.length === 0) {
			stopRunning();
			s.error = t.search.errorNeedKind;
			return;
		}
		if (since !== undefined && until !== undefined && since > until) {
			stopRunning();
			s.error = t.search.errorDateOrder;
			return;
		}
		// リストのメンバー（非公開で入れた人も含める。送るのは公開鍵だけで、リストの名前などは送らない）
		let listMembers: string[] | undefined;
		if (users.length === 0 && useList && selectedList) {
			if (!followSetDecrypted(selectedList) && !followSetError(selectedList)) {
				stopRunning();
				s.error = t.search.errorListLoading;
				return;
			}
			listMembers = followSetMembers(selectedList);
			if (listMembers.length === 0) {
				stopRunning();
				s.error = t.search.errorListEmpty;
				return;
			}
		}
		if (users.length === 0 && !(await confirmNsec('search', keyword))) return;
		// 前の検索が終わっていて、条件を変えて検索し直すときは、前の検索を取っておいて履歴に積む（「戻る」で戻れるように）。
		// 同じ条件で探し直す（引っ張って更新）・検索中に条件を変えて探し直すときは積まない
		if (s.searched && !s.searching && s.resultKey && s.resultKey !== conditionKey) {
			s.save(shown, scroller()?.scrollTop ?? 0);
			shown = s.newEntry();
			pushView({ type: 'search', entry: shown, steps: steps + 1, tab: saved ?? tab });
			const el = scroller();
			if (el) el.scrollTop = 0;
		}
		// 実行中の検索があれば、リレーへの購読（送りきれていない分も）を閉じて、新しい条件で探し直す
		const { id, signal } = s.begin(conditionKey);
		s.searching = true;
		s.error = '';
		s.results = [];
		s.feed = undefined;
		s.users = users;
		s.resultKey = conditionKey;
		s.markRan();
		s.lastQuery = s.query.trim();
		try {
			if (users.length) {
				await loadUserPosts(id, users, hints, since, until);
				return;
			}
			// ユーザーを選んでいれば、その人たちの投稿だけ（プロフィール画面の検索と同じ）。いなければリスト・フォロー内・全体
			const authors = fromUsers.length
				? fromUsers
				: listMembers
					? listMembers
					: s.scope === 'follows' && session.pubkey
					? [...new Set([...session.follows, session.pubkey])]
					: undefined;
			const found = await searchNotes(keyword, authors, {
				kinds: allKinds,
				since,
				until,
				signal,
				onUpdate: (events) => {
					if (id === s.runId) s.results = events;
				}
			});
			if (id !== s.runId) return;
			s.results = found;
			s.searched = true;
		} catch (err) {
			if (id === s.runId) s.error = errorText(err);
		} finally {
			if (id === s.runId) s.searching = false;
		}
	}

	/**
	 * キーワード無しでユーザーだけを指定したとき：検索リレー（NIP-50）は使わず、
	 * プロフィール画面と同じくその人たちの書き込みリレー（NIP-65）と自分の読み込みリレーから、新しい順に読む。
	 * 種類・期間の絞り込みはそのまま使う。下まで見たら続きを読む
	 */
	async function loadUserPosts(id: number, users: string[], hints: string[], since?: number, until?: number) {
		const writes = await authorWriteRelays(users);
		if (id !== s.runId) return;
		const relays = [...new Set([...hints, ...users.flatMap((pk) => writes.get(pk) ?? [])])];
		const kinds = allKinds;
		const feed = new Feed(() => userPostFilters(users, kinds, since, until), {
			relays: () => relays,
			withDefault: true,
			noLive: true
		});
		s.feed = feed;
		s.searched = true;
		await feed.start();
	}

	/** 結果の上にプロフィールを出しているユーザーの名前（読み上げで知らせる） */
	const userNames = $derived(s.users.map((pk) => displayName(pk)).join('、'));

	function clearAll() {
		s.reset();
		fromText = '';
		setSuggest(null);
		queryInput?.focus();
	}

	// 選んだユーザーのプロフィール（名前を出すため）
	$effect(() => {
		for (const pk of fromUsers) requestProfile(pk);
	});

	onMount(() => {
		if (start || savedStart) void run();
	});

	// ---- タブとして保存（2026-12-04 にユーザーと決めた。期間は保存しない） ----

	/** 出している結果の検索を、保存する形にしたもの（保存できない検索なら undefined） */
	const toSave = $derived.by((): Omit<SavedSearch, 'id'> | undefined => {
		const ran = s.ran;
		// タブはログインしているときだけ出るので、保存もログインしているときだけ
		if (!session.pubkey || !ran || !s.searched || s.error) return undefined;
		const plan = planOf(ran);
		if (!plan) return undefined;
		const kinds = [...new Set([...ran.kinds, ...parseKinds(ran.otherKindsText)])];
		if (kinds.length === 0) return undefined;
		const list = lists.find((l) => dTag(l) === ran.list) ?? lists.find((l) => dTag(l) === settings.selectedList) ?? lists[0];
		const scope = ran.scope === 'list' && !list ? 'follows' : ran.scope;
		const name = plan.keyword ? ran.query.trim() : plan.users.map((pk) => displayName(pk)).join('、');
		return {
			name,
			query: ran.query,
			mentions: { ...ran.mentions },
			from: ran.from,
			scope,
			list: scope === 'list' && list ? dTag(list) : '',
			kinds
		};
	});
	/** 期間を入れて検索していた（保存されないことを知らせる） */
	const ranWithDates = $derived(!!s.ran && !!(s.ran.sinceDate || s.ran.sinceTime || s.ran.untilDate || s.ran.untilTime));
	/** 保存した検索のタブから開いたとき、そのタブ（まだあれば）。「タブを更新」で今の条件にする */
	const fromTab = $derived(saved || tab ? savedSearches.get((saved || tab)!) : undefined);
	let saveOpen = $state(false);
	/** 開いている欄：新しいタブを作る・元のタブを更新する */
	let saveMode = $state<'new' | 'update'>('new');
	let updateButton = $state<HTMLButtonElement>();
	let saveName = $state('');
	let saveBusy = $state(false);
	let saveButton = $state<HTMLButtonElement>();
	let saveNameInput = $state<HTMLInputElement>();
	// 別の検索の結果になったら、開いていた欄は閉じる
	$effect(() => {
		void s.resultKey;
		void s.searched;
		untrack(() => (saveOpen = false));
	});

	function openSave(mode: 'new' | 'update' = 'new') {
		if (!toSave) return;
		const target = mode === 'update' ? fromTab : undefined;
		if (mode === 'update' && !target) return;
		saveMode = mode;
		saveName = target ? target.name : toSave.name;
		saveOpen = true;
		requestAnimationFrame(() => {
			saveNameInput?.focus();
			saveNameInput?.select();
		});
	}

	function closeSave() {
		saveOpen = false;
		const back = saveMode === 'update' ? updateButton : saveButton;
		requestAnimationFrame(() => back?.focus());
	}

	/** 「タブを更新」「タブとして保存（新規タブ作成）」の開け閉め（開いているほうをもう一度押すと閉じる） */
	function toggleSave(mode: 'new' | 'update') {
		if (saveOpen && saveMode === mode) closeSave();
		else openSave(mode);
	}

	async function saveTab(e: SubmitEvent) {
		e.preventDefault();
		if (!toSave || saveBusy) return;
		const target = saveMode === 'update' ? fromTab : undefined;
		if (saveMode === 'update' && !target) {
			toast(t.search.toastTabGone, true);
			return;
		}
		const item = { ...toSave, name: saveName.trim() || target?.name || toSave.name };
		saveBusy = true;
		try {
			if (target) {
				const updated = await savedSearches.update(target.id, item, ownDataRelays());
				toast(updated ? t.search.toastUpdatedTab : t.search.toastSameTab);
			} else {
				const added = await savedSearches.add(item, ownDataRelays());
				toast(added ? t.search.toastSavedTab : t.search.toastSameTab);
			}
			closeSave();
		} catch (err) {
			toast(errorText(err), true);
		} finally {
			saveBusy = false;
		}
	}

	const title = $derived(s.lastQuery ? t.search.titleWithQuery(s.lastQuery) : t.search.title);
</script>

{#snippet userSuggest(where: 'bar' | 'from')}
	{#if suggest?.where === where && candidates.length > 0}
		<!-- 押しても欄からフォーカスを外さない（キーボードを閉じない）。並びはリプライのメンションの候補と同じ -->
		<div class="suggest" role="group" aria-label={t.search.userSuggest}>
			{#each candidates as c, i (c.pubkey)}
				<button
					type="button"
					aria-current={i === active ? 'true' : undefined}
					title={c.nip05 || c.name || displayName(c.pubkey)}
					onpointerdown={(ev) => ev.preventDefault()}
					onmousedown={(ev) => ev.preventDefault()}
					onclick={() => void pick(c.pubkey)}
					><Avatar pubkey={c.pubkey} size={24} /><span>{displayName(c.pubkey)}</span>{#if c.name && c.name !== c.displayName}<small
							>@{c.name}</small
						>{/if}</button
				>
			{/each}
		</div>
	{/if}
{/snippet}

<!-- 検索したあとは、引っ張って更新で同じ検索をやり直す（「検索」を押したのと同じ） -->
<ViewFrame {title} onrefresh={s.searched ? () => run() : undefined}>
	<div bind:this={root}>
		<!-- 期間の前後などは run() で確かめて文字で知らせる（折りたたんだ欄はブラウザの吹き出しが出せないため） -->
		<form onsubmit={run} novalidate>
			<div class="bar">
				<input
					type="search"
					bind:this={queryInput}
					bind:value={s.query}
					placeholder={t.search.placeholder}
					aria-label={t.search.placeholder}
					enterkeyhint="search"
					autocapitalize="off"
					autocomplete="off"
					spellcheck="false"
					oninput={updateBarSuggest}
					onclick={updateBarSuggest}
					onkeyup={(e) => (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') && updateBarSuggest()}
					onkeydown={onSuggestKey}
					onblur={onBlur}
				/>
				<!-- 検索中でも、条件を変えたら押せる（押すと前の検索を中止して探し直す）。同じ条件のまま検索中のあいだは押せない。
				     disabled にするとフォーカスが外れるので aria-disabled にして、押しても run() で何もしない -->
				<button type="submit" aria-disabled={busySame ? 'true' : undefined}>{t.common.search}</button>
				{#if s.dirty}
					<button type="button" class="ghost clear" onclick={clearAll}>{t.common.clear}</button>
				{/if}
			</div>
			{@render userSuggest('bar')}
			<p class="hint or-hint">{t.search.orHint}</p>
			<div class="scope" class:off={scopeOff} role="radiogroup" aria-label={t.search.scope}>
				<label><input type="radio" bind:group={s.scope} value="follows" disabled={scopeOff} /> {t.search.scopeFollows}</label>
				{#if lists.length > 0}
					<label><input type="radio" bind:group={s.scope} value="list" disabled={scopeOff} /> {t.search.scopeList}</label>
				{/if}
				<label><input type="radio" bind:group={s.scope} value="all" disabled={scopeOff} /> {t.search.scopeAll}</label>
			</div>
			{#if s.scope === 'list' && selectedList}
				<div class="list-pick">
					<select
						aria-label={t.search.listLabel}
						value={dTag(selectedList)}
						disabled={scopeOff}
						onchange={(e) => (s.list = e.currentTarget.value)}
					>
						{#each lists as l (dTag(l))}
							<option value={dTag(l)}>{followSetLabel(l)}</option>
						{/each}
					</select>
				</div>
			{/if}
			<details class="disclosure filters" bind:open={s.filtersOpen}>
				<summary><span class="filters-title">{t.search.filters}</span><span class="filters-summary">{filterSummary}</span></summary>
				<fieldset>
					<legend>from</legend>
					{#if s.from}
						<div class="from-user">
							<Avatar pubkey={s.from} size={24} />
							<span class="from-name">{displayName(s.from)}</span>
							<button type="button" class="ghost" bind:this={fromRemove} aria-label={t.search.removeFrom(displayName(s.from))} onclick={removeFrom}>{t.search.remove}</button>
						</div>
					{:else}
						<input
							type="text"
							class="from-input"
							bind:this={fromInput}
							bind:value={fromText}
							placeholder={t.search.fromPlaceholder}
							aria-label={t.search.fromLabel}
							autocomplete="off"
							autocapitalize="off"
							spellcheck="false"
							enterkeyhint="done"
							oninput={updateFromSuggest}
							onfocus={() => (requestFollowProfiles(), updateFromSuggest())}
							onkeydown={onSuggestKey}
							onblur={onBlur}
						/>
						{@render userSuggest('from')}
					{/if}
					<p class="hint">{t.search.fromHint}</p>
				</fieldset>
				<fieldset>
					<legend>{t.search.kinds}</legend>
					<div class="kinds">
						{#each SEARCH_KINDS as k (k.kind)}
							<label><input type="checkbox" bind:group={s.kinds} value={k.kind} /> {k.label}<span class="no">{k.kind}</span></label>
						{/each}
					</div>
					<label class="other">
						<span>{t.search.otherKinds}</span>
						<input
							type="text"
							bind:value={s.otherKindsText}
							placeholder={t.search.otherKindsPlaceholder}
							inputmode="numeric"
							autocomplete="off"
							enterkeyhint="search"
						/>
					</label>
					<p class="hint">{t.search.otherKindsHint}</p>
				</fieldset>
				<fieldset>
					<legend>{t.search.dates}</legend>
					<div class="dates">
						<span class="date-row"
							><input type="date" bind:value={s.sinceDate} max={s.untilDate || today} aria-label={t.search.since} /><input
								type="time"
								bind:value={s.sinceTime}
								aria-label={t.search.sinceTime}
							/>
							{t.search.sinceAfter}</span
						>
						<span class="date-row"
							><input type="date" bind:value={s.untilDate} min={s.sinceDate || undefined} max={today} aria-label={t.search.until} /><input
								type="time"
								bind:value={s.untilTime}
								aria-label={t.search.untilTime}
							/>
							{t.search.untilAfter}</span
						>
						<button type="button" class="ghost" disabled={!s.sinceDate && !s.sinceTime && !s.untilDate && !s.untilTime} onclick={clearDates}>{t.search.clearDates}</button>
					</div>
					<p class="hint">{t.search.datesHint}</p>
				</fieldset>
			</details>
		</form>
		<!-- 検索リレーの行の右端に「タブとして保存」（2026-12-04 ユーザー指定の位置） -->
		<div class="relays">
			<p>{s.users.length ? t.search.userRelays : t.search.relays(settings.searchRelays.join('、'))}</p>
			{#if toSave}
				<span class="save-buttons">
					{#if fromTab}
						<button
							type="button"
							class="ghost save-open"
							bind:this={updateButton}
							aria-expanded={saveOpen && saveMode === 'update'}
							aria-controls="search-save-tab"
							onclick={() => toggleSave('update')}><Icon name="search-feed" size="1em" />{t.search.updateTab}</button
						>
					{/if}
					<button
						type="button"
						class="ghost save-open"
						bind:this={saveButton}
						aria-expanded={saveOpen && saveMode === 'new'}
						aria-controls="search-save-tab"
						onclick={() => toggleSave('new')}
						><Icon name="pin" size="1em" />{fromTab ? t.search.newTab : t.search.saveTab}</button
					>
				</span>
			{/if}
		</div>
		{#if toSave && (ranWithDates || saveOpen)}
			<div class="save-tab">
				{#if ranWithDates}<p class="hint">{t.search.saveTabNoDate}</p>{/if}
				{#if saveOpen}
					<form id="search-save-tab" class="save-form" onsubmit={saveTab}>
						<label>
							<span>{t.search.saveTabName}</span>
							<input
								type="text"
								bind:this={saveNameInput}
								bind:value={saveName}
								enterkeyhint="done"
								onkeydown={(e) => {
									if (e.key === 'Escape') {
										e.preventDefault();
										e.stopPropagation();
										closeSave();
									}
								}}
							/>
						</label>
						{#if saveMode === 'update' && fromTab}<p class="hint">{t.search.updateTabTarget(fromTab.name)}</p>{/if}
						<p class="hint">{t.search.saveTabConditions(savedSearchSummary({ ...toSave, id: '' }))}</p>
						{#if !savedSearches.canSync()}<p class="hint">{t.search.saveTabLocal}</p>{/if}
						<div class="save-actions">
							<button type="submit" disabled={saveBusy}>{t.common.save}</button>
							<button type="button" class="ghost" onclick={closeSave}>{t.common.cancel}</button>
						</div>
					</form>
				{/if}
			</div>
		{/if}

		<!-- 読み上げ用：検索を始めた・前の検索を中止して検索し直した、を知らせる -->
		<p class="visually-hidden" role="status">
			{s.searching ? (s.restarted ? t.search.restarting : t.common.searching) : s.feed ? t.search.showingUserPosts(userNames) : ''}
		</p>
		{#if s.error}<p class="msg error">{s.error}</p>{/if}
		{#if s.users.length}
			<!-- キーワード無しでユーザーだけを指定したとき：上にその人のプロフィール（押すとプロフィールを開く）、下に投稿 -->
			<div class="users">
				{#each s.users as pk (pk)}
					<ProfileCard pubkey={pk} />
				{/each}
			</div>
			{#if s.feed}
				{@const feed = s.feed}
				<FeedList
					{feed}
					items={feed.items}
					loading={feed.loading || !feed.started}
					exhausted={feed.exhausted}
					onmore={() => feed.loadMore()}
					muteExcept={s.users.length === 1 ? s.users[0] : undefined}
				>
					{#snippet item(event: NostrEvent)}
						<Note {event} />
					{/snippet}
				</FeedList>
			{:else if s.searching}
				<p class="msg">{t.common.loading}</p>
			{/if}
		{:else if s.searching && s.results.length === 0}
			<p class="msg">{t.common.searching}</p>
		{:else if s.searched && s.results.length === 0}
			<p class="msg">{t.common.notFound}</p>
		{/if}
		{#each s.results as event (event.id)}
			{#if isMuted(event)}
				<!-- ミュートしているものは出さない -->
			{:else if event.kind === 0}
				<ProfileResult {event} />
			{:else}
				<Note {event} />
			{/if}
		{/each}
	</div>
</ViewFrame>

<style>
	.bar {
		display: flex;
		gap: 0.5rem;
		padding: 0.75rem 1rem 0.25rem;
	}
	input[type='search'],
	input[type='text'],
	input[type='date'],
	input[type='time'] {
		font: inherit;
		padding: 0.5rem 0.75rem;
		border-radius: 10px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		min-width: 0;
	}
	input[type='search'] {
		flex: 1;
	}
	input[type='text'],
	input[type='date'],
	input[type='time'] {
		font-size: 0.9rem;
		padding: 0.35rem 0.6rem;
		border-radius: 8px;
	}
	button {
		font: inherit;
		padding: 0.5rem 1rem;
		border-radius: 10px;
		border: none;
		background: var(--accent);
		color: var(--on-accent);
		font-weight: 600;
		cursor: pointer;
	}
	button:disabled,
	button[aria-disabled='true'] {
		opacity: 0.45;
		cursor: default;
	}
	button.ghost {
		background: none;
		color: var(--text);
		font-weight: normal;
		font-size: 0.85rem;
		padding: 0.35rem 0.6rem;
	}
	.scope {
		display: flex;
		gap: 1rem;
		padding: 0.4rem 1rem;
		font-size: 0.9rem;
	}
	.filters {
		margin: 0 1rem 0.4rem;
		font-size: 0.9rem;
	}
	.filters > summary {
		padding: 0.3rem 0;
		min-height: 36px;
	}
	.filters-title {
		flex: none;
	}
	.filters-summary {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--muted);
		font-size: 0.8rem;
	}
	fieldset {
		margin: 0.3rem 0 0.6rem;
		padding: 0.5rem 0.75rem;
		border: 1px solid var(--border);
		border-radius: 10px;
		min-width: 0;
	}
	legend {
		padding: 0 0.3rem;
		font-size: 0.8rem;
		color: var(--muted);
	}
	.kinds {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem 1rem;
	}
	.kinds label,
	.dates .date-row {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
	}
	.kinds input {
		accent-color: var(--accent);
	}
	.no {
		color: var(--muted);
		font-size: 0.75rem;
	}
	.other {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin-top: 0.5rem;
	}
	.other span {
		flex: none;
	}
	.other input {
		flex: 1;
	}
	.dates {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem 0.75rem;
	}
	.dates .date-row {
		flex-wrap: wrap;
	}
	.hint {
		margin: 0.4rem 0 0;
		font-size: 0.75rem;
		color: var(--muted);
	}
	button.clear {
		flex: none;
		border: 1px solid var(--border-strong);
		font-size: 0.9rem;
		padding: 0.5rem 0.75rem;
		border-radius: 10px;
	}
	.scope.off label {
		color: var(--muted);
	}
	.users {
		padding: 0.25rem 1rem;
		border-bottom: 1px solid var(--border);
	}
	.scope {
		flex-wrap: wrap;
		row-gap: 0.2rem;
	}
	/* リストを選ぶ欄。長い名前でも画面からはみ出さない（選択欄の中は省略、開いた一覧では全部見える） */
	.list-pick {
		display: flex;
		padding: 0 1rem 0.4rem;
	}
	.list-pick select {
		font: inherit;
		font-size: 0.9rem;
		flex: 1;
		min-width: 0;
		max-width: 100%;
		padding: 0.35rem 0.5rem;
		border-radius: 8px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
	}
	.list-pick select:disabled {
		opacity: 0.45;
	}
	.from-input {
		width: 100%;
	}
	.from-user {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		min-width: 0;
	}
	.from-name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-weight: 600;
	}
	.from-user button {
		flex: none;
		border: 1px solid var(--border-strong);
	}
	.suggest {
		display: flex;
		gap: 0.3rem;
		padding: 0.3rem 1rem;
		overflow-x: auto;
		overscroll-behavior: contain;
	}
	fieldset .suggest {
		padding: 0.4rem 0 0;
	}
	.suggest button {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		flex: none;
		max-width: 14rem;
		min-height: 36px;
		padding: 0.15rem 0.5rem 0.15rem 0.25rem;
		font-size: 0.8rem;
		font-weight: normal;
		border: 1px solid var(--border);
		border-radius: 999px;
		background: var(--surface);
		color: var(--text);
	}
	/* 選んでいる候補：枠の色に加えて太字（色だけで伝えない） */
	.suggest button[aria-current='true'] {
		border-color: var(--accent);
		background: var(--accent-soft);
		font-weight: 600;
	}
	.suggest span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.suggest small {
		flex: none;
		max-width: 6rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--muted);
	}
	.relays {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		padding: 0 1rem 0.5rem;
		border-bottom: 1px solid var(--border);
	}
	/* 狭くてボタンと並ぶと細くなりすぎるときは、ボタンを下の行に送る */
	.relays p {
		flex: 1 1 14rem;
		min-width: 0;
		margin: 0;
		font-size: 0.75rem;
		color: var(--muted);
		overflow-wrap: anywhere;
	}
	.msg {
		padding: 1rem;
		margin: 0;
		color: var(--muted);
	}
	.error {
		color: var(--danger);
	}
	/* タブとして保存（タブから開いたときは「タブを更新」と並べる。狭いときは折り返す） */
	.save-buttons {
		flex: none;
		margin-left: auto;
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 0.35rem;
	}
	.save-tab {
		margin: 0.4rem 1rem;
		font-size: 0.9rem;
		display: grid;
		gap: 0.3rem;
	}
	.save-open {
		flex: none;
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		min-height: 36px;
		border: 1px solid var(--border-strong);
		border-radius: 8px;
	}
	.or-hint {
		margin: 0.1rem 1rem 0;
	}
	.save-tab > .hint,
	.save-form .hint {
		margin: 0;
	}
	.save-form {
		padding: 0.6rem 0.75rem;
		border: 1px solid var(--border);
		border-radius: 10px;
		display: grid;
		gap: 0.4rem;
	}
	.save-form label {
		display: grid;
		gap: 0.2rem;
	}
	.save-form input {
		font-size: 1rem;
	}
	.save-actions {
		display: flex;
		gap: 0.5rem;
	}
</style>
