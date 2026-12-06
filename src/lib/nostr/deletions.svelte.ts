// NIP-09 の削除要求（kind:5）。
// 削除要求の作者と、消す対象の作者が同じときだけ「削除された」とみなす（NIP-09 の MUST）。
import { SvelteMap } from 'svelte/reactivity';
import { publish, relayHint, seenRelays, subscribe, type Subscription } from './client';
import { inboxRelays } from './cache.svelte';
import { auth } from '../stores/auth.svelte';
import { addressOf, isAddressable } from './tags';
import type { NostrEvent } from './types';
import { t } from '../i18n';

/** イベント ID -> 削除要求を出した pubkey */
const deletedIds = new SvelteMap<string, string>();
/** アドレス -> 削除要求を出した pubkey と時刻（その時刻までの版が対象） */
const deletedAddresses = new SvelteMap<string, { pubkey: string; at: number }>();

export function registerDeletion(request: NostrEvent) {
	if (request.kind !== 5) return;
	for (const t of request.tags) {
		if (t[0] === 'e' && t[1]) deletedIds.set(t[1], request.pubkey);
		if (t[0] === 'a' && t[1]) {
			const [, author] = t[1].split(':');
			// a タグはアドレスの作者が削除要求の作者と同じものだけ
			if (author !== request.pubkey) continue;
			const current = deletedAddresses.get(t[1]);
			if (!current || current.at < request.created_at) {
				deletedAddresses.set(t[1], { pubkey: request.pubkey, at: request.created_at });
			}
		}
	}
}

export function isDeleted(event: NostrEvent): boolean {
	if (deletedIds.get(event.id) === event.pubkey) return true;
	if (isAddressable(event)) {
		const d = deletedAddresses.get(addressOf(event));
		return !!d && d.pubkey === event.pubkey && event.created_at <= d.at;
	}
	return false;
}

/** 投稿欄から送る種類（ノート・チャンネル・投票・コメント）。送るときに宛先の受信箱リレーにも送っている */
const POST_KINDS = new Set([1, 42, 1068, 1111]);

/**
 * 削除要求の送り先（自分の書き込みリレーに足す分）。
 * 消すイベントを受け取ったリレー（チャンネルのリレーなど、書き込みリレー以外に送ったものも含む）と、
 * 宛先（p タグ）の人の読み込みリレー。投稿のときに相手の受信箱にも送っているので、削除もそこへ届ける。
 * 宛先を調べるのは投稿欄から送る種類だけ（フォローセットなど p タグが名簿のものは調べない）
 */
export async function deletionRelays(targets: NostrEvent[]): Promise<string[]> {
	const seen = targets.flatMap((t) => seenRelays(t.id));
	const recipients = targets
		.filter((t) => POST_KINDS.has(t.kind))
		.flatMap((t) =>
			t.tags.filter((tag) => tag[0] === 'p' && tag[1] && tag[1] !== auth.pubkey).map((tag) => tag[1])
		);
	const inbox = await inboxRelays(recipients).catch(() => []);
	return [...new Set([...seen, ...inbox])];
}

/** 自分のイベントの削除要求を送る（記事など置き換えられるものは a タグも付ける） */
export async function deleteEvents(targets: NostrEvent[], reason = ''): Promise<NostrEvent> {
	if (targets.length === 0) throw new Error(t.errors.nothingToDelete);
	const tags: string[][] = [];
	const kinds = new Set<number>();
	for (const t of targets) {
		tags.push(['e', t.id, relayHint(t.id)]);
		if (isAddressable(t)) tags.push(['a', addressOf(t), relayHint(t.id)]);
		kinds.add(t.kind);
	}
	for (const k of kinds) tags.push(['k', String(k)]);
	const request = await publish({ kind: 5, content: reason, tags }, { relays: await deletionRelays(targets) });
	registerDeletion(request);
	return request;
}

let live: Subscription | undefined;

/** ほかの端末で消したものもすぐ反映する */
export function watchOwnDeletions(pubkey: string) {
	live?.close();
	live = subscribe(
		{ kinds: [5], authors: [pubkey], since: Math.floor(Date.now() / 1000) },
		registerDeletion
	);
}

export function clearDeletions() {
	live?.close();
	live = undefined;
	deletedIds.clear();
	deletedAddresses.clear();
}
