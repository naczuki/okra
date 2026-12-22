/**
 * 投票（NIP-88）。投票そのものは kind:1068、回答は kind:1018。
 * https://github.com/nostr-protocol/nips/blob/master/88.md
 */
import { capHints } from './relays';
import type { EventParams, NostrEvent } from './types';
import { t } from '../i18n';

export const POLL_KIND = 1068;
export const POLL_RESPONSE_KIND = 1018;

/** 作るときの選択肢の数 */
export const POLL_MIN_OPTIONS = 2;
export const POLL_MAX_OPTIONS = 10;
/** 投票に書かれた relay タグのうち、使う数（書いた人が決めるので、いくつでも書ける） */
export const POLL_MAX_RELAYS = 10;

export interface PollOption {
	id: string;
	label: string;
}

export interface PollInfo {
	options: PollOption[];
	/** polltype が無いものは singlechoice として扱う（NIP-88） */
	multiple: boolean;
	/** 締め切り（unix 秒）。無ければ undefined */
	endsAt?: number;
	/** 回答を送ってほしいリレー（relay タグ。wss:// のもの。POLL_MAX_RELAYS 個まで） */
	relays: string[];
}

export function parsePoll(event: NostrEvent): PollInfo {
	const options: PollOption[] = [];
	const seen = new Set<string>();
	for (const t of event.tags) {
		if (t[0] !== 'option' || !t[1] || seen.has(t[1])) continue;
		seen.add(t[1]);
		options.push({ id: t[1], label: t[2] ?? '' });
	}
	const type = event.tags.find((t) => t[0] === 'polltype')?.[1];
	const endsRaw = event.tags.find((t) => t[0] === 'endsAt')?.[1];
	const endsAt = endsRaw && /^\d+$/.test(endsRaw) ? Number(endsRaw) : undefined;
	const relays = capHints(
		[event.tags.filter((t) => t[0] === 'relay' && /^wss?:\/\//.test(t[1] ?? '')).map((t) => t[1])],
		POLL_MAX_RELAYS
	);
	return { options, multiple: type === 'multiplechoice', endsAt, relays };
}

export function pollEnded(poll: PollInfo, now: number): boolean {
	return poll.endsAt !== undefined && now > poll.endsAt;
}

/**
 * 回答（kind:1018）で選ばれた選択肢。選択肢に無い ID は数えない。
 * ひとつだけ選ぶ投票は最初の 1 つ、複数選択は重なりを除いた全部（NIP-88 の Poll Types）
 */
export function responseChoices(poll: PollInfo, response: NostrEvent): string[] {
	const valid = new Set(poll.options.map((o) => o.id));
	const ids: string[] = [];
	for (const t of response.tags) {
		if (t[0] !== 'response' || !t[1] || !valid.has(t[1]) || ids.includes(t[1])) continue;
		ids.push(t[1]);
		if (!poll.multiple) break;
	}
	return ids;
}

export interface PollTally {
	/** 選択肢の ID → 選んだユーザー（新しく投票した順） */
	voters: Map<string, string[]>;
	/** 数えた回答（ユーザー → その回答） */
	responses: Map<string, NostrEvent>;
	/** 投票したユーザーの数 */
	total: number;
}

/**
 * 集計。1 ユーザー 1 件で、締め切りまでのうち一番新しい回答を数える（NIP-88 の Counting Results）。
 * 選べる選択肢が 1 つも無い回答は数えない（その前の回答も使わない）
 */
export function tallyPoll(pollId: string, poll: PollInfo, responses: Iterable<NostrEvent>): PollTally {
	const latest = new Map<string, NostrEvent>();
	for (const r of responses) {
		if (r.kind !== POLL_RESPONSE_KIND) continue;
		if (!r.tags.some((t) => t[0] === 'e' && t[1] === pollId)) continue;
		if (poll.endsAt !== undefined && r.created_at > poll.endsAt) continue;
		const prev = latest.get(r.pubkey);
		if (!prev || r.created_at > prev.created_at || (r.created_at === prev.created_at && r.id > prev.id)) {
			latest.set(r.pubkey, r);
		}
	}
	const voters = new Map<string, string[]>(poll.options.map((o) => [o.id, []]));
	const counted = new Map<string, NostrEvent>();
	const ordered = [...latest.values()].sort((a, b) => b.created_at - a.created_at);
	for (const r of ordered) {
		const choices = responseChoices(poll, r);
		if (choices.length === 0) continue;
		counted.set(r.pubkey, r);
		for (const id of choices) voters.get(id)!.push(r.pubkey);
	}
	return { voters, responses: counted, total: counted.size };
}

/** 回答（kind:1018）。e タグに投票の ID、response タグに選んだ選択肢 */
export function buildPollResponse(pollId: string, choices: string[], relayHint = ''): EventParams {
	return {
		kind: POLL_RESPONSE_KIND,
		content: '',
		tags: [['e', pollId, ...(relayHint ? [relayHint] : [])], ...choices.map((id) => ['response', id])]
	};
}

/** 作るときの期限の選択肢（秒。0 は期限なし） */
export const POLL_DURATIONS: { seconds: number; label: string }[] = [
	{ seconds: 60 * 60, label: t.composer.pollDuration1h },
	{ seconds: 6 * 60 * 60, label: t.composer.pollDuration6h },
	{ seconds: 12 * 60 * 60, label: t.composer.pollDuration12h },
	{ seconds: 24 * 60 * 60, label: t.composer.pollDuration1d },
	{ seconds: 3 * 24 * 60 * 60, label: t.composer.pollDuration3d },
	{ seconds: 7 * 24 * 60 * 60, label: t.composer.pollDuration7d },
	{ seconds: 0, label: t.composer.pollDurationNone }
];

/** 選択肢の ID（英数字。NIP-88 の OptionId） */
export function newOptionId(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(6));
	return Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 9);
}

export interface PollDraft {
	options: string[];
	multiple: boolean;
	/** 締め切り（unix 秒）。無ければ undefined */
	endsAt?: number;
	/** relay タグに入れるリレー */
	relays: string[];
}

export class PollBuildError extends Error {}

/** 入力から、投票の選択肢などのタグを作る（本文・ハッシュタグなどは呼ぶ側で） */
export function pollTags(draft: PollDraft, makeId: () => string = newOptionId): string[][] {
	const labels = draft.options.map((o) => o.trim()).filter(Boolean);
	if (labels.length < POLL_MIN_OPTIONS) throw new PollBuildError(t.composer.pollTooFew(POLL_MIN_OPTIONS));
	if (labels.length > POLL_MAX_OPTIONS) throw new PollBuildError(t.composer.pollTooMany(POLL_MAX_OPTIONS));
	const ids = new Set<string>();
	const tags: string[][] = [];
	for (const label of labels) {
		let id = makeId();
		while (ids.has(id)) id = makeId();
		ids.add(id);
		tags.push(['option', id, label]);
	}
	for (const r of new Set(draft.relays)) tags.push(['relay', r]);
	tags.push(['polltype', draft.multiple ? 'multiplechoice' : 'singlechoice']);
	if (draft.endsAt !== undefined) tags.push(['endsAt', String(draft.endsAt)]);
	return tags;
}

/** 締め切りまでの残り（「あと 2 日」など）。過ぎていれば undefined */
export function remainingText(endsAt: number, now: number): string | undefined {
	const left = endsAt - now;
	if (left < 0) return undefined;
	if (left < 60) return t.poll.closingSoon;
	if (left < 60 * 60) return t.poll.leftMinutes(Math.floor(left / 60));
	if (left < 24 * 60 * 60) return t.poll.leftHours(Math.floor(left / 3600));
	return t.poll.leftDays(Math.floor(left / 86400));
}
