// イベントの JSON と、受け取ったリレーを出すダイアログ（投稿の「その他」・プロフィール画面から開く）
import { seenRelays } from '../nostr/client';
import type { NostrEvent } from '../nostr/types';

export const eventInfo = $state({
	open: false,
	event: undefined as NostrEvent | undefined,
	/** 見出し（「プロフィール（kind:0）」など。無ければ kind から決める） */
	title: '',
	relays: [] as string[],
	/** 開いたらすぐブロードキャストするイベントの ID（わかる人用モードの ⋯ の「ブロードキャスト」から） */
	broadcastId: ''
});

export function showEventInfo(event: NostrEvent, title = '', broadcast = false) {
	eventInfo.event = event;
	eventInfo.title = title;
	eventInfo.broadcastId = broadcast ? event.id : '';
	eventInfo.relays = seenRelays(event.id);
	eventInfo.open = true;
}

/** 開いている間に、ほかのリレーからも届いたら足す */
export function refreshEventInfoRelays() {
	if (!eventInfo.open || !eventInfo.event) return;
	const next = seenRelays(eventInfo.event.id);
	if (next.length !== eventInfo.relays.length) eventInfo.relays = next;
}

export function closeEventInfo() {
	eventInfo.open = false;
}

/** 表示・コピーする JSON（NIP-01 のイベントの項目だけを、決まった順で） */
export function eventJson(event: NostrEvent): string {
	const { id, pubkey, created_at, kind, tags, content, sig } = event;
	return JSON.stringify({ id, pubkey, created_at, kind, tags, content, sig }, null, 2);
}
