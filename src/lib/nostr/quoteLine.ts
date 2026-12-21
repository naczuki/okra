// 投稿欄の引用の行（返信先・引用元の1行）に出す説明。
// 本文がそのまま読めない種類（チャンネル・プロフィールの JSON、リストなど）は、TL の引用カードと同じく名前や種類の字にする
import { t } from '../i18n';
import { channelUpdateTarget } from './channelEdit';
import { channels } from './channels.svelte';
import { summarizeKind } from './kindSummary';
import { RELEASE_KIND } from './release';
import { sfxTypeOfEvent } from './sfx';
import { eventTitle } from './tags';
import type { NostrEvent } from './types';

function jsonField(content: string, ...keys: string[]): string {
	try {
		const json = JSON.parse(content) as Record<string, unknown>;
		for (const key of keys) {
			const v = json[key];
			if (typeof v === 'string' && v.trim()) return v;
		}
	} catch {
		// JSON でなければ名前なし
	}
	return '';
}

/** チャンネル（kind:40 作成・kind:41 更新）が指す kind:40 の ID */
export function quotedChannelId(e: NostrEvent): string | undefined {
	return e.kind === 40 ? e.id : e.kind === 41 ? channelUpdateTarget(e) : undefined;
}

/** 引用の行の中身：種類の札（ふつうの投稿などは無し）と、そのあとの説明 */
export interface QuoteParts {
	kind?: string;
	/** 説明（題名・名前・本文） */
	text: string;
	/** 題名のあとに続ける補足（チャンネルの説明・リストの件数）。行には text のあとに空白を挟んで出す */
	detail?: string;
}

/** 行に出す説明（題名と補足） */
export const quotePartsText = (p: QuoteParts) => [p.text, p.detail].filter(Boolean).join(' ');

/** 1行の文字だけで言うとき（ブロードキャストのシートの行など）：種類「題名」 補足 */
export function quoteLine(e: NostrEvent): string {
	const p = quoteParts(e);
	if (!p.kind) return p.text;
	const head = p.text ? t.note.quotedNamed(p.kind, p.text) : p.kind;
	return p.detail ? `${head} ${p.detail}` : head;
}

/**
 * 投稿欄の引用の行（返信先・引用元の1行）に出す、種類の札と説明。
 * 札は記事・絵文字セット・プロフィール・チャンネル・リストなど、本文がそのまま読めない種類だけ（2026-12-12 札の形にユーザーと決定）
 */
export function quoteParts(e: NostrEvent): QuoteParts {
	const clean = (x: string) => x.replace(/\s+/g, ' ').trim();
	const tidy = (kind: string | undefined, text: string, detail?: string): QuoteParts => ({
		...(kind ? { kind } : {}),
		text: clean(text),
		...(detail && clean(detail) ? { detail: clean(detail) } : {})
	});
	const sfx = sfxTypeOfEvent(e);
	if (e.kind === 30023) return tidy(t.note.article, eventTitle(e));
	if (e.kind === 30030) return tidy(t.embed.kindEmojiSet, eventTitle(e));
	if (e.kind === 30311) return tidy(t.embed.kindLive, eventTitle(e));
	if (e.kind === RELEASE_KIND) return tidy(t.note.release, eventTitle(e));
	if (sfx) return tidy(sfx === 'song' ? t.embed.kindSfxSong : t.embed.kindSfxPack, eventTitle(e));
	if (e.kind === 40 || e.kind === 41) {
		// 読み込めていれば最新の名前（作成者の kind:41 を反映したもの）、まだなら貼ったイベントの中身から
		const id = quotedChannelId(e);
		const info = id ? channels.get(id) : undefined;
		const name = info?.name || jsonField(e.content, 'name') || t.common.unnamedChannel;
		const about = info ? info.about : jsonField(e.content, 'about');
		return tidy(e.kind === 41 ? t.channel.embedKindUpdate : t.channel.embedKind, name, about);
	}
	// リアクション・リポストそのものを引用・返信するとき：中身（絵文字・元の投稿の JSON）だけでは何か分からないので札を付ける
	if (e.kind === 7) return tidy(t.note.whatReaction, e.content);
	if (e.kind === 6 || e.kind === 16) return tidy(t.note.whatRepost, '');
	if (e.kind === 0) return tidy(t.embed.kindProfile, jsonField(e.content, 'display_name', 'name'));
	if (e.kind === 30000 || e.kind === 30003) {
		const s = summarizeKind(e);
		const kind = e.kind === 30000 ? t.embed.kindFollowSet : t.embed.kindBookmarkSet;
		return tidy(kind, eventTitle(e), [...(s?.lines ?? []), s?.locked].filter(Boolean).join(' '));
	}
	const s = summarizeKind(e);
	if (s) return tidy(s.label, [...s.lines, s.locked].filter(Boolean).join(' '));
	// 知らない種類のアドレス指定のもの（naddr を貼ったときなど）は、中身が読める文とは限らないので種類と題名
	if (e.kind >= 30000 && e.kind < 40000) return tidy(`kind:${e.kind}`, eventTitle(e));
	return tidy(undefined, e.content);
}
