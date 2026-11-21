import * as nip19 from 'nostr-tools/nip19';
import { relayHint } from './client';
import type { NostrEvent } from './types';

export { decodePointer, type Pointer } from './links';

export function npubOf(pubkey: string): string {
	return nip19.npubEncode(pubkey);
}

export function neventOf(event: NostrEvent): string {
	const hint = relayHint(event.id);
	return nip19.neventEncode({
		id: event.id,
		author: event.pubkey,
		kind: event.kind,
		relays: hint ? [hint] : []
	});
}
