import * as nip19 from 'nostr-tools/nip19';
import { relayHint } from './client';
import type { NostrEvent } from './types';

export type Pointer =
	| { type: 'profile'; pubkey: string; relays: string[] }
	| { type: 'event'; id: string; relays: string[]; author?: string; kind?: number }
	| { type: 'address'; kind: number; pubkey: string; identifier: string; relays: string[] };

/** npub / nprofile / note / nevent / naddr（nostr: 付きも可）を読む */
export function decodePointer(input: string): Pointer | undefined {
	const s = input.trim().replace(/^nostr:/, '');
	try {
		const d = nip19.decode(s);
		switch (d.type) {
			case 'npub':
				return { type: 'profile', pubkey: d.data, relays: [] };
			case 'nprofile':
				return { type: 'profile', pubkey: d.data.pubkey, relays: d.data.relays ?? [] };
			case 'note':
				return { type: 'event', id: d.data, relays: [] };
			case 'nevent':
				return {
					type: 'event',
					id: d.data.id,
					relays: d.data.relays ?? [],
					author: d.data.author,
					kind: d.data.kind
				};
			case 'naddr':
				return {
					type: 'address',
					kind: d.data.kind,
					pubkey: d.data.pubkey,
					identifier: d.data.identifier,
					relays: d.data.relays ?? []
				};
		}
	} catch {
		// 読めないものは無視
	}
	return undefined;
}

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
