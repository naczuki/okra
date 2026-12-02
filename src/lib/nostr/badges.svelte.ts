// バッジ（NIP-58）の読み込みと、自分のプロフィールバッジ（kind:10008）の変更。
// ほかの人のプロフィールバッジはプロフィール画面を開いたときに読み、自分の分は通知・プロフィール画面で使うときに読む。
// ミュートしている人が贈ったバッジは、どこにも出さない
import { addressCache, addressKey, eventCache, missingAddresses, missingEvents, putEvent, requestAddress, requestEvent } from './cache.svelte';
import { fetchEvents, publish, readRelays, relayHint, replaceableCreatedAt, writeRelays } from './client';
import {
	awardAddress,
	awardMatches,
	BADGE_AWARD_KIND,
	BADGE_DEFINITION_KIND,
	badgeInfo,
	hideBadge,
	migrateTags,
	moveBadge,
	newestProfileBadges,
	OLD_PROFILE_BADGES_D,
	OLD_PROFILE_BADGES_KIND,
	parseBadgeAddress,
	PROFILE_BADGES_KIND,
	profileBadgeRefs,
	showBadge,
	type BadgeInfo,
	type BadgeRef
} from './badges';
import { mutedPubkeys } from './mutes.svelte';
import type { NostrEvent } from './types';
import { settings } from '../stores/settings.svelte';
import { t } from '../i18n';

/** プロフィールバッジ（kind:10008 と古い kind:30008）を探すフィルタ */
const listFilters = (pubkey: string) => [
	{ kinds: [PROFILE_BADGES_KIND], authors: [pubkey] },
	{ kinds: [OLD_PROFILE_BADGES_KIND], authors: [pubkey], '#d': [OLD_PROFILE_BADGES_D] }
];

/** その人のプロフィールバッジ（新しい方）を読む。relays はその人の書き込みリレー */
export async function loadProfileBadges(pubkey: string, relays: string[] = []): Promise<NostrEvent | undefined> {
	const events = await fetchEvents(listFilters(pubkey), {
		relays: [...new Set([...relays, ...settings.indexRelays])],
		withDefault: true,
		timeout: 5000
	});
	return newestProfileBadges(events.filter((e) => e.pubkey === pubkey));
}

/** 画面に出す1つのバッジ */
export interface ShownBadge {
	ref: BadgeRef;
	/** 贈った人（定義を作った人） */
	issuer: string;
	/** 読み込み中は undefined */
	info?: BadgeInfo;
	/** 贈られたバッジ（kind:8）が見つからない・その人宛てでない・定義が見つからないもの */
	broken: boolean;
}

/** プロフィールバッジの1つの、定義と贈られたバッジを取りに行く（$effect の中で呼ぶ） */
export function requestBadge(ref: BadgeRef) {
	const addr = parseBadgeAddress(ref.a);
	if (!addr) return;
	requestAddress(BADGE_DEFINITION_KIND, addr.pubkey, addr.d, ref.relay ? [ref.relay] : []);
	requestEvent(ref.e, ref.relay ? [ref.relay] : [], addr.pubkey);
}

/**
 * プロフィールバッジの1つの状態（手元にあるものだけを見る。取りに行くのは requestBadge）。
 * 贈られたバッジがその人宛てで、同じ定義を指しているものだけ出す（NIP-58）
 */
export function resolveBadge(ref: BadgeRef, owner: string): ShownBadge | undefined {
	const addr = parseBadgeAddress(ref.a);
	if (!addr) return undefined;
	const key = addressKey(BADGE_DEFINITION_KIND, addr.pubkey, addr.d);
	const def = addressCache.get(key);
	const award = eventCache.get(ref.e);
	const broken =
		missingAddresses.has(key) || missingEvents.has(ref.e) || (!!award && !awardMatches(award, ref.a, owner));
	return { ref, issuer: addr.pubkey, info: def && award ? badgeInfo(def) : undefined, broken };
}

/** 出すバッジ（壊れたもの・ミュートしている人のものは外す。読み込み中のものは残す） */
export function shownBadges(list: NostrEvent | undefined, owner: string): ShownBadge[] {
	return profileBadgeRefs(list)
		.map((ref) => resolveBadge(ref, owner))
		.filter((b): b is ShownBadge => !!b && !b.broken && !mutedPubkeys.has(b.issuer));
}

/** 贈られたバッジ（kind:8）の定義を取りに行く（$effect の中で呼ぶ） */
export function requestAwardDefinition(award: NostrEvent) {
	const addr = parseBadgeAddress(awardAddress(award));
	if (!addr) return;
	const hint = relayHint(award.id);
	requestAddress(BADGE_DEFINITION_KIND, addr.pubkey, addr.d, hint ? [hint] : []);
}

/** 贈られたバッジ（kind:8）の定義（手元に無ければ undefined。見つからなかったものは null） */
export function awardInfo(award: NostrEvent): BadgeInfo | null | undefined {
	const addr = parseBadgeAddress(awardAddress(award));
	if (!addr) return null;
	const key = addressKey(BADGE_DEFINITION_KIND, addr.pubkey, addr.d);
	const def = addressCache.get(key);
	if (def) return badgeInfo(def);
	return missingAddresses.has(key) ? null : undefined;
}

// ---- 自分のバッジ ----

export const myBadges = $state({
	pubkey: null as string | null,
	/** 自分のプロフィールバッジ（kind:10008 か古い kind:30008） */
	list: undefined as NostrEvent | undefined,
	/** 自分に贈られたバッジ（kind:8。新しい順） */
	awards: [] as NostrEvent[],
	/** 読み込んだか */
	loaded: false,
	loading: false,
	busy: false
});

let loadRun = 0;

/** 自分のバッジを読む（まだ読んでいなければ。force なら読み直す） */
export async function ensureMyBadges(me: string | null, force = false): Promise<void> {
	if (!me) return;
	if (myBadges.pubkey !== me) {
		myBadges.pubkey = me;
		myBadges.list = undefined;
		myBadges.awards = [];
		myBadges.loaded = false;
		myBadges.loading = false;
	}
	if (myBadges.loading || (myBadges.loaded && !force)) return;
	const run = ++loadRun;
	myBadges.loading = true;
	try {
		const [list, awards] = await Promise.all([
			loadProfileBadges(me, writeRelays()),
			// 贈られたバッジは、贈った人が自分の読み込みリレー（受け取り用）に送っている
			fetchEvents(
				{ kinds: [BADGE_AWARD_KIND], '#p': [me], limit: 500 },
				{ relays: [...new Set([...readRelays(), ...settings.indexRelays])], withDefault: true, timeout: 6000 }
			)
		]);
		if (run !== loadRun || myBadges.pubkey !== me) return;
		if (list && (!myBadges.list || list.created_at > myBadges.list.created_at)) myBadges.list = list;
		for (const a of awards) putEvent(a);
		mergeAwards(awards.filter((a) => !!awardAddress(a) && a.tags.some((t) => t[0] === 'p' && t[1] === me)));
		myBadges.loaded = true;
	} finally {
		if (run === loadRun) myBadges.loading = false;
	}
}

/** 届いた贈られたバッジを足す（通知で見たものなど） */
export function mergeAwards(awards: NostrEvent[]) {
	const byId = new Map(myBadges.awards.map((a) => [a.id, a]));
	for (const a of awards) byId.set(a.id, a);
	myBadges.awards = [...byId.values()].sort((x, y) => y.created_at - x.created_at);
}

/** 自分のプロフィールに出しているか */
export function isBadgeShownByMe(awardId: string): boolean {
	return profileBadgeRefs(myBadges.list).some((r) => r.e === awardId);
}

/** 贈られたバッジ（kind:8）から、プロフィールバッジの組を作る */
export function refOfAward(award: NostrEvent): BadgeRef | undefined {
	const a = awardAddress(award);
	if (!a) return undefined;
	const relay = relayHint(award.id);
	return { a, e: award.id, ...(relay ? { relay } : {}) };
}

function ownDataRelays() {
	return { relays: [...new Set([...settings.indexRelays, ...writeRelays()])], withDefault: true };
}

/**
 * 最新版を取り直して変更を当て、kind:10008 で保存する（古い kind:30008 しか無ければ、その中身から作る。NIP-58）。
 * ほかのクライアントが入れたタグ（バッジセットなど）と content はそのまま残す
 */
async function editMyList(edit: (tags: string[][]) => { tags: string[][]; changed: boolean }): Promise<void> {
	const me = myBadges.pubkey;
	if (!me) throw new Error(t.errors.notLoggedIn);
	if (myBadges.busy) throw new Error(t.errors.busy);
	myBadges.busy = true;
	try {
		const events = await fetchEvents(listFilters(me), { ...ownDataRelays(), timeout: 6000 });
		const latest = newestProfileBadges(events.filter((e) => e.pubkey === me));
		if (!latest && myBadges.list) {
			throw new Error(t.errors.savedBadgesFailed);
		}
		const base = newestProfileBadges([latest, myBadges.list]);
		const next = edit(migrateTags(base));
		if (!next.changed && base?.kind === PROFILE_BADGES_KIND) {
			if (myBadges.pubkey === me) myBadges.list = base;
			return;
		}
		const event = await publish({
			kind: PROFILE_BADGES_KIND,
			content: base?.content ?? '',
			tags: next.tags,
			created_at: replaceableCreatedAt(base)
		});
		if (myBadges.pubkey === me) myBadges.list = event;
	} finally {
		myBadges.busy = false;
	}
}

/** プロフィールに出す（末尾に足す）・外す */
export function setBadgeShown(ref: BadgeRef, show: boolean): Promise<void> {
	return editMyList((tags) => (show ? showBadge(tags, ref) : hideBadge(tags, ref.e)));
}

/** 並びを1つずらす */
export function moveMyBadge(awardId: string, dir: -1 | 1): Promise<void> {
	return editMyList((tags) => moveBadge(tags, awardId, dir));
}
