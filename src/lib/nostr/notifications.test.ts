import { describe, expect, it } from 'vitest';
import * as nip19 from 'nostr-tools/nip19';
import { bolt11Sats, classify, homeNotificationGroup, inNotificationScope, matchesFilter } from './notifications';
import type { NostrEvent } from './types';

const ME = '1'.repeat(64);
const YOU = '2'.repeat(64);
const MY_NOTE = 'a'.repeat(64);

function ev(kind: number, tags: string[][] = [], content = '', pubkey = YOU): NostrEvent {
	return { id: 'f'.repeat(64), pubkey, created_at: 0, kind, tags, content, sig: '' };
}

describe('bolt11Sats', () => {
	it('金額の単位を sats に直す', () => {
		expect(bolt11Sats('lnbc10u1pxxxx')).toBe(1000);
		expect(bolt11Sats('lnbc2m1pxxxx')).toBe(200000);
		expect(bolt11Sats('lnbc1500n1pxxxx')).toBe(150);
	});
	it('金額が無い・形式が違うものは undefined', () => {
		expect(bolt11Sats('lnbc1pxxxx')).toBeUndefined();
		expect(bolt11Sats('hello')).toBeUndefined();
	});
});

describe('classify', () => {
	it('自分の投稿は通知にしない', () => {
		expect(classify(ev(7, [['e', MY_NOTE]], '+', ME), ME)).toBeUndefined();
	});

	it('リアクションの対象は最後の e タグ', () => {
		const info = classify(ev(7, [['e', 'b'.repeat(64)], ['e', MY_NOTE], ['p', ME]], '+'), ME);
		expect(info).toEqual({ type: 'reaction', actor: YOU, targetId: MY_NOTE });
	});

	it('リポスト（kind:6 / 16）', () => {
		expect(classify(ev(6, [['e', MY_NOTE], ['p', ME]]), ME)).toMatchObject({
			type: 'repost',
			targetId: MY_NOTE
		});
		expect(classify(ev(16, [['e', MY_NOTE], ['p', ME], ['k', '42']]), ME)?.type).toBe('repost');
	});

	it('返信・引用・メンションを分ける', () => {
		expect(classify(ev(1, [['e', MY_NOTE, '', 'root'], ['p', ME]]), ME)).toMatchObject({
			type: 'reply',
			targetId: MY_NOTE
		});
		expect(classify(ev(1, [['q', MY_NOTE], ['p', ME]]), ME)).toMatchObject({
			type: 'quote',
			targetId: MY_NOTE
		});
		const note = nip19.noteEncode(MY_NOTE);
		expect(classify(ev(1, [['p', ME]], `nostr:${note}`), ME)?.type).toBe('quote');
		expect(classify(ev(1, [['p', ME]], 'hi'), ME)?.type).toBe('mention');
	});

	it('ザップは zap request の P / amount / content を使う', () => {
		const request = {
			pubkey: YOU,
			kind: 9734,
			content: 'ありがとう',
			tags: [['amount', '21000']]
		};
		const zap = ev(9735, [
			['p', ME],
			['P', YOU],
			['e', MY_NOTE],
			['bolt11', 'lnbc210n1pxxxx'],
			['description', JSON.stringify(request)]
		], '', 'c'.repeat(64));
		expect(classify(zap, ME)).toEqual({
			type: 'zap',
			actor: YOU,
			targetId: MY_NOTE,
			sats: 21,
			comment: 'ありがとう'
		});
	});

	it('自分が送ったザップは通知にしない', () => {
		const zap = ev(9735, [['p', YOU], ['P', ME], ['description', '{}']], '', 'c'.repeat(64));
		expect(classify(zap, ME)).toBeUndefined();
	});

	it('対象のリレーヒント（e タグの3つ目、wss:// のもの）を対象と一緒に返す', () => {
		const info = classify(
			ev(7, [['e', 'b'.repeat(64), 'wss://other.example'], ['e', MY_NOTE, 'wss://mine.example'], ['p', ME]], '+'),
			ME
		);
		expect(info).toEqual({
			type: 'reaction',
			actor: YOU,
			targetId: MY_NOTE,
			targetRelays: ['wss://mine.example']
		});
		// ws:// や空のヒントは使わない
		expect(classify(ev(6, [['e', MY_NOTE, 'ws://plain.example'], ['p', ME]]), ME)?.targetRelays).toBeUndefined();
	});

	it('引用は q タグと nevent のリレーヒントも使う', () => {
		const nevent = nip19.neventEncode({ id: MY_NOTE, relays: ['wss://nevent.example'] });
		const info = classify(ev(1, [['q', MY_NOTE, 'wss://q.example'], ['p', ME]], `nostr:${nevent}`), ME);
		expect(info?.targetRelays).toEqual(['wss://q.example', 'wss://nevent.example']);
	});

	it('バッジ（kind:8）は、定義を作った人が贈った自分宛てのものだけ', () => {
		const a = `30009:${YOU}:okra`;
		expect(classify(ev(8, [['a', a], ['p', ME]]), ME)).toEqual({ type: 'badge', actor: YOU });
		expect(classify(ev(8, [['a', a], ['p', 'c'.repeat(64)]]), ME)).toBeUndefined();
		expect(classify(ev(8, [['a', `30009:${'c'.repeat(64)}:okra`], ['p', ME]]), ME)).toBeUndefined();
	});
});

describe('classify（投票）', () => {
	it('投票（NIP-88）の回答は、e タグの投票への「投票」。絞り込みは「すべて」だけ', () => {
		const info = classify(ev(1018, [['e', MY_NOTE], ['response', 'x']]), ME);
		expect(info).toEqual({ type: 'vote', actor: YOU, targetId: MY_NOTE });
		expect(matchesFilter('vote', 'all')).toBe(true);
		expect(matchesFilter('vote', 'reply')).toBe(false);
		expect(classify(ev(1018, [['e', MY_NOTE]], '', ME), ME)).toBeUndefined();
	});
});

describe('matchesFilter', () => {
	it('「リプライ」の絞り込みにはメンションも入る', () => {
		expect(matchesFilter('reply', 'reply')).toBe(true);
		expect(matchesFilter('mention', 'reply')).toBe(true);
		expect(matchesFilter('quote', 'reply')).toBe(false);
	});
	it('ほかの絞り込みは同じ種類だけ。「すべて」は全部', () => {
		expect(matchesFilter('reaction', 'reaction')).toBe(true);
		expect(matchesFilter('repost', 'reaction')).toBe(false);
		expect(matchesFilter('mention', 'all')).toBe(true);
		expect(matchesFilter('zap', 'all')).toBe(true);
	});
});

describe('homeNotificationGroup', () => {
	it('リプライとメンションは1つ、バッジと投票の回答は「その他」にまとめる', () => {
		expect(homeNotificationGroup('mention')).toBe('reply');
		expect(homeNotificationGroup('reply')).toBe('reply');
		expect(homeNotificationGroup('badge')).toBe('other');
		expect(homeNotificationGroup('vote')).toBe('other');
		expect(homeNotificationGroup('zap')).toBe('zap');
	});
});

describe('inNotificationScope', () => {
	const FOLLOW = '3'.repeat(64);
	const FOF = '4'.repeat(64);
	const STRANGER = '5'.repeat(64);
	const follows = new Set([FOLLOW]);
	const fof = new Set([FOF]);
	const reply = (actor: string) => ({ type: 'reply' as const, actor });
	const zap = (actor: string) => ({ type: 'zap' as const, actor });

	it('すべてなら誰からでも出す', () => {
		expect(inNotificationScope(reply(STRANGER), 'all', follows, fof, false)).toBe(true);
	});
	it('フォローのフォローまで：フォロー・フォローのフォローは出し、知らない人は隠す', () => {
		expect(inNotificationScope(reply(FOLLOW), 'fof', follows, fof, false)).toBe(true);
		expect(inNotificationScope(reply(FOF), 'fof', follows, fof, false)).toBe(true);
		expect(inNotificationScope(reply(STRANGER), 'fof', follows, fof, false)).toBe(false);
	});
	it('フォローだけ：フォローのフォローも隠す', () => {
		expect(inNotificationScope(reply(FOLLOW), 'follows', follows, fof, false)).toBe(true);
		expect(inNotificationScope(reply(FOF), 'follows', follows, fof, false)).toBe(false);
	});
	it('zap は「範囲の外でも表示」のときだけ範囲の外から出す', () => {
		expect(inNotificationScope(zap(STRANGER), 'follows', follows, fof, true)).toBe(true);
		expect(inNotificationScope(zap(STRANGER), 'follows', follows, fof, false)).toBe(false);
		expect(inNotificationScope(reply(STRANGER), 'follows', follows, fof, true)).toBe(false);
	});
});
