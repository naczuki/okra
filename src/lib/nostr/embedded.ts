// JSON の文字列で別のイベントに埋め込まれたイベント（リポストの content、ザップの受領書の description）を読む。
// 外側のイベントはリレーから届いたときに署名と形を確かめているが、埋め込まれた中身は確かめていないので、
// tags が配列でない・中に null があるなど、どんな形のものも来る。そのまま使うと例外になり、
// 壊れた受領書1件で通知タブが空になっていた（2026-12-22）。ここで形を揃えてから使う
import type { NostrEvent } from './types';

/** tags を「文字列の配列」の配列だけにする。全部そうなら同じものを返す */
function cleanTags(tags: unknown[]): string[][] {
	const ok = (t: unknown): t is string[] => Array.isArray(t) && t.every((v) => typeof v === 'string');
	return tags.every(ok) ? tags : tags.filter(ok);
}

/**
 * 埋め込まれたイベントを読む。JSON でない・オブジェクトでない・tags が配列でないものは undefined。
 * 署名は確かめていない（出す・隠すの判断や、金額・コメントの表示にだけ使う）。
 * tags は文字列の配列だけ、content は文字列だけにする。pubkey・id・kind は文字列・数でないことがある
 */
export function parseEmbedded(json: string | undefined): NostrEvent | undefined {
	if (!json) return undefined;
	let data: unknown;
	try {
		data = JSON.parse(json);
	} catch {
		return undefined;
	}
	if (!data || typeof data !== 'object') return undefined;
	const inner = data as NostrEvent;
	if (!Array.isArray(inner.tags)) return undefined;
	const tags = cleanTags(inner.tags);
	if (tags === inner.tags && typeof inner.content === 'string') return inner;
	return { ...inner, tags, content: typeof inner.content === 'string' ? inner.content : '' };
}

/** 読んだリポストの中身。ミュートの判定などで何度も聞かれるので、イベントごとに覚えておく */
const repostContents = new WeakMap<NostrEvent, NostrEvent | null>();

/** リポスト（kind:6・16）の content に入っている元の投稿（署名は確かめていない）。無ければ undefined */
export function repostContent(event: NostrEvent): NostrEvent | undefined {
	let inner = repostContents.get(event);
	if (inner === undefined) {
		inner = parseEmbedded(event.content) ?? null;
		repostContents.set(event, inner);
	}
	return inner ?? undefined;
}
