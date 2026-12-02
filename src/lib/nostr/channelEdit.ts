// チャンネル（NIP-28）の名前・説明・画像の編集：画面の入力欄と kind:41 の行き来（状態を持たない関数）。
// 保存するときは kind:40 と作成者の最新の kind:41 を読み直し、その JSON にこの画面で変えた項目だけを書く
// （リレーの指定など、この画面に無い項目やほかのクライアントが足した項目を消さないため）
import type { NostrEvent } from './types';

/** 画面の入力欄 */
export interface ChannelForm {
	name: string;
	about: string;
	picture: string;
}

export const CHANNEL_FIELDS = ['name', 'about', 'picture'] as const;
export type ChannelField = (typeof CHANNEL_FIELDS)[number];

const HEX64_RE = /^[0-9a-f]{64}$/;

/** kind:40 / kind:41 の content を読む（読めない・オブジェクトでないときは空） */
export function channelJson(content: string | undefined): Record<string, unknown> {
	if (!content) return {};
	try {
		const v = JSON.parse(content) as unknown;
		return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
	} catch {
		return {};
	}
}

/** kind:41 が指しているチャンネル（kind:40 の ID）。root の印があればそれ、無ければ最初の e タグ */
export function channelUpdateTarget(event: NostrEvent): string | undefined {
	const es = event.tags.filter((t) => t[0] === 'e' && t[1] && HEX64_RE.test(t[1]));
	return (es.find((t) => t[3] === 'root') ?? es[0])?.[1];
}

/** 作成者による、このチャンネルの最新の kind:41（NIP-28：作成者以外のものは無視） */
export function latestChannelUpdate(create: NostrEvent, events: NostrEvent[]): NostrEvent | undefined {
	return events
		.filter((e) => e.kind === 41 && e.pubkey === create.pubkey && channelUpdateTarget(e) === create.id)
		.sort((a, b) => b.created_at - a.created_at)[0];
}

/** いまのチャンネルの JSON（kind:40 の上に最新の kind:41 を重ねたもの） */
export function currentChannelJson(create: NostrEvent, update?: NostrEvent): Record<string, unknown> {
	return { ...channelJson(create.content), ...channelJson(update?.content) };
}

/** JSON から入力欄の値を作る（文字でないものは空） */
export function channelFormOf(json: Record<string, unknown>): ChannelForm {
	const str = (v: unknown) => (typeof v === 'string' ? v : '');
	return { name: str(json.name), about: str(json.about), picture: str(json.picture) };
}

/** 開いたときから変えた項目 */
export function changedChannelFields(initial: ChannelForm, form: ChannelForm): ChannelField[] {
	return CHANNEL_FIELDS.filter((k) => initial[k] !== form[k]);
}

/** 変えた項目だけを JSON に書く。名前・画像は前後の空白を落とす。説明・画像を空にしたら空文字を書く（前の値に戻らないように） */
export function applyChannelForm(
	json: Record<string, unknown>,
	form: ChannelForm,
	changed: readonly ChannelField[]
): Record<string, unknown> {
	const out = { ...json };
	for (const k of changed) out[k] = k === 'about' ? form[k] : form[k].trim();
	return out;
}

/** kind:41 のタグ：チャンネルを指す e タグ（root）と、前の kind:41 の e 以外のタグ（t など） */
export function channelUpdateTags(createId: string, relay: string | undefined, prev?: NostrEvent): string[][] {
	const rest = prev?.tags.filter((t) => t[0] !== 'e') ?? [];
	return [['e', createId, relay ?? '', 'root'], ...rest];
}
