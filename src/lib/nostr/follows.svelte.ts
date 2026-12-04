// フォロー・フォロー解除（NIP-02 kind:3）と、ほかの人のフォロー一覧。
//
// フォロー一覧は丸ごと置き換わる形式なので、保存の直前に最新版を取り、p タグだけを足す・外す
// （content とほかのタグはそのまま残す）。最新版が取れないのに手元にはフォローがあるとき、
// 取れた版が手元で知っているものより古いときは、フォローが消えてしまわないよう保存しない。
import { fetchLatest, fetchLatestEarly, publish, replaceableCreatedAt } from './client';
import { editFollowList, FOLLOW_LIST_KIND, removeFollows } from './followlist';
import { applyOwnContacts, ownContactsInfo, ownDataRelays, session } from './session.svelte';
import type { NostrEvent } from './types';
import { settings } from '../stores/settings.svelte';
import { t } from '../i18n';

export const followState = $state({ busy: false });

/** pubkey をフォローする（follow が true）・フォローを外す。変えなくてよかったときは false を返す */
export async function setFollowing(pubkey: string, follow: boolean): Promise<boolean> {
	if (pubkey === session.pubkey) throw new Error(t.errors.cannotFollowSelf);
	return saveFollowList((tags) => editFollowList(tags, pubkey, follow));
}

/** 何人かのフォローをまとめて外す（フォロー一覧の画面の「編集」→「保存」）。保存は1回だけ。変えなくてよかったときは false */
export async function removeFollowing(pubkeys: string[]): Promise<boolean> {
	return saveFollowList((tags) => removeFollows(tags, pubkeys));
}

/** 最新のフォロー一覧のタグを edit で変えて保存する。変えなくてよかったときは false を返す */
async function saveFollowList(
	edit: (tags: string[][]) => { tags: string[][]; changed: boolean }
): Promise<boolean> {
	const me = session.pubkey;
	if (!me) throw new Error(t.errors.notLoggedIn);
	if (followState.busy) throw new Error(t.errors.busy);
	followState.busy = true;
	try {
		const fetched = await fetchLatest(
			{ kinds: [FOLLOW_LIST_KIND], authors: [me] },
			{ ...ownDataRelays(), timeout: 6000 }
		);
		if (session.pubkey !== me) throw new Error(t.errors.accountChanged);
		const latest = fetched && fetched.pubkey === me && fetched.kind === FOLLOW_LIST_KIND ? fetched : undefined;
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
		return true;
	} finally {
		followState.busy = false;
	}
}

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
