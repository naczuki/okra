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

export function quoteLine(e: NostrEvent): string {
	let text: string;
	const named = (label: string) => `${label}「${eventTitle(e)}」`;
	const sfx = sfxTypeOfEvent(e);
	if (e.kind === 30023) text = named(t.note.article);
	else if (e.kind === 30030) text = named(t.embed.kindEmojiSet);
	else if (e.kind === 30311) text = named(t.embed.kindLive);
	else if (e.kind === RELEASE_KIND) text = named(t.note.release);
	else if (sfx) text = named(sfx === 'song' ? t.embed.kindSfxSong : t.embed.kindSfxPack);
	else if (e.kind === 40 || e.kind === 41) {
		// 読み込めていれば最新の名前（作成者の kind:41 を反映したもの）、まだなら貼ったイベントの中身から
		const id = quotedChannelId(e);
		const info = id ? channels.get(id) : undefined;
		const name = info?.name || jsonField(e.content, 'name') || t.common.unnamedChannel;
		const about = info ? info.about : jsonField(e.content, 'about');
		const label = e.kind === 41 ? t.channel.embedKindUpdate : t.channel.embedKind;
		text = `${label}「${name}」${about ? ` ${about}` : ''}`;
	} else if (e.kind === 0) {
		const name = jsonField(e.content, 'display_name', 'name');
		text = name ? `${t.embed.kindProfile}「${name}」` : t.embed.kindProfile;
	} else {
		const s = summarizeKind(e);
		if (s) text = [s.label, ...s.lines, s.locked].filter(Boolean).join(' ');
		// 知らない種類のアドレス指定のもの（naddr を貼ったときなど）は、中身が読める文とは限らないので種類と題名
		else if (e.kind >= 30000 && e.kind < 40000) text = named(t.embed.kindOther(e.kind));
		else text = e.content;
	}
	return text.replace(/\s+/g, ' ').trim();
}
