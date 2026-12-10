// 種類ごとのミュート（NIP-51 の Kind mute sets、kind:30007。d タグが kind の数字、p タグがミュートする人）。
// プロフィールの「その他」の「リポストをミュート」（kind:6 と 16）と「リアクションをミュート」（kind:7）に使う。
// ミュートリスト（kind:10000）と同じく、読むときは公開・非公開の両方を読み、足すときは非公開（NIP-44）にする。
// 保存するときは最新版を取り直し、ほかのクライアントが入れた項目もそのまま残す
import { SvelteMap } from 'svelte/reactivity';
import { fetchEvents, publish, replaceableCreatedAt, writeRelays } from './client';
import { addMuteItem, muteItemsOf, removeMuteItem } from './mutelist';
import { encryptPrivateTags } from './privateItems';
import { cachedPrivateTags, decryptPrivateTagsCached, rememberPrivateTags } from './privateCache';
import { dTag } from './tags';
import type { NostrEvent } from './types';
import { settings } from '../stores/settings.svelte';
import { t } from '../i18n';

export const KIND_MUTE_SET_KIND = 30007;

/** okra が使う種類のまとまり */
export type KindMuteGroup = 'repost' | 'reaction';
export const KIND_MUTE_GROUPS: Record<KindMuteGroup, string[]> = {
	// リポスト（NIP-18）：kind:6 と、ほかの種類のリポスト kind:16
	repost: ['6', '16'],
	// リアクション（NIP-25）
	reaction: ['7']
};
const ALL_DS = [...KIND_MUTE_GROUPS.repost, ...KIND_MUTE_GROUPS.reaction];

/** kind（の数字の文字列）→ その種類をミュートしている人 */
const mutedByKind = new SvelteMap<string, ReadonlySet<string>>();

export const kindMuteState = $state({ pubkey: null as string | null, busy: false });

interface Entry {
	event: NostrEvent;
	/** 復号した非公開の項目。復号できていなければ undefined（保存しない） */
	priv?: string[][];
}
const entries = new Map<string, Entry>();

function rebuild(d: string) {
	const e = entries.get(d);
	if (!e) {
		mutedByKind.delete(d);
		return;
	}
	const pub = muteItemsOf(e.event.tags).pubkeys;
	const priv = muteItemsOf(e.priv ?? []).pubkeys;
	mutedByKind.set(d, new Set([...pub, ...priv]));
}

/** その種類のイベントを、作った人でミュートしているか（except はプロフィール画面のその人。ミュートと同じく出す） */
export function isKindMuted(event: NostrEvent, except?: string): boolean {
	if (event.pubkey === except) return false;
	return mutedByKind.get(String(event.kind))?.has(event.pubkey) ?? false;
}

/** この人のリポスト（リアクション）をミュートしているか。まとまりのどれか1つにでも入っていれば true */
export function isGroupMuted(pubkey: string, group: KindMuteGroup): boolean {
	return KIND_MUTE_GROUPS[group].some((d) => mutedByKind.get(d)?.has(pubkey));
}

/** 取得した自分の kind:30007 を反映する（使う d のものだけ。手元より古い版は使わない） */
export async function loadKindMutes(pubkey: string, events: NostrEvent[]) {
	if (kindMuteState.pubkey !== pubkey) clearKindMutes();
	kindMuteState.pubkey = pubkey;
	for (const ev of events) {
		const d = dTag(ev);
		if (ev.kind !== KIND_MUTE_SET_KIND || ev.pubkey !== pubkey || !ALL_DS.includes(d)) continue;
		const cur = entries.get(d);
		if (cur && cur.event.created_at >= ev.created_at) continue;
		// 前に復号した版なら、署名アプリに依頼せずに端末に覚えた中身を使う（privateCache.ts）
		const known = cachedPrivateTags(ev, pubkey);
		if (known) {
			entries.set(d, { event: ev, priv: known });
			rebuild(d);
			continue;
		}
		// 公開の項目はすぐ反映し、非公開の項目は復号できたら反映する
		entries.set(d, { event: ev });
		rebuild(d);
		decryptPrivateTagsCached(ev, pubkey).then(
			(priv) => {
				if (kindMuteState.pubkey !== pubkey || entries.get(d)?.event.id !== ev.id) return;
				entries.set(d, { event: ev, priv });
				rebuild(d);
			},
			() => {
				// 読めないものは公開の項目だけで隠す（保存のときにもう一度復号を試す）
			}
		);
	}
}

export function clearKindMutes() {
	kindMuteState.pubkey = null;
	kindMuteState.busy = false;
	entries.clear();
	mutedByKind.clear();
}

function ownDataRelays() {
	return { relays: [...new Set([...settings.indexRelays, ...writeRelays()])], withDefault: true };
}

/**
 * この人のリポスト（リアクション）をミュートする／解除する。まとまりの d ごとに、最新版を取り直してから変えて保存する。
 * 足すのは非公開、外すのは公開・非公開の両方から
 */
export async function setGroupMuted(pubkey: string, group: KindMuteGroup, mute: boolean): Promise<void> {
	const me = kindMuteState.pubkey;
	if (!me) throw new Error(t.errors.notLoggedIn);
	if (kindMuteState.busy) throw new Error(t.errors.busy);
	kindMuteState.busy = true;
	try {
		const ds = KIND_MUTE_GROUPS[group];
		const latest = await fetchEvents(
			{ kinds: [KIND_MUTE_SET_KIND], authors: [me], '#d': ds },
			{ ...ownDataRelays(), timeout: 6000 }
		);
		for (const d of ds) {
			const fetched = latest
				.filter((e) => e.pubkey === me && dTag(e) === d)
				.sort((a, b) => b.created_at - a.created_at)[0];
			const local = entries.get(d);
			if (!fetched && local) {
				throw new Error(
					t.errors.savedKindMutesFailed
				);
			}
			const base = local && fetched && local.event.created_at > fetched.created_at ? local.event : fetched;
			// 非公開の項目が読めないまま保存すると消えてしまうので、必ず復号してから変える
			let priv: string[][] = [];
			if (base) priv = local?.event.id === base.id && local.priv ? local.priv : await decryptPrivateTagsCached(base, me);
			const pub = base ? base.tags.map((t) => [...t]) : [['d', d]];
			const next = mute ? addMuteItem(pub, priv, 'p', pubkey) : removeMuteItem(pub, priv, 'p', pubkey);
			if (!next.changed) {
				if (base) {
					entries.set(d, { event: base, priv });
					rebuild(d);
				}
				continue;
			}
			const content = await encryptPrivateTags(next.privateTags, me, t.errors.whatMutePrivate);
			const event = await publish({
				kind: KIND_MUTE_SET_KIND,
				content,
				tags: next.publicTags,
				created_at: replaceableCreatedAt(base)
			});
			rememberPrivateTags(event, me, next.privateTags);
			if (kindMuteState.pubkey !== me) return;
			entries.set(d, { event, priv: next.privateTags });
			rebuild(d);
		}
	} finally {
		kindMuteState.busy = false;
	}
}
