// 検索欄に入れた ID（npub・nprofile・note・nevent・naddr・16 進 64 桁）を開く
import { putEvent, putProfileEvent } from '../nostr/cache.svelte';
import { fetchEvents, seenRelays } from '../nostr/client';
import type { InputTarget, Pointer } from '../nostr/links';
import { openEmojiSet } from './emojiInfo.svelte';
import { openView, viewOfPointer } from './nav.svelte';
import { settings } from './settings.svelte';
import { toast } from './ui.svelte';

/** ID の画面を開く。開けない種類なら知らせて false */
export function openPointer(p: Pointer): boolean {
	// 絵文字セット（kind:30030）は、絵文字の一覧を出す（自分のリストに追加できる）
	if (p.type === 'address' && p.kind === 30030) {
		openEmojiSet(`${p.kind}:${p.pubkey}:${p.identifier}`, p.relays);
		return true;
	}
	const view = viewOfPointer(p);
	if (!view) {
		toast(`この種類（kind:${p.type === 'address' ? p.kind : '?'}）はまだ開けません`, true);
		return false;
	}
	openView(view);
	return true;
}

/**
 * 検索欄に入れたものを開く。16 進 64 桁はイベント ID として探し、無ければ公開鍵としてプロフィールを探す。
 * 見つからなければ知らせて false
 */
export async function openInput(target: InputTarget): Promise<boolean> {
	if (target.type === 'secret') {
		toast('秘密鍵（nsec）は検索しません。人に見せたり、どこかに貼ったりしないでください', true);
		return false;
	}
	if (target.type !== 'hex') return openPointer(target);

	const relays = settings.indexRelays;
	// 投稿とプロフィールを同時に探す。投稿が届いたら、ほかのリレーやプロフィールの返事は待たずに開く
	const profilesFetch = fetchEvents({ kinds: [0], authors: [target.hex] }, { relays, withDefault: true, timeout: 6000 });
	const events = await fetchEvents(
		{ ids: [target.hex] },
		{ withDefault: true, timeout: 6000, done: (got) => got.has(target.hex) }
	);
	const event = events.find((e) => e.id === target.hex);
	if (event) {
		putEvent(event);
		return openPointer({ type: 'event', id: event.id, relays: [], author: event.pubkey, kind: event.kind });
	}
	const profiles = await profilesFetch;
	const profile = profiles.filter((e) => e.pubkey === target.hex).sort((a, b) => b.created_at - a.created_at)[0];
	if (profile) {
		putProfileEvent(profile);
		return openPointer({ type: 'profile', pubkey: profile.pubkey, relays: seenRelays(profile.id) });
	}
	toast('その ID の投稿もプロフィールも見つかりませんでした', true);
	return false;
}
