// 黙って死んだ接続に気づく WebSocket（liveSocket.ts）を確かめる。
// 偽のリレーの接続（FakeSocket）で、死んだ接続（送っても届かず、何も返さず、close も来ない）をまねる
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRxForwardReq, createRxNostr } from 'rx-nostr';
import { ANSWER_TIMEOUT_MS, createLiveWebSocket, RESUME_QUIET_MS } from './liveSocket';
import type { NostrEvent } from './types';

/** 偽のリレーの接続。REQ には EOSE、EVENT には OK を返す。dead にすると、送っても届かず何も返さない */
class FakeSocket extends EventTarget {
	static all: FakeSocket[] = [];
	readyState = 0;
	/** リレーに届いたもの */
	received: unknown[][] = [];
	dead = false;
	/** 遅いだけのリレー：確かめる問い合わせ以外の REQ には返事をしない（検索に時間がかかっているつもり） */
	slow = false;
	closeCalls = 0;
	constructor(public url: string | URL) {
		super();
		FakeSocket.all.push(this);
		setTimeout(() => {
			this.readyState = 1;
			this.dispatchEvent(new Event('open'));
		}, 0);
	}
	send(data: string) {
		if (this.readyState !== 1) throw new Error('not open');
		if (this.dead) return;
		const msg = JSON.parse(data) as unknown[];
		this.received.push(msg);
		if (msg[0] === 'REQ' && !(this.slow && !String(msg[1]).startsWith('okra-alive-'))) this.reply(['EOSE', msg[1]]);
		if (msg[0] === 'EVENT') this.reply(['OK', (msg[1] as NostrEvent).id, true, '']);
	}
	reply(msg: unknown[]) {
		setTimeout(() => this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(msg) })), 0);
	}
	/** 本物の close（死んだ接続では、閉じるやりとりが終わらないので来ない） */
	close() {
		this.closeCalls++;
		this.readyState = 2;
		if (this.dead) return;
		setTimeout(() => {
			this.readyState = 3;
			this.dispatchEvent(Object.assign(new Event('close'), { code: 1000 }));
		}, 0);
	}
	/** 死んだあとに遅れて届くもの（rx-nostr には渡らないはず） */
	lateClose() {
		this.readyState = 3;
		this.dispatchEvent(Object.assign(new Event('close'), { code: 1006 }));
	}
}

const LiveSocket = createLiveWebSocket(FakeSocket as unknown as typeof WebSocket);

beforeEach(() => {
	vi.useFakeTimers();
	FakeSocket.all = [];
});

afterEach(() => {
	vi.useRealTimers();
});

/** 開いた接続と、そこに届いたもの（rx-nostr の代わりに、あとから足した受け手で見る） */
async function openSocket() {
	const socket = new LiveSocket('wss://relay.example');
	const fake = FakeSocket.all.at(-1)!;
	const seen: unknown[] = [];
	const closes: number[] = [];
	socket.addEventListener('message', (e) => seen.push(JSON.parse((e as MessageEvent).data)));
	socket.addEventListener('close', (e) => closes.push((e as CloseEvent).code));
	await vi.advanceTimersByTimeAsync(0);
	return { socket, fake, seen, closes };
}

const probes = (fake: FakeSocket) =>
	fake.received.filter((m) => m[0] === 'REQ' && String(m[1]).startsWith('okra-alive-'));

describe('生きている接続', () => {
	it('送ったものに返事が来れば何もしない（確かめる問い合わせも送らない）', async () => {
		const { socket, fake, seen, closes } = await openSocket();
		socket.send(JSON.stringify(['EVENT', { id: 'a' }]));
		await vi.advanceTimersByTimeAsync(ANSWER_TIMEOUT_MS * 2);
		expect(fake.received).toEqual([['EVENT', { id: 'a' }]]);
		expect(seen).toEqual([['OK', 'a', true, '']]);
		expect(closes).toEqual([]);
	});

	it('CLOSE には返事を待たない', async () => {
		const { socket, fake, closes } = await openSocket();
		fake.dead = true;
		socket.send(JSON.stringify(['CLOSE', 'x']));
		await vi.advanceTimersByTimeAsync(ANSWER_TIMEOUT_MS * 2);
		expect(closes).toEqual([]);
	});

	it('画面に戻ったとき（checkIfQuiet）は問い合わせで確かめる。返事は受け手に渡さず、購読を閉じる', async () => {
		const { socket, fake, seen, closes } = await openSocket();
		// 少し前に何か届いていれば確かめない
		socket.checkIfQuiet(RESUME_QUIET_MS);
		expect(probes(fake)).toHaveLength(0);
		await vi.advanceTimersByTimeAsync(RESUME_QUIET_MS + 1);
		socket.checkIfQuiet(RESUME_QUIET_MS);
		expect(probes(fake)).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(ANSWER_TIMEOUT_MS * 2);
		expect(fake.received).toContainEqual(['CLOSE', probes(fake)[0][1]]);
		expect(seen).toEqual([]);
		expect(closes).toEqual([]);
	});
});

describe('黙って死んだ接続', () => {
	it('送ったものに返事が来なければ close（1006）を出す。そのあとに来るものは渡さない', async () => {
		const { socket, fake, seen, closes } = await openSocket();
		fake.dead = true;
		socket.send(JSON.stringify(['EVENT', { id: 'a' }]));
		await vi.advanceTimersByTimeAsync(ANSWER_TIMEOUT_MS - 1);
		expect(closes).toEqual([]);
		await vi.advanceTimersByTimeAsync(1);
		expect(closes).toEqual([1006]);
		expect(fake.closeCalls).toBe(1);
		// 遅れて届いた返事・本物の close は渡さない
		fake.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(['OK', 'a', true, '']) }));
		fake.lateClose();
		expect(seen).toEqual([]);
		expect(closes).toEqual([1006]);
	});

	it('返事が来た直後に死んだ接続でも、次に送ったときに気づく（回線が揺れた直後にまた署名を依頼する）', async () => {
		const { socket, fake, closes } = await openSocket();
		socket.send(JSON.stringify(['EVENT', { id: 'a' }]));
		await vi.advanceTimersByTimeAsync(1_000);
		fake.dead = true;
		socket.send(JSON.stringify(['EVENT', { id: 'b' }]));
		await vi.advanceTimersByTimeAsync(ANSWER_TIMEOUT_MS);
		expect(closes).toEqual([1006]);
	});

	it('待っていた返事でなくても、待っている間に何か届けば生きているとする', async () => {
		const { socket, fake, closes } = await openSocket();
		fake.dead = true;
		socket.send(JSON.stringify(['EVENT', { id: 'a' }]));
		fake.reply(['NOTICE', 'hello']);
		await vi.advanceTimersByTimeAsync(ANSWER_TIMEOUT_MS * 2);
		expect(closes).toEqual([]);
	});

	it('画面に戻ったとき（checkIfQuiet）も、問い合わせに返事が無ければ close を出す', async () => {
		const { socket, fake, closes } = await openSocket();
		await vi.advanceTimersByTimeAsync(RESUME_QUIET_MS + 1);
		fake.dead = true;
		socket.checkIfQuiet(RESUME_QUIET_MS);
		await vi.advanceTimersByTimeAsync(ANSWER_TIMEOUT_MS);
		expect(closes).toEqual([1006]);
	});
});

describe('すぐには切らない（probeBeforeKill。ふつうのリレー向け）', () => {
	const Patient = createLiveWebSocket(FakeSocket as unknown as typeof WebSocket, undefined, { probeBeforeKill: true });
	async function openPatient() {
		const socket = new Patient('wss://relay.example');
		const fake = FakeSocket.all.at(-1)!;
		const closes: number[] = [];
		socket.addEventListener('close', (e) => closes.push((e as CloseEvent).code));
		await vi.advanceTimersByTimeAsync(0);
		return { socket, fake, closes };
	}

	it('遅いだけのリレーは、確かめる問い合わせに返事が来るので切らない', async () => {
		const { socket, fake, closes } = await openPatient();
		fake.slow = true;
		socket.send(JSON.stringify(['REQ', 'search', { search: 'okra' }]));
		await vi.advanceTimersByTimeAsync(ANSWER_TIMEOUT_MS * 3);
		expect(probes(fake)).toHaveLength(1);
		expect(closes).toEqual([]);
	});

	it('死んだ接続は、確かめる問い合わせにも返事が無ければ close（1006）を出す', async () => {
		const { socket, fake, closes } = await openPatient();
		fake.dead = true;
		socket.send(JSON.stringify(['REQ', 'a', { kinds: [10002] }]));
		await vi.advanceTimersByTimeAsync(ANSWER_TIMEOUT_MS);
		expect(closes).toEqual([]);
		await vi.advanceTimersByTimeAsync(ANSWER_TIMEOUT_MS);
		expect(closes).toEqual([1006]);
	});

	it('画面に戻ったとき（checkIfQuiet）は、問い合わせに返事が無ければそのまま close を出す', async () => {
		const { socket, fake, closes } = await openPatient();
		await vi.advanceTimersByTimeAsync(RESUME_QUIET_MS + 1);
		fake.dead = true;
		socket.checkIfQuiet(RESUME_QUIET_MS);
		await vi.advanceTimersByTimeAsync(ANSWER_TIMEOUT_MS);
		expect(closes).toEqual([1006]);
	});
});

describe('rx-nostr と組み合わせる', () => {
	it('死んだ接続に気づくと rx-nostr がつなぎ直して購読を張り直し、そのあとの送信は新しい接続に届く', async () => {
		const rxNostr = createRxNostr({
			verifier: async () => true,
			// 署名済みのイベントをそのまま送る
			signer: { signEvent: async (e: unknown) => e, getPublicKey: async () => 'f'.repeat(64) } as never,
			websocketCtor: LiveSocket,
			connectionStrategy: 'lazy-keep',
			retry: { strategy: 'exponential', maxCount: 5, initialDelay: 1000 },
			eoseTimeout: 5000,
			okTimeout: 5000,
			skipFetchNip11: true
		});
		rxNostr.setDefaultRelays(['wss://relay.example']);
		const states: string[] = [];
		rxNostr.createConnectionStateObservable().subscribe((p) => states.push(p.state));
		const req = createRxForwardReq();
		rxNostr.use(req).subscribe(() => {});
		req.emit({ kinds: [24133], '#p': ['f'.repeat(64)] });
		await vi.advanceTimersByTimeAsync(10);
		const first = FakeSocket.all[0];
		expect(first.received.filter((m) => m[0] === 'REQ')).toHaveLength(1);

		// 回線が揺れて、接続が黙って死んだ（直前まで返事が来ていた）
		first.dead = true;
		const event = (n: number) =>
			({ id: String(n).repeat(64), kind: 24133, pubkey: 'f'.repeat(64), created_at: 1, tags: [], content: '', sig: 's' }) as NostrEvent;
		rxNostr.send(event(1)).subscribe({ error: () => {} });
		states.length = 0;
		await vi.advanceTimersByTimeAsync(ANSWER_TIMEOUT_MS + 1500);

		// つなぎ直して connected になる（nostr-login はこれを見て、返事の来ていない依頼を送り直す）
		expect(states).toEqual(['waiting-for-retrying', 'retrying', 'connected']);
		expect(FakeSocket.all).toHaveLength(2);
		// 新しい接続で、購読を張り直している
		const second = FakeSocket.all[1];
		expect(second.received.filter((m) => m[0] === 'REQ' && !String(m[1]).startsWith('okra-alive-'))).toHaveLength(1);

		// そのあとの送信は新しい接続に届く
		rxNostr.send(event(2)).subscribe({ error: () => {} });
		await vi.advanceTimersByTimeAsync(10);
		expect(second.received).toContainEqual(['EVENT', event(2)]);
		expect(first.received).not.toContainEqual(['EVENT', event(2)]);
		rxNostr.dispose();
	});
});
