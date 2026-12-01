import { describe, expect, it } from 'vitest';
import type { NostrEvent } from './types';
import {
	bech32Decode,
	bolt11Msats,
	callbackUrl,
	decodeLnurl,
	encodeLnurl,
	isValidZapReceipt,
	lightningAddressUrl,
	parsePayInfo,
	parseZapReceipt,
	parseZapRequest,
	payUrlOf,
	zapRecipient,
	zapRequestParams,
	zapSplits
} from './zap';

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);
const C = 'c'.repeat(64);
const SERVER = 'd'.repeat(64);

function ev(partial: Partial<NostrEvent>): NostrEvent {
	return {
		id: partial.id ?? 'e'.repeat(64),
		pubkey: partial.pubkey ?? A,
		created_at: partial.created_at ?? 1_700_000_000,
		kind: partial.kind ?? 1,
		tags: partial.tags ?? [],
		content: partial.content ?? '',
		sig: ''
	};
}

describe('LNURL（LUD-01・LUD-16）', () => {
	it('LUD-01 の例の lnurl を URL に戻せる（大文字でも）', () => {
		const lnurl =
			'LNURL1DP68GURN8GHJ7UM9WFMXJCM99E3K7MF0V9CXJ0M385EKVCENXC6R2C35XVUKXEFCV5MKVV34X5EKZD3EV56NYD3HXQURZEPEXEJXXEPNXSCRVWFNV9NXZCN9XQ6XYEFHVGCXXCMYXYMNSERXFQ5FNS';
		expect(decodeLnurl(lnurl)).toBe(
			'https://service.com/api?q=3fc3645b439ce8e7f2553a69e5267081d96dcd340693afabe04be7b0ccd178df'
		);
		expect(decodeLnurl(`lightning:${lnurl.toLowerCase()}`)).toBe(
			'https://service.com/api?q=3fc3645b439ce8e7f2553a69e5267081d96dcd340693afabe04be7b0ccd178df'
		);
	});

	it('encodeLnurl と decodeLnurl は往復できる', () => {
		const url = 'https://example.com/.well-known/lnurlp/alice';
		const lnurl = encodeLnurl(url);
		expect(lnurl.startsWith('lnurl1')).toBe(true);
		expect(decodeLnurl(lnurl)).toBe(url);
	});

	it('チェックサムが合わない・大文字小文字が混ざった bech32 は読まない', () => {
		const lnurl = encodeLnurl('https://example.com/x');
		const broken = lnurl.slice(0, -1) + (lnurl.endsWith('q') ? 'p' : 'q');
		expect(bech32Decode(broken)).toBeUndefined();
		expect(bech32Decode(lnurl.slice(0, 10).toUpperCase() + lnurl.slice(10))).toBeUndefined();
	});

	it('https 以外の URL の lnurl は使わない', () => {
		expect(decodeLnurl(encodeLnurl('http://example.com/x'))).toBeUndefined();
		expect(decodeLnurl(encodeLnurl('javascript:alert(1)'))).toBeUndefined();
	});

	it('ライトニングアドレスを .well-known/lnurlp の URL にする', () => {
		expect(lightningAddressUrl('alice@Example.com')).toBe('https://example.com/.well-known/lnurlp/alice');
		expect(lightningAddressUrl('a.b+tag@wallet.example.co.jp')).toBe(
			'https://wallet.example.co.jp/.well-known/lnurlp/a.b+tag'
		);
		expect(lightningAddressUrl('alice')).toBeUndefined();
		expect(lightningAddressUrl('alice@localhost')).toBeUndefined();
		expect(lightningAddressUrl('alice@abc.onion')).toBeUndefined();
		expect(lightningAddressUrl('a/b@example.com')).toBeUndefined();
	});

	it('プロフィールの lud16 を優先し、読めなければ lud06 を使う', () => {
		const lud06 = encodeLnurl('https://pay.example.com/lnurlp/bob');
		expect(payUrlOf({ lud16: 'alice@example.com', lud06 })).toBe('https://example.com/.well-known/lnurlp/alice');
		expect(payUrlOf({ lud16: 'not an address', lud06 })).toBe('https://pay.example.com/lnurlp/bob');
		// lud16 に lnurl を入れている人もいる
		expect(payUrlOf({ lud16: lud06 })).toBe('https://pay.example.com/lnurlp/bob');
		expect(payUrlOf({})).toBeUndefined();
		expect(payUrlOf(undefined)).toBeUndefined();
	});
});

describe('LNURL-pay の応答（LUD-06）', () => {
	const base = {
		tag: 'payRequest',
		callback: 'https://example.com/cb',
		minSendable: 1000,
		maxSendable: 100_000_000,
		metadata: '[["text/plain","x"]]'
	};

	it('allowsNostr と正しい nostrPubkey があればザップに対応', () => {
		const info = parsePayInfo('https://example.com/p', { ...base, allowsNostr: true, nostrPubkey: SERVER, commentAllowed: 50 });
		expect(info).toEqual({
			url: 'https://example.com/p',
			callback: 'https://example.com/cb',
			minSendable: 1000,
			maxSendable: 100_000_000,
			commentAllowed: 50,
			allowsNostr: true,
			nostrPubkey: SERVER
		});
	});

	it('nostrPubkey が無い・おかしいときはザップに対応していないとみなす', () => {
		expect(parsePayInfo('u', { ...base, allowsNostr: true }).allowsNostr).toBe(false);
		expect(parsePayInfo('u', { ...base, allowsNostr: true, nostrPubkey: 'xyz' }).allowsNostr).toBe(false);
		expect(parsePayInfo('u', { ...base, allowsNostr: 'true', nostrPubkey: SERVER }).allowsNostr).toBe(false);
	});

	it('エラーやおかしな応答は理由つきで止める', () => {
		expect(() => parsePayInfo('u', { status: 'ERROR', reason: 'no such user' })).toThrow('no such user');
		expect(() => parsePayInfo('u', { ...base, tag: 'withdrawRequest' })).toThrow();
		expect(() => parsePayInfo('u', { ...base, callback: 'http://example.com/cb' })).toThrow();
		expect(() => parsePayInfo('u', { ...base, minSendable: 5000, maxSendable: 1000 })).toThrow();
	});

	it('callback に金額などをつなぐ（? / & と、空白は %20）', () => {
		expect(callbackUrl('https://example.com/cb', { amount: '21000', nostr: '{"content":"a b+c"}' })).toBe(
			'https://example.com/cb?amount=21000&nostr=%7B%22content%22%3A%22a%20b%2Bc%22%7D'
		);
		expect(callbackUrl('https://example.com/cb?id=1', { amount: '1000' })).toBe(
			'https://example.com/cb?id=1&amount=1000'
		);
	});
});

describe('bolt11 の金額', () => {
	it('単位ごとにミリサトシにする', () => {
		// NIP-57 の受領書の例（10u = 1000 sats）
		expect(bolt11Msats('lnbc10u1p3unwfusp5t9r3yymhpfqculx78u027lxspgxcr2n2987mx2j55nnfs95nxnzqpp5')).toBe(1_000_000);
		expect(bolt11Msats('lnbc210n1pjqqqqq')).toBe(21_000);
		expect(bolt11Msats('lnbc1m1pjqqqqq')).toBe(100_000_000);
		expect(bolt11Msats('lnbc2500u1pjqqqqq')).toBe(250_000_000);
		expect(bolt11Msats('lnbc1pjqqqqq')).toBeUndefined(); // 金額なし
		expect(bolt11Msats('lnbc10p1pjqqqqq')).toBe(1);
		expect(bolt11Msats('lnbc15p1pjqqqqq')).toBeUndefined(); // msat にならない
		expect(bolt11Msats('LNBC10U1P3UNWFU')).toBe(1_000_000);
		expect(bolt11Msats('hello')).toBeUndefined();
	});
});

describe('ザップの受け取り手（zap タグ、Appendix G）', () => {
	it('zap タグが無ければ作者', () => {
		expect(zapRecipient(ev({ pubkey: A }))).toEqual({ pubkey: A, split: false });
	});

	it('zap タグが1人ならその人（リレーも）', () => {
		expect(zapRecipient(ev({ pubkey: A, tags: [['zap', B, 'wss://r.example.com', '1']] }))).toEqual({
			pubkey: B,
			relay: 'wss://r.example.com',
			split: false
		});
	});

	it('複数なら分割（今は送れない）。重みが一部だけなら重みの無い人は受け取らない', () => {
		expect(zapRecipient(ev({ tags: [['zap', B], ['zap', C]] })).split).toBe(true);
		expect(zapRecipient(ev({ tags: [['zap', B, '', '1'], ['zap', C]] }))).toEqual({
			pubkey: B,
			relay: undefined,
			split: false
		});
		expect(zapSplits(ev({ tags: [['zap', 'xyz'], ['zap', B]] }))).toHaveLength(1);
	});
});

describe('ザップリクエスト（kind:9734）', () => {
	it('投稿へのザップは e・k、記事は a も付ける', () => {
		const note = ev({ id: '1'.repeat(64), pubkey: B, kind: 1 });
		const p = zapRequestParams({
			recipient: B,
			target: note,
			msats: 21000,
			comment: 'すごい',
			relays: ['wss://a.example.com', 'wss://b.example.com'],
			lnurl: 'lnurl1xyz'
		});
		expect(p.kind).toBe(9734);
		expect(p.content).toBe('すごい');
		expect(p.tags).toEqual([
			['relays', 'wss://a.example.com', 'wss://b.example.com'],
			['amount', '21000'],
			['lnurl', 'lnurl1xyz'],
			['p', B],
			['e', '1'.repeat(64)],
			['k', '1']
		]);
		const article = ev({ id: '2'.repeat(64), pubkey: B, kind: 30023, tags: [['d', 'post']] });
		const tags = zapRequestParams({ recipient: B, target: article, msats: 1000, comment: '', relays: [], lnurl: 'x' }).tags;
		expect(tags).toContainEqual(['a', `30023:${B}:post`]);
		expect(tags).toContainEqual(['k', '30023']);
	});

	it('人へのザップは e を付けない', () => {
		const tags = zapRequestParams({ recipient: B, msats: 1000, comment: '', relays: [], lnurl: 'x' }).tags;
		expect(tags.some((t) => t[0] === 'e')).toBe(false);
	});
});

describe('受領書（kind:9735）', () => {
	const request = ev({ kind: 9734, pubkey: C, content: 'ありがとう', tags: [['amount', '1000000'], ['p', B]] });
	const receipt = (over: Partial<NostrEvent> = {}, req: NostrEvent = request, bolt11 = 'lnbc10u1pjqqqqq') =>
		ev({
			kind: 9735,
			pubkey: SERVER,
			tags: [
				['p', B],
				['P', C],
				['e', '1'.repeat(64)],
				['bolt11', bolt11],
				['description', JSON.stringify(req)]
			],
			...over
		});

	it('送り主・金額・コメントを読む', () => {
		expect(parseZapReceipt(receipt())).toMatchObject({
			sender: C,
			recipient: B,
			msats: 1_000_000,
			comment: 'ありがとう',
			eventId: '1'.repeat(64)
		});
	});

	it('発行者が受け取り手の nostrPubkey で、金額が合えば正しい', () => {
		expect(isValidZapReceipt(receipt(), SERVER)).toBe(true);
	});

	it('発行者が違う・nostrPubkey が分からないものは正しくない', () => {
		expect(isValidZapReceipt(receipt({ pubkey: A }), SERVER)).toBe(false);
		expect(isValidZapReceipt(receipt(), undefined)).toBe(false);
	});

	it('bolt11 の金額がザップリクエストの amount と違えば正しくない', () => {
		expect(isValidZapReceipt(receipt({}, request, 'lnbc20u1pjqqqqq'), SERVER)).toBe(false);
	});

	it('ザップリクエストに amount が無ければ金額は比べない', () => {
		const noAmount = ev({ kind: 9734, pubkey: C, tags: [['p', B]] });
		expect(isValidZapReceipt(receipt({}, noAmount, 'lnbc20u1pjqqqqq'), SERVER)).toBe(true);
	});

	it('ザップリクエスト（description）が読めなければ正しくない', () => {
		const bad = ev({ kind: 9735, pubkey: SERVER, tags: [['p', B], ['bolt11', 'lnbc10u1pjqqqqq'], ['description', '{']] });
		expect(isValidZapReceipt(bad, SERVER)).toBe(false);
	});
});

describe('ザップリクエスト（kind:9734）を読む', () => {
	it('送った人・受け取った人・金額・コメント・対象を取り出す', () => {
		const req = ev({
			kind: 9734,
			pubkey: C,
			content: 'おはよう',
			tags: [['p', B], ['amount', '21000'], ['e', A], ['relays', 'wss://r.example']]
		});
		const info = parseZapRequest(req);
		expect(info.sender).toBe(C);
		expect(info.recipient).toBe(B);
		expect(info.msats).toBe(21000);
		expect(info.comment).toBe('おはよう');
		expect(info.eventId).toBe(A);
	});
	it('amount がないか数字でないときは金額なし', () => {
		expect(parseZapRequest(ev({ kind: 9734, tags: [['p', B]] })).msats).toBeUndefined();
		expect(parseZapRequest(ev({ kind: 9734, tags: [['p', B], ['amount', 'abc']] })).msats).toBeUndefined();
	});
});
