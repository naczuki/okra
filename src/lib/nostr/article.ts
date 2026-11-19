import * as nip19 from 'nostr-tools/nip19';
import { relayHint } from './client';
import { plainExcerpt } from './markdown';
import { addressOf, dTag, firstTag, isSafeUrl, tagValues } from './tags';
import type { NostrEvent } from './types';

/** NIP-23 の記事の見出し情報（title / summary / image / published_at / t） */
export interface ArticleMeta {
	title: string;
	summary: string;
	image?: string;
	/** 最初に公開した時刻。無ければ created_at */
	publishedAt: number;
	topics: string[];
	address: string;
}

export function articleMeta(event: NostrEvent): ArticleMeta {
	const title = firstTag(event, 'title')?.[1]?.trim() || dTag(event) || '(無題)';
	const summary = firstTag(event, 'summary')?.[1]?.trim() || plainExcerpt(event.content);
	const image = firstTag(event, 'image')?.[1];
	const published = Number(firstTag(event, 'published_at')?.[1]);
	return {
		title,
		summary,
		image: isSafeUrl(image) ? image : undefined,
		publishedAt: Number.isFinite(published) && published > 0 ? published : event.created_at,
		topics: [...new Set(tagValues(event, 't'))].slice(0, 5),
		address: addressOf(event)
	};
}

export function naddrOf(event: NostrEvent): string {
	const hint = relayHint(event.id);
	return nip19.naddrEncode({
		kind: event.kind,
		pubkey: event.pubkey,
		identifier: dTag(event),
		relays: hint ? [hint] : []
	});
}

/** kind:pubkey:d を分解する */
export function parseAddress(
	address: string
): { kind: number; pubkey: string; identifier: string } | undefined {
	const [kind, pubkey, ...rest] = address.split(':');
	if (!/^\d+$/.test(kind) || !/^[0-9a-f]{64}$/.test(pubkey ?? '')) return undefined;
	return { kind: Number(kind), pubkey, identifier: rest.join(':') };
}
