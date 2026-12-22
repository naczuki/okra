// NIP-46 のリレーへの WebSocket で、黙って死んだ接続に気づく。
// スマホの回線が不安定になったとき（基地局や Wi-Fi・モバイル回線の切り替わりなど）や、しばらく放っておいた
// 接続・画面を離れていた間の接続は、閉じた知らせ（close）が来ないまま、送っても相手に届かない接続になることが
// ある。rx-nostr は close が来ればつなぎ直す（購読と、OK を待っている送信も送り直す）が、来なければ
// 「つながっている」のままで、nostr-login の「つなぎ直し」（RelayHealthManager）も何もしない。署名の依頼が
// リレーに届かず、署名アプリには何も来ないまま、時間切れまで待つことになる（2026-11-29 にユーザーから、
// Amber でも nokandro でも、okra を開いた直後は書けるのに、時間がたつと（回線が不安定になったあとかもしれない）
// 署名が終わらなくなると聞いた）。
// リレーは送ったもの（EVENT・REQ・AUTH・COUNT）に必ず返事をする（OK・EOSE・COUNT など）ので、送ってから
// 少し待っても何も届かなければ、死んだ接続として close を出し、rx-nostr につなぎ直させる。画面に戻ったとき・
// 回線が戻ったときは、小さな問い合わせ（REQ。EOSE がすぐ返る）を送って同じように確かめる

/** 送ってから、これだけ待っても何も届かなければ、死んだ接続とする */
export const ANSWER_TIMEOUT_MS = 4_000;
/** 画面に戻ったとき・回線が戻ったときは、これより長く何も届いていない接続を確かめる */
export const RESUME_QUIET_MS = 2_000;
/** rx-nostr が、使い終わった接続を切るときの番号（rx-nostr の WebSocketCloseCode.RX_NOSTR_IDLE） */
export const IDLE_CLOSE_CODE = 4537;
/** 確かめる問い合わせの購読 ID の頭（この ID への返事は rx-nostr に渡さない） */
const PROBE_PREFIX = 'okra-alive-';
/** 無いイベントの ID（問い合わせると、すぐ EOSE が返る） */
const NO_SUCH_ID = '0'.repeat(64);
const OPEN = 1;

export interface LiveSocketOptions {
	/**
	 * 送ったものに ANSWER_TIMEOUT_MS のうちに何も届かなくても、すぐ死んだとせず、確かめる問い合わせ（EOSE がすぐ返る）を
	 * 送ってもう一度待つ。返事に時間のかかる問い合わせ（検索・大きな REQ）を送るふつうのリレー向け。
	 * 遅いだけのリレーを切ってつなぎ直し、同じ REQ をまた送る、を繰り返さないため
	 */
	probeBeforeKill?: boolean;
	/**
	 * rx-nostr が使い終わった接続を切った（IDLE_CLOSE_CODE）とき、相手の返事を待たずに「その番号で閉じた」と知らせる。
	 * 同じ番号で閉じ返さないリレー（番号なし・別の番号・返事をせずに回線を切る）だと、rx-nostr は「急に切れた」と
	 * みなしてつなぎ直し、使わない接続がそのまま残り続けていた（2026-12-22）
	 */
	settleIdleClose?: boolean;
}

type SocketCtor = new (url: string | URL, protocols?: string | string[]) => WebSocket;

/** 問い合わせへの返事（["EOSE", id]・["CLOSED", id, …]）なら、その種類と ID */
function probeReply(data: unknown): { type: string; id: string } | null {
	if (typeof data !== 'string' || !data.includes(PROBE_PREFIX)) return null;
	try {
		const msg = JSON.parse(data) as unknown;
		if (!Array.isArray(msg) || typeof msg[1] !== 'string') return null;
		if (msg[0] !== 'EOSE' && msg[0] !== 'CLOSED') return null;
		return { type: msg[0], id: msg[1] };
	} catch {
		return null;
	}
}

/** rx-nostr に渡す close（CloseEvent の無い環境では code を付けた Event） */
function closeEvent(code: number, reason: string): Event {
	if (typeof CloseEvent === 'function') return new CloseEvent('close', { code, reason });
	return Object.assign(new Event('close'), { code, reason, wasClean: false });
}

/**
 * 黙って死んだ接続に気づく WebSocket を作る（Base はふつう端末の WebSocket）。
 * 死んだと分かったら、本物の close を待たずに close（1006＝異常な切断）を出す。rx-nostr はそれでつなぎ直す
 */
export function createLiveWebSocket(
	Base: SocketCtor,
	now: () => number = () => Date.now(),
	opts: LiveSocketOptions = {}
) {
	const sockets = new Set<LiveWebSocket>();

	class LiveWebSocket extends Base {
		#heardAt: number;
		/** 送ったものへの返事を待っている間のタイマー（何か届けば止める） */
		#answerTimer: ReturnType<typeof setTimeout> | undefined;
		/** 返事をまだ受け取っていない問い合わせの ID */
		#probeIds = new Set<string>();
		#dead = false;
		/** 今待っているのは、確かめる問い合わせへの返事か */
		#probing = false;
		/** 死んだ接続として close を出したあと（本物の close などは rx-nostr に渡さない） */
		#closeReported = false;

		constructor(url: string | URL, protocols?: string | string[]) {
			super(url, protocols);
			this.#heardAt = now();
			sockets.add(this);
			// ここで足す受け手は、rx-nostr があとから足す受け手より先に呼ばれる
			this.addEventListener('open', () => (this.#heardAt = now()));
			this.addEventListener('message', (e) => this.#onMessage(e as MessageEvent));
			this.addEventListener('error', (e) => {
				if (this.#closeReported) e.stopImmediatePropagation();
			});
			this.addEventListener('close', (e) => {
				if (this.#closeReported) {
					e.stopImmediatePropagation();
					return;
				}
				clearTimeout(this.#answerTimer);
				this.#answerTimer = undefined;
				sockets.delete(this);
			});
		}

		send(data: Parameters<WebSocket['send']>[0]): void {
			super.send(data);
			// CLOSE には返事が無いこともあるので待たない
			if (typeof data === 'string' && !data.startsWith('["CLOSE"')) this.#waitForAnswer();
		}

		close(code?: number, reason?: string): void {
			// 引数なしの close() と、close(undefined) は同じ（番号なしで閉じる）
			super.close(code, reason);
			if (opts.settleIdleClose && code === IDLE_CLOSE_CODE) this.#finish(code, 'idle');
		}

		/** 何も届かないまま quietMs より長くたっていれば、生きているか確かめる */
		checkIfQuiet(quietMs: number): void {
			if (now() - this.#heardAt > quietMs) this.check();
		}

		/** 生きているか確かめる問い合わせを送る（返事を待っている途中なら何もしない） */
		check(): void {
			if (this.#dead || this.#answerTimer !== undefined || this.readyState !== OPEN) return;
			const id = PROBE_PREFIX + Math.random().toString(36).slice(2, 10);
			try {
				super.send(JSON.stringify(['REQ', id, { ids: [NO_SUCH_ID], limit: 1 }]));
			} catch {
				return;
			}
			this.#probeIds.add(id);
			this.#probing = true;
			this.#waitForAnswer();
		}

		/** ANSWER_TIMEOUT_MS のうちに何も届かなければ、死んだ接続とする（もう待っていればそのまま） */
		#waitForAnswer(): void {
			if (this.#dead || this.#answerTimer !== undefined || this.readyState !== OPEN) return;
			this.#answerTimer = setTimeout(() => this.#onSilence(), ANSWER_TIMEOUT_MS);
		}

		/** 待っても何も届かなかった。確かめる問い合わせをまだ送っていなければ送ってもう一度待ち、送っていれば死んだとする */
		#onSilence(): void {
			this.#answerTimer = undefined;
			if (opts.probeBeforeKill && !this.#probing && !this.#dead && this.readyState === OPEN) {
				this.check();
				if (this.#probing) return;
			}
			this.#kill();
		}

		#onMessage(e: MessageEvent): void {
			if (this.#dead) {
				e.stopImmediatePropagation();
				return;
			}
			this.#heardAt = now();
			this.#probing = false;
			// 待っていた返事でなくても、何か届けば生きている
			clearTimeout(this.#answerTimer);
			this.#answerTimer = undefined;
			const reply = this.#probeIds.size > 0 ? probeReply(e.data) : null;
			if (!reply || !this.#probeIds.has(reply.id)) return;
			e.stopImmediatePropagation();
			this.#probeIds.delete(reply.id);
			if (reply.type === 'EOSE') {
				try {
					super.send(JSON.stringify(['CLOSE', reply.id]));
				} catch {
					// 送れなければそのまま（次に確かめるときに分かる）
				}
			}
		}

		#kill(): void {
			this.#answerTimer = undefined;
			if (this.#dead) return;
			try {
				super.close();
			} catch {
				// 閉じられなくても、rx-nostr には閉じたと知らせる
			}
			// 本物の close はいつ来るか分からない（相手に届かないので、閉じるやりとりも終わらない）
			this.#finish(1006, 'no answer from relay');
		}

		/** 本物の close を待たずに、閉じたと知らせる。このあとに届くもの（本物の close も）は rx-nostr に渡さない */
		#finish(code: number, reason: string): void {
			if (this.#dead || this.#closeReported) return;
			this.#dead = true;
			sockets.delete(this);
			this.dispatchEvent(closeEvent(code, reason));
			this.#closeReported = true;
		}
	}

	if (typeof document !== 'undefined' && typeof window !== 'undefined') {
		// 画面に戻ったとき・回線が戻ったとき：裏にいた間や回線が切れていた間に、接続が死んでいることが多い
		// （回線が揺れただけでは online は来ないことが多い。そのときは次に送ったときに分かる）
		const onResume = () => {
			if (document.visibilityState === 'hidden') return;
			for (const socket of sockets) socket.checkIfQuiet(RESUME_QUIET_MS);
		};
		document.addEventListener('visibilitychange', onResume);
		window.addEventListener('focus', onResume);
		window.addEventListener('pageshow', onResume);
		window.addEventListener('online', onResume);
	}

	return LiveWebSocket;
}

/** nostr-login の NIP-46 のリレーが使う WebSocket（パッチを当てた RelayPool が読む） */
const NIP46_SOCKET_KEY = '__okraNip46WebSocket';

/**
 * nostr-login の NIP-46 のリレーに、黙って死んだ接続に気づく WebSocket を使わせる。
 * nostr-login を読み込む前に呼ぶ（RelayPool を作るときに読まれる）。ほかのリレーの接続は変えない
 */
export function useLiveSocketForNip46(): void {
	if (typeof WebSocket === 'undefined') return;
	const g = globalThis as unknown as Record<string, unknown>;
	g[NIP46_SOCKET_KEY] ??= createLiveWebSocket(WebSocket);
}
