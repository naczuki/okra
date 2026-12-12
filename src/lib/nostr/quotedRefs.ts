// イベントが引用しているもの（q タグと、本文の nostr:note・nevent・naddr）。
// JSON のシートの「引用しているイベント」に並べ、1つずつブロードキャストできるようにする（EventInfoDialog.svelte）
import { decodePointer } from './links';
import type { NostrEvent } from './types';

export type QuotedRef =
	| { type: 'event'; key: string; id: string; relays: string[]; author?: string }
	| { type: 'address'; key: string; kind: number; pubkey: string; identifier: string; relays: string[] };

const HEX64 = /^[0-9a-f]{64}$/;
const ADDRESS = /^(\d+):([0-9a-f]{64}):(.*)$/s;
const IN_CONTENT = /nostr:(?:note1|nevent1|naddr1)[02-9ac-hj-np-z]+/g;

/** 引用しているもの。q タグを先に、本文に出てくる順で。同じものは1つにまとめる（自分自身は除く） */
export function quotedRefs(event: NostrEvent): QuotedRef[] {
	const out = new Map<string, QuotedRef>();
	const addEvent = (id: string, relays: string[], author?: string) => {
		if (id === event.id) return;
		const prev = out.get(id);
		if (prev) {
			if (prev.type === 'event' && !prev.author && author) prev.author = author;
			return;
		}
		out.set(id, { type: 'event', key: id, id, relays, author });
	};
	const addAddress = (kind: number, pubkey: string, identifier: string, relays: string[]) => {
		const key = `${kind}:${pubkey}:${identifier}`;
		if (!out.has(key)) out.set(key, { type: 'address', key, kind, pubkey, identifier, relays });
	};
	const relayOf = (r: string | undefined) => (r && /^wss?:\/\//.test(r) ? [r] : []);

	for (const tag of event.tags) {
		if (tag[0] !== 'q' || !tag[1]) continue;
		const value = tag[1];
		if (HEX64.test(value)) {
			addEvent(value, relayOf(tag[2]), tag[3] && HEX64.test(tag[3]) ? tag[3] : undefined);
			continue;
		}
		const m = ADDRESS.exec(value);
		if (m) addAddress(Number(m[1]), m[2], m[3], relayOf(tag[2]));
	}
	for (const m of event.content.matchAll(IN_CONTENT)) {
		const p = decodePointer(m[0]);
		if (p?.type === 'event') addEvent(p.id, p.relays, p.author);
		else if (p?.type === 'address') addAddress(p.kind, p.pubkey, p.identifier, p.relays);
	}
	return [...out.values()];
}
