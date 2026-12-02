// 自分のピン留め（NIP-51 kind:10001）。起動時に読み（session）、投稿の「その他」から足す・外す。
// 保存するときは最新版を取り直し、ほかのクライアントが入れたタグや非公開の項目（content）もそのまま残す
import { fetchLatest, publish, relayHint, replaceableCreatedAt, writeRelays } from './client';
import { addPin, PIN_LIST_KIND, pinnedIdsOf, removePin } from './pinlist';
import type { NostrEvent } from './types';
import { settings } from '../stores/settings.svelte';
import { t } from '../i18n';

export const myPins = $state({
	pubkey: null as string | null,
	/** 今のピン留めのリスト（kind:10001） */
	event: undefined as NostrEvent | undefined,
	/** ピン留めしている投稿の ID（リストの順） */
	ids: [] as string[],
	busy: false
});

function apply(event: NostrEvent | undefined) {
	myPins.event = event;
	myPins.ids = pinnedIdsOf(event);
}

/** 起動時に読んだ自分のリスト（手元より新しいときだけ反映する） */
export function setMyPinList(pubkey: string, event: NostrEvent | undefined) {
	if (myPins.pubkey !== pubkey) {
		myPins.pubkey = pubkey;
		apply(undefined);
	}
	if (event && (!myPins.event || event.created_at > myPins.event.created_at)) apply(event);
}

export function clearMyPins() {
	myPins.pubkey = null;
	apply(undefined);
}

export function isPinnedByMe(id: string): boolean {
	return myPins.ids.includes(id);
}

function ownDataRelays() {
	return { relays: [...new Set([...settings.indexRelays, ...writeRelays()])], withDefault: true };
}

/** 投稿をピン留めする／外す。最新版を取り直してから変更を当てて保存する */
export async function setPinned(note: NostrEvent, pin: boolean): Promise<void> {
	const me = myPins.pubkey;
	if (!me) throw new Error(t.errors.notLoggedIn);
	if (myPins.busy) throw new Error(t.errors.busy);
	myPins.busy = true;
	try {
		const latest = await fetchLatest({ kinds: [PIN_LIST_KIND], authors: [me] }, { ...ownDataRelays(), timeout: 6000 });
		if (!latest && myPins.event) {
			throw new Error(t.errors.savedPinsFailed);
		}
		const base = latest && myPins.event && myPins.event.created_at > latest.created_at ? myPins.event : latest;
		const tags = base ? base.tags.map((t) => [...t]) : [];
		const next = pin ? addPin(tags, note.id, relayHint(note.id) || undefined) : removePin(tags, note.id);
		if (!next.changed) {
			if (myPins.pubkey === me) apply(base);
			return;
		}
		const event = await publish({
			kind: PIN_LIST_KIND,
			content: base?.content ?? '',
			tags: next.tags,
			created_at: replaceableCreatedAt(base)
		});
		if (myPins.pubkey === me) apply(event);
	} finally {
		myPins.busy = false;
	}
}
