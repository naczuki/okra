import { verifyEvent } from 'nostr-tools/pure';
import { assertCanSign } from '../stores/readOnly';
import { publish, relayHint, withClientTag } from './client';
import { addMyRepost } from './reactions.svelte';
import { addressOf, isAddressable } from './tags';
import type { NostrEvent } from './types';

/** NIP-18：kind:1 は kind:6、それ以外は kind:16 でリポスト */
export async function repost(target: NostrEvent): Promise<NostrEvent> {
	assertCanSign('repost');
	const hint = relayHint(target.id);
	const tags: string[][] = [
		['e', target.id, hint],
		['p', target.pubkey]
	];
	const kind = target.kind === 1 ? 6 : 16;
	if (kind === 16) tags.push(['k', String(target.kind)]);
	// 記事など置き換えられるイベントは a タグも付ける（NIP-18）
	if (isAddressable(target)) tags.push(['a', addressOf(target), hint]);
	// リポストは元イベントの JSON を content に入れない（魚拓にしない。表示側は e タグ／a タグから元イベントを引く）
	const event = await publish({ kind, content: '', tags: withClientTag(tags) });
	addMyRepost(event);
	return event;
}

/** kind:6 / 16 の中身（content の JSON）を取り出す */
export function repostedEvent(event: NostrEvent): NostrEvent | undefined {
	if (!event.content) return undefined;
	try {
		const inner = JSON.parse(event.content) as NostrEvent;
		const eTag = event.tags.find((t) => t[0] === 'e')?.[1];
		if (
			typeof inner?.id === 'string' &&
			typeof inner.pubkey === 'string' &&
			typeof inner.content === 'string' &&
			Array.isArray(inner.tags) &&
			(!eTag || eTag === inner.id) &&
			verifyEvent(inner as never)
		) {
			return inner;
		}
	} catch {
		return undefined;
	}
	return undefined;
}
