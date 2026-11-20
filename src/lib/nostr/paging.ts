// タイムラインを古い方へ読み進めるときに、途中を抜かさないための計算。
//
// リレーは「条件に合うものを新しい順に limit 件」返すが、リレーごとに持っている投稿の量が違うので、
// limit 件で届く時間の幅もリレーごとに違う（多く持つリレーは直近数分、少ないリレーは数時間分）。
// 全部まとめて一番古いところから続きを読むと、多く持つリレーの途中が抜ける。
// そこで、リレー×フィルタごとに「どこまで読んだか（続きの位置）」を持ち、
// 全部の続きの位置のうち一番新しいところ（床）より新しい分だけを、抜けの無い範囲として表示する。
// 「もっと見る」では、床を決めているリレー×フィルタにだけ続きを聞く（読んである分は取り直さない）。
import { isFiltered, type LazyFilter } from 'rx-nostr';
import { relayKey } from './relays';
import type { NostrEvent } from './types';

type MatchFilter = Exclude<Parameters<typeof isFiltered>[1], unknown[]>;

/** 続きの位置。number＝次はこの時刻（含む）から遡る、'done'＝取り切った */
export type Cursor = number | 'done';

/** 1つのリレーへの問い合わせ */
export interface PageQuery {
	relay: string;
	/** 元のフィルタ（base）の添字。filters と同じ並び */
	indices: number[];
	filters: LazyFilter[];
}

/** 1つのリレーからの返事 */
export interface PageReply {
	/** EOSE（か CLOSED）が届いた。届かずに時間切れになったものは途中で切れている */
	finished: boolean;
	events: NostrEvent[];
}

export type PageOutcome =
	/** この時刻（含む）より新しい分は、返事をくれたリレーについて抜けなく揃った */
	| { kind: 'floor'; floor: number }
	/** 全部取り切った */
	| { kind: 'done' }
	/** どのリレーからも返事が無かった（続きの位置は変えない） */
	| { kind: 'none' };

export class Paging {
	readonly base: LazyFilter[];
	readonly #limits: number[];
	/** 照合用（since・until・limit を外したもの） */
	readonly #match: MatchFilter[];
	/** relayKey -> フィルタごとの続きの位置（undefined＝まだ・返事が無かった） */
	#cursors = new Map<string, (Cursor | undefined)[]>();
	/** 表示してよい一番古い時刻。undefined はまだ決まっていない */
	floor: number | undefined;

	constructor(base: LazyFilter[], pageSize: number) {
		this.base = base;
		this.#limits = base.map((f) => f.limit ?? pageSize);
		this.#match = base.map(({ since: _s, until: _u, limit: _l, ...rest }) => rest as MatchFilter);
	}

	/**
	 * 次に問い合わせる分。まだ床が決まっていなければ全部のリレーに新しい方から。
	 * 決まっていれば、床を決めているリレー×フィルタに続きを聞く。
	 * 返事の無かったリレー・新しく加わったリレーは、今の床から加わる（canAsk が false なら今回は聞かない）
	 */
	plan(relays: string[], canAsk: (relay: string) => boolean = () => true): PageQuery[] {
		const targets = new Map<string, string>();
		for (const r of relays) if (!targets.has(relayKey(r))) targets.set(relayKey(r), r);
		// 使わなくなったリレーは忘れる
		for (const key of [...this.#cursors.keys()]) if (!targets.has(key)) this.#cursors.delete(key);
		const floor = this.floor;
		if (floor === -Infinity) return [];

		const out: PageQuery[] = [];
		for (const [key, relay] of targets) {
			if (!canAsk(relay)) continue;
			const cursors = this.#cursors.get(key);
			const indices: number[] = [];
			const filters: LazyFilter[] = [];
			this.base.forEach((f, i) => {
				const c = cursors?.[i];
				if (c === 'done') return;
				let until: number | undefined;
				if (floor === undefined) until = undefined;
				else if (c === undefined) until = floor;
				else if (c >= floor) until = c;
				else return; // この床より先まで読んである
				indices.push(i);
				filters.push(until === undefined ? { ...f, limit: this.#limits[i] } : { ...f, until, limit: this.#limits[i] });
			});
			if (indices.length > 0) out.push({ relay, indices, filters });
		}
		return out;
	}

	/** そのリレーの返事のうち、base[i] に合うものの時刻（新しい順） */
	#times(i: number, events: NostrEvent[]): number[] {
		return events
			.filter((e) => isFiltered(e, this.#match[i]))
			.map((e) => e.created_at)
			.sort((a, b) => b - a);
	}

	/**
	 * 上限まで返したリレー×フィルタの「limit 件目の時刻」。
	 * 別のフィルタの分で同じフィルタに合うものが余分に混ざることがあるので、一番古いものではなく limit 件目を使う
	 */
	#fullAt(i: number, events: NostrEvent[]): number | undefined {
		const times = this.#times(i, events);
		return times.length >= this.#limits[i] ? times[this.#limits[i] - 1] : undefined;
	}

	/**
	 * 最初の読み込みの途中経過：その時点で上限まで返したリレー×フィルタだけで見た床。
	 * 届くにつれて上がっていく（下がらない）ので、届いた分から表示するときに使う
	 */
	provisional(queries: PageQuery[], received: Map<string, NostrEvent[]>): number | undefined {
		let floor: number | undefined;
		for (const q of queries) {
			const events = received.get(relayKey(q.relay));
			if (!events) continue;
			for (const i of q.indices) {
				const at = this.#fullAt(i, events);
				if (at !== undefined && (floor === undefined || at > floor)) floor = at;
			}
		}
		return floor;
	}

	/** 1回分の返事を反映して、床を決め直す */
	apply(queries: PageQuery[], replies: Map<string, PageReply>): PageOutcome {
		for (const q of queries) {
			const key = relayKey(q.relay);
			const reply = replies.get(key);
			const cursors = this.#cursors.get(key) ?? this.base.map(() => undefined);
			const answered = !!reply && (reply.finished || reply.events.length > 0);
			q.indices.forEach((i, j) => {
				if (!reply || !answered) {
					cursors[i] = undefined;
					return;
				}
				const times = this.#times(i, reply.events);
				const limit = this.#limits[i];
				if (reply.finished && times.length < limit) {
					cursors[i] = 'done';
					return;
				}
				if (times.length === 0) {
					// 途中で切れて、このフィルタの分は1件も来なかった
					cursors[i] = undefined;
					return;
				}
				// 上限まで返した：limit 件目まで揃っている。途中で切れた：届いた一番古いところまで
				let c = times[Math.min(limit, times.length) - 1];
				const until = q.filters[j].until;
				// 同じ秒に上限以上あって進めないときは、1秒だけ先へ進める（リアクションの取得と同じ）
				if (typeof until === 'number' && c >= until) c = until - 1;
				cursors[i] = c;
			});
			this.#cursors.set(key, cursors);
		}
		return this.#settle();
	}

	#settle(): PageOutcome {
		let floor = -Infinity;
		let numeric = false;
		let done = false;
		let unknown = false;
		for (const cursors of this.#cursors.values()) {
			for (const c of cursors) {
				if (c === 'done') done = true;
				else if (c === undefined) unknown = true;
				else {
					numeric = true;
					if (c > floor) floor = c;
				}
			}
		}
		if (numeric) {
			this.floor = floor;
			return { kind: 'floor', floor };
		}
		// 返事の無かったリレーがあるうちは「取り切った」にしない（つながったらまた聞く）
		if (done && !unknown) {
			this.floor = -Infinity;
			return { kind: 'done' };
		}
		return { kind: 'none' };
	}

	/** 新しい方を残して古い方を外したとき：全部のリレー×フィルタをこの時刻から読み直す */
	restartFrom(at: number) {
		for (const [key, cursors] of this.#cursors) this.#cursors.set(key, cursors.map(() => at));
		this.floor = at;
	}
}
