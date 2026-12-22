import { verifyEvent } from 'nostr-tools/pure';
import { assertCanSign } from '../stores/readOnly';
import { authorWriteRelays } from './cache.svelte';
import { publish, readRelays, relayHint, withClientTag } from './client';
import { addMyRepost } from './reactions.svelte';
import { addressOf, isAddressable } from './tags';
import type { NostrEvent } from './types';

/** NIP-18：kind:1 は kind:6、それ以外は kind:16 でリポスト */
export async function repost(target: NostrEvent): Promise<NostrEvent> {
	assertCanSign('repost');
	const hint = await repostRelayHint(target);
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

/**
 * リポストの e タグ・a タグに入れるリレー（NIP-18 では e タグのリレー URL は必ず入れる）。
 * 受け取ったリレーが分からないとき（リポストや引用の中身から開いたものなど）は、
 * 元の投稿を書いた人の書き込みリレー（kind:10002）、それも分からなければ自分の読み込みリレー（元の投稿はたいていそこから取ってきている）を入れる。
 * 書いた人のリレーリストはふつう覚えてあるので、問い合わせが要るときも短く切る
 */
async function repostRelayHint(target: NostrEvent): Promise<string> {
	const seen = relayHint(target.id);
	if (seen) return seen;
	try {
		const author = (await authorWriteRelays([target.pubkey], 2000)).get(target.pubkey)?.[0];
		if (author) return author;
	} catch {
		// 分からなければ自分の読み込みリレーへ
	}
	return readRelays()[0] ?? '';
}

/** kind:6 / 16 の中身（content の JSON）を取り出す */
export function repostedEvent(event: NostrEvent): NostrEvent | undefined {
	let inner = reposted.get(event);
	if (inner === undefined) {
		inner = readReposted(event) ?? null;
		reposted.set(event, inner);
	}
	return inner ?? undefined;
}

/** 確かめ終えたリポストの中身（中身が無い・正しくないものは null）。署名の確かめは重いので、イベントごとに1回だけにする */
const reposted = new WeakMap<NostrEvent, NostrEvent | null>();

function readReposted(event: NostrEvent): NostrEvent | undefined {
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
