import { describe, expect, it } from 'vitest';
import {
	buildPollResponse,
	parsePoll,
	PollBuildError,
	pollEnded,
	pollTags,
	remainingText,
	responseChoices,
	tallyPoll
} from './poll';
import type { NostrEvent } from './types';

const POLL_ID = 'p'.repeat(64);
const A = 'a'.repeat(64);
const B = 'b'.repeat(64);
const C = 'c'.repeat(64);

function poll(tags: string[][]): NostrEvent {
	return { id: POLL_ID, pubkey: A, created_at: 100, kind: 1068, tags, content: 'どれ？', sig: '' };
}

let seq = 0;
function vote(pubkey: string, created_at: number, choices: string[], pollId = POLL_ID): NostrEvent {
	seq++;
	return {
		id: String(seq).padStart(64, '0'),
		pubkey,
		created_at,
		kind: 1018,
		tags: [['e', pollId], ...choices.map((c) => ['response', c])],
		content: '',
		sig: ''
	};
}

const OPTIONS = [
	['option', 'x', 'カレー'],
	['option', 'y', 'ラーメン'],
	['option', 'z', 'オムライス']
];

describe('parsePoll', () => {
	it('選択肢・種類・締め切り・リレーを読む。polltype が無ければひとつ選ぶ', () => {
		const p = parsePoll(poll([...OPTIONS, ['relay', 'wss://r.test'], ['relay', 'wss://r.test'], ['endsAt', '500']]));
		expect(p.options).toEqual([
			{ id: 'x', label: 'カレー' },
			{ id: 'y', label: 'ラーメン' },
			{ id: 'z', label: 'オムライス' }
		]);
		expect(p.multiple).toBe(false);
		expect(p.endsAt).toBe(500);
		expect(p.relays).toEqual(['wss://r.test']);
	});

	it('multiplechoice は複数選択。ID が重なる選択肢と、数字でない締め切りは使わない', () => {
		const p = parsePoll(poll([...OPTIONS, ['option', 'x', 'dup'], ['polltype', 'multiplechoice'], ['endsAt', 'soon']]));
		expect(p.options.map((o) => o.id)).toEqual(['x', 'y', 'z']);
		expect(p.multiple).toBe(true);
		expect(p.endsAt).toBeUndefined();
		expect(pollEnded(p, 10_000)).toBe(false);
	});
});

describe('responseChoices', () => {
	it('ひとつ選ぶ投票は、選択肢にある最初の 1 つだけ', () => {
		const p = parsePoll(poll(OPTIONS));
		expect(responseChoices(p, vote(B, 1, ['nope', 'y', 'x']))).toEqual(['y']);
	});
	it('複数選択は重なりを除いた全部', () => {
		const p = parsePoll(poll([...OPTIONS, ['polltype', 'multiplechoice']]));
		expect(responseChoices(p, vote(B, 1, ['z', 'x', 'z', 'nope']))).toEqual(['z', 'x']);
	});
});

describe('tallyPoll', () => {
	it('1 ユーザー 1 件で、一番新しい回答を数える', () => {
		const p = parsePoll(poll(OPTIONS));
		const t = tallyPoll(POLL_ID, p, [vote(B, 10, ['x']), vote(B, 20, ['y']), vote(C, 15, ['y'])]);
		expect(t.total).toBe(2);
		expect(t.voters.get('x')).toEqual([]);
		expect(t.voters.get('y')).toEqual([B, C]);
	});

	it('締め切りの後の回答と、ほかの投票への回答は数えない', () => {
		const p = parsePoll(poll([...OPTIONS, ['endsAt', '50']]));
		const t = tallyPoll(POLL_ID, p, [vote(B, 10, ['x']), vote(B, 60, ['y']), vote(C, 20, ['z'], 'q'.repeat(64))]);
		expect(t.total).toBe(1);
		expect(t.voters.get('x')).toEqual([B]);
	});

	it('選べる選択肢が無い回答は数えない', () => {
		const p = parsePoll(poll(OPTIONS));
		expect(tallyPoll(POLL_ID, p, [vote(B, 10, ['nope'])]).total).toBe(0);
	});
});

describe('pollTags', () => {
	it('空の選択肢は外し、ID・リレー・種類・締め切りを入れる', () => {
		let n = 0;
		const tags = pollTags(
			{ options: [' 海 ', '', '山'], multiple: true, endsAt: 999, relays: ['wss://a.test', 'wss://a.test'] },
			() => `id${++n}`
		);
		expect(tags).toEqual([
			['option', 'id1', '海'],
			['option', 'id2', '山'],
			['relay', 'wss://a.test'],
			['polltype', 'multiplechoice'],
			['endsAt', '999']
		]);
	});

	it('期限なしなら endsAt を入れない。選択肢が 2 つ未満なら作らない', () => {
		const tags = pollTags({ options: ['a', 'b'], multiple: false, relays: [] });
		expect(tags.find((t) => t[0] === 'endsAt')).toBeUndefined();
		expect(tags.find((t) => t[0] === 'polltype')).toEqual(['polltype', 'singlechoice']);
		expect(() => pollTags({ options: ['a', ' '], multiple: false, relays: [] })).toThrow(PollBuildError);
	});

	it('ID は英数字で、重ならない', () => {
		const ids = pollTags({ options: ['a', 'b', 'c'], multiple: false, relays: [] })
			.filter((t) => t[0] === 'option')
			.map((t) => t[1]);
		expect(new Set(ids).size).toBe(3);
		for (const id of ids) expect(id).toMatch(/^[0-9a-z]+$/);
	});
});

describe('buildPollResponse', () => {
	it('e タグと response タグ', () => {
		expect(buildPollResponse(POLL_ID, ['x', 'y'], 'wss://r.test')).toEqual({
			kind: 1018,
			content: '',
			tags: [
				['e', POLL_ID, 'wss://r.test'],
				['response', 'x'],
				['response', 'y']
			]
		});
	});
});

describe('remainingText', () => {
	it('残りを分・時間・日で', () => {
		expect(remainingText(100, 50)).toBe('まもなく締め切り');
		expect(remainingText(100 + 600, 100)).toBe('あと 10 分');
		expect(remainingText(100 + 3 * 3600, 100)).toBe('あと 3 時間');
		expect(remainingText(100 + 2 * 86400 + 5, 100)).toBe('あと 2 日');
		expect(remainingText(100, 200)).toBeUndefined();
	});
});
