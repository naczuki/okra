import { describe, expect, it } from 'vitest';
import * as nip19 from 'nostr-tools/nip19';
import { quotedRefs } from './quotedRefs';
import type { NostrEvent } from './types';

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);
const PK = 'c'.repeat(64);

function ev(content: string, tags: string[][] = []): NostrEvent {
	return { id: 'f'.repeat(64), pubkey: PK, created_at: 0, kind: 1, tags, content, sig: '' };
}

describe('quotedRefs', () => {
	it('q タグ（ID・アドレス）と本文の nevent・naddr を拾い、同じものはまとめる', () => {
		const nevent = nip19.neventEncode({ id: A, relays: ['wss://r.example'], author: PK });
		const naddr = nip19.naddrEncode({ kind: 0, pubkey: PK, identifier: '', relays: [] });
		const refs = quotedRefs(
			ev(`見て nostr:${nevent} と nostr:${naddr}`, [
				['q', A, 'wss://q.example'],
				['q', `30023:${PK}:hello`, 'wss://x.example'],
				['q', `0:${PK}:`]
			])
		);
		expect(refs.map((r) => r.key)).toEqual([A, `30023:${PK}:hello`, `0:${PK}:`]);
		expect(refs[0]).toMatchObject({ type: 'event', relays: ['wss://q.example'], author: PK });
		expect(refs[1]).toMatchObject({ type: 'address', kind: 30023, identifier: 'hello', relays: ['wss://x.example'] });
	});

	it('自分自身・壊れた q タグは入れない', () => {
		expect(quotedRefs(ev('', [['q', 'f'.repeat(64)], ['q', 'xyz'], ['q', B]])).map((r) => r.key)).toEqual([B]);
	});
});
