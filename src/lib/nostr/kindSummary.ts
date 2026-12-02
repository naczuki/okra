// 投稿に貼られた（nostr: で引用された）イベントのうち、本文をそのまま出すと変になるもの
// （リスト・暗号化されたメッセージ・中身の無いもの）を、種類と件数の字にまとめる。
// 暗号化された中身は読まない（他人のものは読めず、自分のものでも引用で広げないため）
import type { IconName } from '../components/Icon.svelte';
import { t } from '../i18n';
import { eventTitle } from './tags';
import type { NostrEvent } from './types';

export interface KindSummary {
	icon: IconName;
	/** 種類の名前（リスト名があれば「リスト「名前」」の形） */
	label: string;
	lines: string[];
	/** 暗号化された部分があるときの一言 */
	locked?: string;
}

/** 本文として出してよい種類（中身が空でもまとめない） */
const TEXT_KINDS = new Set([1, 20, 21, 22, 42, 1068, 1111, 9802]);

function count(event: NostrEvent, name: string): number {
	return event.tags.filter((tag) => tag[0] === name && tag[1]).length;
}

/** 公開のタグの数（中身の種類を問わない）と、暗号化された部分 */
function listParts(event: NostrEvent, names: string[]): Pick<KindSummary, 'lines' | 'locked'> {
	const n = names.reduce((sum, name) => sum + count(event, name), 0);
	const locked = event.content.trim() ? t.embed.privatePart : undefined;
	if (n === 0 && !locked) return { lines: [t.embed.noItems] };
	return { lines: n > 0 || !locked ? [t.embed.publicItems(n)] : [], locked };
}

export function summarizeKind(event: NostrEvent): KindSummary | undefined {
	switch (event.kind) {
		case 3:
			return { icon: 'user', label: t.embed.kindFollows, lines: [t.embed.follows(count(event, 'p'))] };
		case 4:
			return { icon: 'chat', label: t.embed.kindDm, lines: [], locked: t.embed.privateMessage };
		case 13:
		case 1059:
			return { icon: 'lock', label: t.embed.kindGiftWrap, lines: [], locked: t.embed.privateMessage };
		case 10000:
			return { icon: 'mute', label: t.embed.kindMutes, ...listParts(event, ['p', 't', 'word', 'e']) };
		case 10001:
			return { icon: 'pin', label: t.embed.kindPins, lines: [t.embed.notes(count(event, 'e'))] };
		case 10002:
			return { icon: 'relay', label: t.embed.kindRelays, lines: [t.embed.relays(count(event, 'r'))] };
		case 10003:
			return { icon: 'bookmark', label: t.embed.kindBookmarks, ...listParts(event, ['e', 'a', 't', 'r']) };
		case 10030: {
			const lines = [t.embed.emojis(count(event, 'emoji'))];
			const sets = count(event, 'a');
			if (sets > 0) lines.push(t.embed.emojiSets(sets));
			return { icon: 'smile', label: t.embed.kindEmojiList, lines };
		}
		case 30000: {
			const parts = listParts(event, ['p']);
			const users = count(event, 'p');
			return {
				icon: 'list',
				label: `${t.embed.kindFollowSet}「${eventTitle(event)}」`,
				lines: users > 0 ? [t.embed.users(users)] : parts.lines,
				locked: parts.locked
			};
		}
		case 30003:
			return {
				icon: 'bookmark',
				label: `${t.embed.kindBookmarkSet}「${eventTitle(event)}」`,
				...listParts(event, ['e', 'a', 't', 'r'])
			};
	}
	// アドレス指定のもの（30000〜39999）は、知らない種類なら今までどおり njump へのリンクにする（NaddrEmbed）
	if (event.kind !== 0 && event.kind < 30000 && !TEXT_KINDS.has(event.kind) && !event.content.trim()) {
		return { icon: 'code', label: t.embed.kindOther(event.kind), lines: [] };
	}
	return undefined;
}
