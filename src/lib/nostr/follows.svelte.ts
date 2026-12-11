// フォロー・フォロー解除（NIP-02 kind:3）と、ほかの人のフォロー一覧。
//
// フォロー一覧は丸ごと置き換わる形式なので、保存の直前に最新版を取り、p タグだけを足す・外す
// （content とほかのタグはそのまま残す）。最新版が取れないのに手元にはフォローがあるとき、
// 取れた版が手元で知っているものより古いときは、フォローが消えてしまわないよう保存しない。
import { fetchEventsWithStats, fetchLatestEarly, publish, replaceableCreatedAt } from './client';
import { changedFollows, editFollowList, FOLLOW_LIST_KIND, mergeFollowChanges, removeFollows } from './followlist';
import { applyOwnContacts, ownContactsInfo, ownDataRelays, session } from './session.svelte';
import type { NostrEvent } from './types';
import { settings } from '../stores/settings.svelte';
import { t } from '../i18n';

export const followState = $state({ busy: false });

/**
 * 保存したあとに、元にした版より新しい一覧（ほかの端末でついさっき変えた分）がほかのリレーから遅れて届き、
 * それを入れて自動で保存し直したときに呼ぶ。merged は入れ直したユーザーの数。
 * 保存し直せなかったときは error（フォロー一覧を確かめてもらう）
 */
export type OnNewerFound = (result: { merged: number } | { error: unknown }) => void;

/** pubkey をフォローする（follow が true）・フォローを外す。変えなくてよかったときは false を返す */
export async function setFollowing(
	pubkey: string,
	follow: boolean,
	onNewerFound?: OnNewerFound
): Promise<boolean> {
	if (pubkey === session.pubkey) throw new Error(t.errors.cannotFollowSelf);
	return saveFollowList((tags) => editFollowList(tags, pubkey, follow), onNewerFound);
}

/** 何人かのフォローをまとめて外す（フォロー一覧の画面の「編集」→「保存」）。保存は1回だけ。変えなくてよかったときは false */
export async function removeFollowing(pubkeys: string[], onNewerFound?: OnNewerFound): Promise<boolean> {
	return saveFollowList((tags) => removeFollows(tags, pubkeys), onNewerFound);
}

/** 取り直しで、手元で知っている版以上が届いてから、ほかのリレーの返事を待つ時間 */
export const FOLLOW_FETCH_GRACE_MS = 800;
/** 取り直しで、全部のリレーの返事を待つ最長の時間 */
const FOLLOW_FETCH_TIMEOUT_MS = 6000;

/**
 * 自分のフォロー一覧の最新版を取り直す。
 * 前は全部のリレーの返事（か6秒）を待っていて、1つでも遅いリレーがあるとフォローのたびに数秒かかった（2026-12-11）。
 * いまは、手元で知っている一番新しい版（floor）と同じか新しい版が届いたら、ほかのリレーは少しだけ待って進む
 * （early）。古い版で上書きしないための確かめ（呼ぶ側）はそのまま。手元で何も知らない（floor が 0）ときは今までどおり全部待つ。
 * 問い合わせはそのまま続け、全部の返事がそろったら all で届いたもの全部を返す（保存後に、もっと新しい版が無かったか見るため）
 */
export function fetchOwnFollowList(
	me: string,
	floor: number
): { early: Promise<NostrEvent | undefined>; all: Promise<NostrEvent[]> } {
	const got: NostrEvent[] = [];
	const newest = () =>
		got.reduce<NostrEvent | undefined>((a, e) => (!a || e.created_at > a.created_at ? e : a), undefined);
	let release: (() => void) | undefined;
	const graceOver = new Promise<void>((resolve) => (release = resolve));
	let grace: ReturnType<typeof setTimeout> | undefined;
	const all = fetchEventsWithStats(
		{ kinds: [FOLLOW_LIST_KIND], authors: [me] },
		{
			...ownDataRelays(),
			timeout: FOLLOW_FETCH_TIMEOUT_MS,
			onEvent: (e) => {
				if (e.pubkey !== me || e.kind !== FOLLOW_LIST_KIND) return;
				got.push(e);
				if (floor > 0 && e.created_at >= floor && !grace) grace = setTimeout(() => release?.(), FOLLOW_FETCH_GRACE_MS);
			}
		}
	).then(
		() => got,
		() => got
	);
	const early = Promise.race([graceOver, all]).then(() => {
		clearTimeout(grace);
		return newest();
	});
	return { early, all };
}

/** 最新のフォロー一覧のタグを edit で変えて保存する。変えなくてよかったときは false を返す */
async function saveFollowList(
	edit: (tags: string[][]) => { tags: string[][]; changed: boolean },
	onNewerFound?: OnNewerFound,
	mergeLate = true
): Promise<boolean> {
	const me = session.pubkey;
	if (!me) throw new Error(t.errors.notLoggedIn);
	if (followState.busy) throw new Error(t.errors.busy);
	followState.busy = true;
	try {
		const known = ownContactsInfo();
		const fetch = fetchOwnFollowList(me, Math.max(known.at, known.event?.created_at ?? 0));
		const latest = await fetch.early;
		if (session.pubkey !== me) throw new Error(t.errors.accountChanged);
		const local = ownContactsInfo();
		if (!latest && (local.event || local.at > 0 || session.follows.length > 0)) {
			throw new Error(t.errors.savedFollowsFailed);
		}
		// 手元に取得済みの一覧の方が新しければ、そちらを元にする（取れた版が古いリレーのものだったとき）
		const base = latest && local.event && local.event.created_at > latest.created_at ? local.event : latest;
		if (base && base.created_at < local.at) {
			// 前に開いたときにはもっと新しい一覧があった（中身は手元に無い）。古い一覧で上書きしない
			throw new Error(t.errors.latestFollowsFailed);
		}
		const next = edit(base?.tags ?? []);
		if (!next.changed) {
			if (base) applyOwnContacts(base);
			return false;
		}
		// 今の書き込みリレーに加えて、フォロー一覧を探しに来るインデックスリレーにも送る
		const event = await publish(
			{
				kind: FOLLOW_LIST_KIND,
				content: base?.content ?? '',
				tags: next.tags,
				created_at: replaceableCreatedAt(base)
			},
			{ relays: settings.indexRelays }
		);
		applyOwnContacts(event);
		// 待たずに進んだリレーの返事も見て、元にした版より新しい一覧があったら、その変更を入れて保存し直す（待たない）
		if (mergeLate) {
			void fetch.all.then((events) =>
				mergeLateList(me, base, event, events, changedFollows(base?.tags ?? [], next.tags), onNewerFound)
			);
		}
		return true;
	} finally {
		followState.busy = false;
	}
}

/** 保存し直すとき、ほかの保存が終わるのを待つ最長の時間 */
const MERGE_WAIT_MS = 15_000;

/**
 * 保存したあとに遅れて届いた一覧のうち、元にした版（base）より新しいものがあれば、
 * ほかの端末で足した・外したユーザーを今の一覧に入れて保存し直す（2026-12-11 ユーザー「勝手に処理してくれないの」）。
 * こちらで変えたユーザー（mine）はこちらを優先する
 */
async function mergeLateList(
	me: string,
	base: NostrEvent | undefined,
	saved: NostrEvent,
	events: NostrEvent[],
	mine: string[],
	onNewerFound?: OnNewerFound
) {
	const from = base?.created_at ?? 0;
	const newer = events
		.filter((e) => e.pubkey === me && e.id !== saved.id && e.id !== base?.id && e.created_at > from)
		.sort((a, b) => b.created_at - a.created_at)[0];
	if (!newer || session.pubkey !== me) return;
	const baseTags = base?.tags ?? [];
	// p タグが同じなら、入れ直すものは無い
	if (changedFollows(baseTags, newer.tags).length === 0 && newer.created_at < saved.created_at) return;
	let merged = 0;
	try {
		for (let waited = 0; followState.busy && waited < MERGE_WAIT_MS; waited += 250) await sleep(250);
		if (session.pubkey !== me) return;
		await saveFollowList(
			(tags) => {
				const r = mergeFollowChanges(tags, baseTags, newer.tags, saved.tags, mine);
				merged = r.count;
				return r;
			},
			undefined,
			false
		);
		if (merged > 0) onNewerFound?.({ merged });
	} catch (error) {
		onNewerFound?.({ error });
	}
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// ---- ほかの人のフォロー一覧（プロフィール画面の「フォローされています」と「TL」タブ） ----

/** 直近に読んだ人のフォロー一覧（覚えておく人数には上限がある） */
const lists = new Map<string, NostrEvent>();
const MAX_LISTS = 20;

/** 読んだことのあるフォロー一覧（「前後のタイムライン」で使う）。読んでいなければ undefined */
export function followListOf(pubkey: string): NostrEvent | undefined {
	return lists.get(pubkey);
}

/**
 * 読んだフォロー一覧を覚える。手元の版より新しければ覚えてそれを返し、
 * その人のものでない・手元の版と同じか古いときは undefined
 */
function rememberList(pubkey: string, ev: NostrEvent | undefined): NostrEvent | undefined {
	if (!ev || ev.pubkey !== pubkey || ev.kind !== FOLLOW_LIST_KIND) return undefined;
	const cur = lists.get(pubkey);
	if (cur && cur.created_at >= ev.created_at) return undefined;
	lists.delete(pubkey);
	lists.set(pubkey, ev);
	while (lists.size > MAX_LISTS) {
		const oldest = lists.keys().next().value;
		if (oldest === undefined) break;
		lists.delete(oldest);
	}
	return ev;
}

/**
 * その人のフォロー一覧（kind:3）の最新版を読む。インデックスリレーと relays（その人の書き込みリレー）、
 * 既定の読み込みリレーで探す。最初に届いた版で返し（ほかのリレーの返事を待たない）、見つからなければ
 * 前に読んだもの（無ければ undefined）。そのあと、もっと新しい版がほかのリレーから届いたら onNewer に渡す
 */
export async function loadFollowList(
	pubkey: string,
	relays: string[],
	onNewer?: (event: NostrEvent) => void
): Promise<NostrEvent | undefined> {
	const { first } = fetchLatestEarly(
		{ kinds: [FOLLOW_LIST_KIND], authors: [pubkey] },
		{
			relays: [...new Set([...settings.indexRelays, ...relays])],
			withDefault: true,
			timeout: 5000,
			onNewer: (ev) => {
				const newer = rememberList(pubkey, ev);
				if (newer) onNewer?.(newer);
			}
		}
	);
	return rememberList(pubkey, await first) ?? lists.get(pubkey);
}
