import * as nip19 from 'nostr-tools/nip19';
import { relayHint } from './client';
import { resolveTagRefs } from './content';
import { plainExcerpt } from './markdown';
import { addressOf, dTag, firstTag, isSafeUrl, tagValues } from './tags';
import type { NostrEvent } from './types';
import { t } from '../i18n';

/** NIP-23 の記事の見出し情報（title / summary / image / published_at / t） */
export interface ArticleMeta {
	title: string;
	summary: string;
	image?: string;
	/** 最初に公開した時刻。無ければ created_at */
	publishedAt: number;
	/** 公開から1分より後に書き直していれば、その時刻（最新の版の created_at）。書き直していなければ無し */
	updatedAt?: number;
	topics: string[];
	address: string;
}

/**
 * 記事の本文。古い nosli のまとめ（2023〜2025年ごろ）は本文が「#[3]\n#[4]…」だけで、
 * 投稿は tags[N] の e タグを指している（NIP-08 の書き方）ので、nostr:nevent に直して引用カードで出す
 */
export function articleContent(event: NostrEvent): string {
	return resolveTagRefs(event.content, event.tags, { keepUnknown: true });
}

export function articleMeta(event: NostrEvent): ArticleMeta {
	const title = firstTag(event, 'title')?.[1]?.trim() || dTag(event) || t.common.untitled;
	const summary = firstTag(event, 'summary')?.[1]?.trim() || plainExcerpt(articleContent(event));
	const image = firstTag(event, 'image')?.[1];
	const tagged = Number(firstTag(event, 'published_at')?.[1]);
	const published = Number.isFinite(tagged) && tagged > 0 ? tagged : event.created_at;
	return {
		title,
		summary,
		image: isSafeUrl(image) ? image : undefined,
		publishedAt: published,
		updatedAt: event.created_at - published > 60 ? event.created_at : undefined,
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

/** まとめたー（https://matometr.naczuki.workers.dev）のまとめと見なす t タグ。まとめたーの一覧と同じ */
const MATOME_TAGS = new Set(['matometr', 'nosli']);

/**
 * まとめたーで開くときの URL。t タグが matometr か nosli の記事（kind:30023）だけ。
 * まとめたーの記事ページは /{naddr}
 */
export function matometrUrl(event: NostrEvent): string | undefined {
	if (!isMatome(event)) return undefined;
	return `https://matometr.naczuki.workers.dev/${naddrOf(event)}`;
}

/** まとめたーで編集するときの URL（まとめたーの編集ページは /edit/{naddr}）。まとめでなければ undefined */
export function matometrEditUrl(event: NostrEvent): string | undefined {
	if (!isMatome(event)) return undefined;
	return `https://matometr.naczuki.workers.dev/edit/${naddrOf(event)}`;
}

function isMatome(event: NostrEvent): boolean {
	return (
		event.kind === 30023 && tagValues(event, 't').some((t) => MATOME_TAGS.has(t.toLowerCase()))
	);
}

/** kind:pubkey:d を分解する */
export function parseAddress(
	address: string
): { kind: number; pubkey: string; identifier: string } | undefined {
	const [kind, pubkey, ...rest] = address.split(':');
	if (!/^\d+$/.test(kind) || !/^[0-9a-f]{64}$/.test(pubkey ?? '')) return undefined;
	return { kind: Number(kind), pubkey, identifier: rest.join(':') };
}
