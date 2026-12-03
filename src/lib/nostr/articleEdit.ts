// 長文記事（NIP-23 kind:30023）を書く画面の入力欄と、送るイベントの行き来（状態を持たない関数）。
// 書き直しのときは前の版のタグのうち、この画面で扱わないもの（a・e・ほかのクライアントが足したものなど）を残す。
// 最初に公開した日（published_at）は前の版のものを引き継ぐ
import * as nip19 from 'nostr-tools/nip19';
import { dTag, firstTag, tagValues } from './tags';
import type { EventParams, NostrEvent } from './types';

export const ARTICLE_KIND = 30023;

/** 画面の入力欄 */
export interface ArticleForm {
	title: string;
	content: string;
	summary: string;
	image: string;
	/** タグ（t タグ）。スペースか読点・カンマで区切って書く */
	topics: string;
	/** 記事の名前（d タグ）。最初に公開したあとは変えない */
	d: string;
}

export function emptyArticleForm(): ArticleForm {
	return { title: '', content: '', summary: '', image: '', topics: '', d: '' };
}

/** 公開済みの記事から入力欄を作る（書き直し） */
export function articleFormOf(event: NostrEvent): ArticleForm {
	return {
		title: firstTag(event, 'title')?.[1] ?? '',
		content: event.content,
		summary: firstTag(event, 'summary')?.[1] ?? '',
		image: firstTag(event, 'image')?.[1] ?? '',
		topics: [...new Set(tagValues(event, 't'))].join(' '),
		d: dTag(event)
	};
}

/** 入力したタグを t タグの値にする（# を外し、同じものは1つに。大文字・小文字の違いも同じと見る） */
export function parseTopics(text: string): string[] {
	const seen = new Set<string>();
	const out: string[] = [];
	for (const raw of text.split(/[\s,、，]+/)) {
		const v = raw.replace(/^#+/, '').trim();
		if (!v) continue;
		const key = v.toLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		out.push(v);
	}
	return out;
}

/** 記事の名前に使える形か（空でなく、改行や前後の空白が無い） */
export function isValidD(d: string): boolean {
	return d.length > 0 && d.length <= 200 && d === d.trim() && !/[\r\n\t]/.test(d);
}

/**
 * 新しい記事の名前（d タグ）。タイトルの英数字から作り、足りなければ時刻から作る。
 * 例：「okra を1か月使ってみた」→ okra-1-mo4x2k、「年末のまとめ」→ article-mo4x2k
 */
export function newArticleD(title: string, now = Date.now()): string {
	const slug = title
		.normalize('NFKC')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 40)
		.replace(/-+$/, '');
	const stamp = Math.floor(now / 1000).toString(36);
	return `${slug || 'article'}-${stamp}`;
}

/** この画面で決めるタグ。前の版にあっても入れ替える（alt は前のタイトルのままになるので外す） */
const MANAGED = new Set(['d', 'title', 'summary', 'image', 'published_at', 't', 'p', 'client', 'alt']);
const INLINE_PROFILE = /nostr:(npub1[a-z0-9]+|nprofile1[a-z0-9]+)/gi;

/** 本文中の nostr:npub1… / nostr:nprofile1…（NIP-27 のメンション）の公開鍵。同じものは1つ */
export function articleMentions(content: string): string[] {
	const out = new Set<string>();
	for (const m of content.matchAll(INLINE_PROFILE)) {
		try {
			const decoded = nip19.decode(m[1].toLowerCase());
			if (decoded.type === 'npub') out.add(decoded.data);
			else if (decoded.type === 'nprofile') out.add(decoded.data.pubkey);
		} catch {
			continue;
		}
	}
	return [...out];
}

/**
 * 送る kind:30023 を作る。prev は書き直す前の版（新しい記事なら無し）。
 * client タグはここでは付けない（設定を見て呼ぶ側が足す）
 */
export function buildArticle(form: ArticleForm, prev?: NostrEvent, now = Math.floor(Date.now() / 1000)): EventParams {
	const d = prev ? dTag(prev) : form.d.trim();
	const prevPublished = prev ? Number(firstTag(prev, 'published_at')?.[1]) : NaN;
	const published = Number.isFinite(prevPublished) && prevPublished > 0 ? prevPublished : (prev?.created_at ?? now);
	const title = form.title.trim();
	const summary = form.summary.trim();
	const image = form.image.trim();
	const tags: string[][] = [['d', d]];
	if (title) tags.push(['title', title]);
	if (summary) tags.push(['summary', summary]);
	if (image) tags.push(['image', image]);
	tags.push(['published_at', String(published)]);
	for (const v of parseTopics(form.topics)) tags.push(['t', v]);
	for (const pk of articleMentions(form.content)) tags.push(['p', pk]);
	if (prev) tags.push(...prev.tags.filter((t) => t[0] && !MANAGED.has(t[0])).map((t) => [...t]));
	return {
		kind: ARTICLE_KIND,
		content: form.content,
		tags,
		// リレーには created_at が新しい方が残るので、前の版より後にする
		created_at: Math.max(now, (prev?.created_at ?? 0) + 1)
	};
}
