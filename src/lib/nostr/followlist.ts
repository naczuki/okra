// NIP-02 のフォロー一覧（kind:3）の中身を扱う、状態を持たない関数。
// フォロー一覧は丸ごと置き換わる形式（新しいものが前のものを上書きする）なので、
// 保存するときは最新版のタグをそのまま残し、p タグだけを足す・外す。content も触らない。
import type { NostrEvent } from './types';
import { t } from '../i18n';

export const FOLLOW_LIST_KIND = 3;

const HEX64 = /^[0-9a-f]{64}$/;

const isFollowTag = (t: string[], pubkey: string) =>
	Array.isArray(t) && t[0] === 'p' && typeof t[1] === 'string' && t[1].toLowerCase() === pubkey;

/** フォローしている人（p タグの公開鍵。重複は除き、並びは一覧のまま） */
export function followsOf(event: NostrEvent | undefined): string[] {
	if (!event) return [];
	const out = new Set<string>();
	for (const t of event.tags) {
		if (!Array.isArray(t) || t[0] !== 'p' || typeof t[1] !== 'string') continue;
		const v = t[1].toLowerCase();
		if (HEX64.test(v)) out.add(v);
	}
	return [...out];
}

/** この一覧の持ち主が pubkey をフォローしているか */
export function isFollowing(event: NostrEvent | undefined, pubkey: string): boolean {
	if (!event) return false;
	const v = pubkey.toLowerCase();
	return event.tags.some((t) => isFollowTag(t, v));
}

/**
 * 呼び名（NIP-02 の petname。p タグの4つ目の値）。フォローしていない・付けていなければ undefined。
 * 同じ人の p タグが何個かあれば、最初に呼び名のあるもの
 */
export function petnameOf(event: NostrEvent | undefined, pubkey: string): string | undefined {
	if (!event) return undefined;
	const v = pubkey.toLowerCase();
	for (const t of event.tags) {
		if (!isFollowTag(t, v)) continue;
		const name = typeof t[3] === 'string' ? t[3].trim() : '';
		if (name) return name;
	}
	return undefined;
}

/**
 * フォローを足す・外したタグの並びを返す（元の配列は変えない）。
 * 足すときは末尾に（NIP-02：新しいフォローは末尾に足して、古い順に並べる）。
 * もうフォローしている・もともとフォローしていないときは changed が false
 */
export function editFollowList(
	tags: string[][],
	pubkey: string,
	follow: boolean
): { tags: string[][]; changed: boolean } {
	const v = pubkey.toLowerCase();
	if (!HEX64.test(v)) throw new Error(t.errors.badPubkey);
	const copy = tags.map((t) => [...t]);
	const present = copy.some((t) => isFollowTag(t, v));
	if (follow) {
		if (present) return { tags: copy, changed: false };
		return { tags: [...copy, ['p', v]], changed: true };
	}
	if (!present) return { tags: copy, changed: false };
	return { tags: copy.filter((t) => !isFollowTag(t, v)), changed: true };
}

/**
 * 何人かのフォローをまとめて外したタグの並びを返す（元の配列は変えない）。
 * フォロー一覧の画面の「編集」→「保存」で使う。もともとフォローしていない人は無視し、1人も外れなければ changed が false
 */
export function removeFollows(tags: string[][], pubkeys: string[]): { tags: string[][]; changed: boolean } {
	let cur = tags.map((t) => [...t]);
	let changed = false;
	for (const pk of pubkeys) {
		const next = editFollowList(cur, pk, false);
		cur = next.tags;
		changed ||= next.changed;
	}
	return { tags: cur, changed };
}

/**
 * ほかの端末での変更を、今の一覧に入れ直す（保存したあとに、元にした版より新しい一覧が遅れて届いたとき）。
 * base（元にした版）と newer（遅れて届いた版）の差、つまりほかの端末で足した・外したユーザーを tags に当てる。
 * こちらで変えたユーザー（mine）はこちらを優先し、保存した版（saved）と同じにする
 * （時計が進んだ端末の版がこちらの保存より新しく残ったときも、こちらの操作が消えないように）。
 * count は、ほかの端末の変更から入れ直したユーザーの数
 */
export function mergeFollowChanges(
	tags: string[][],
	base: string[][],
	newer: string[][],
	saved: string[][],
	mine: Iterable<string>
): { tags: string[][]; changed: boolean; count: number } {
	const own = new Set([...mine].map((p) => p.toLowerCase()));
	const before = new Set(followsOf({ tags: base } as NostrEvent));
	const after = new Set(followsOf({ tags: newer } as NostrEvent));
	const kept = new Set(followsOf({ tags: saved } as NostrEvent));
	let cur = tags.map((t) => [...t]);
	let count = 0;
	let changed = false;
	const apply = (pk: string, follow: boolean, theirs: boolean) => {
		const next = editFollowList(cur, pk, follow);
		cur = next.tags;
		changed ||= next.changed;
		if (next.changed && theirs) count++;
	};
	for (const pk of after) if (!before.has(pk) && !own.has(pk)) apply(pk, true, true);
	for (const pk of before) if (!after.has(pk) && !own.has(pk)) apply(pk, false, true);
	for (const pk of own) apply(pk, kept.has(pk), false);
	return { tags: cur, changed, count };
}

/** 2つの一覧で、フォローしているかどうかが違うユーザー */
export function changedFollows(a: string[][], b: string[][]): string[] {
	const x = new Set(followsOf({ tags: a } as NostrEvent));
	const y = new Set(followsOf({ tags: b } as NostrEvent));
	return [...[...x].filter((p) => !y.has(p)), ...[...y].filter((p) => !x.has(p))];
}
