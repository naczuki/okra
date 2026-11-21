// リポストした人の「リポストの直後の投稿」。スレッド画面の一覧（▽）で「直後の投稿を取得」を押したときだけ取る。
//
// リレーは「新しい順に limit 件」しか返さないので、リポストの時刻から先を時間の幅（窓）で区切り、
// 窓の中を抜けなく読んで（前後のタイムラインと同じ readRange）一番古いものを取る。
// 窓に何も無ければ幅を広げて先へ進め、多すぎれば幅を狭めて読み直す。今まで探して無ければ「無い」。
// 探す先は、その人の書き込みリレー（NIP-65）・リポストを受け取ったリレー・既定の読み込みリレー
import { SvelteMap } from 'svelte/reactivity';
import { MIN_SPAN, PAGE, readRange, type TimelineSpec } from './around.svelte';
import { fetchEvents, relayHint } from './client';
import { parseRelayList } from './relays';
import { settings } from '../stores/settings.svelte';
import type { NostrEvent } from './types';

export type AfterRepost =
	| { state: 'loading' }
	| { state: 'found'; event: NostrEvent }
	/** 今まで探したが無かった */
	| { state: 'none' }
	/** リレーから返事が無かった */
	| { state: 'failed' };

/** リポストの ID -> そのリポストをした人の、リポストの直後の投稿 */
export const afterReposts = new SvelteMap<string, AfterRepost>();

/** 探す種類（ふつうの投稿。返信も含む） */
const KINDS = [1];
/** 最初の窓の幅（1時間）。何も無ければ4倍ずつ広げる */
const FIRST_SPAN = 3600;
/** 窓の中がこれより多ければ、読み切る前にやめて窓を狭める */
const WINDOW_CAP = PAGE * 2;
/** 同時に探す人数 */
const CONCURRENCY = 3;

/**
 * pubkey の人が since（含む）より後に最初に書いた投稿を探す。
 * spec のフィルタは、その人の投稿（kinds・authors）だけにしておく
 */
export async function findNextPost(
	spec: TimelineSpec,
	pubkey: string,
	since: number,
	now = Math.floor(Date.now() / 1000)
): Promise<Exclude<AfterRepost, { state: 'loading' }>> {
	let lo = since;
	let span = FIRST_SPAN;
	while (lo <= now) {
		const hi = lo + span - 1;
		const toNow = hi >= now;
		// 一番狭い窓では、多くても読み切る
		const cap = span > MIN_SPAN ? WINDOW_CAP : Infinity;
		const res = await readRange(spec, lo, toNow ? undefined : hi, cap);
		if (res.kind === 'failed') return { state: 'failed' };
		if (res.kind === 'too-many') {
			span = Math.max(MIN_SPAN, Math.floor(span / 4));
			continue;
		}
		// リレーが条件どおりに絞らなかったときに備えて、手元でも確かめる
		const hits = res.events.filter(
			(e) =>
				e.pubkey === pubkey &&
				KINDS.includes(e.kind) &&
				e.created_at >= lo &&
				(toNow || e.created_at <= hi)
		);
		if (hits.length > 0) {
			return { state: 'found', event: hits.reduce((a, b) => (b.created_at < a.created_at ? b : a)) };
		}
		if (toNow) return { state: 'none' };
		lo = hi + 1;
		span *= 4;
	}
	return { state: 'none' };
}

/** 人ごとの書き込みリレー（NIP-65 kind:10002 の write、wss:// を4つまで）。まとめて1回で問い合わせる */
async function writeRelaysOf(pubkeys: string[]): Promise<Map<string, string[]>> {
	const out = new Map<string, string[]>();
	if (pubkeys.length === 0) return out;
	const events = await fetchEvents(
		{ kinds: [10002], authors: pubkeys },
		{ relays: settings.indexRelays, withDefault: true, timeout: 5000 }
	);
	const latest = new Map<string, NostrEvent>();
	for (const e of events) {
		if (e.kind !== 10002 || !pubkeys.includes(e.pubkey)) continue;
		const prev = latest.get(e.pubkey);
		if (!prev || prev.created_at < e.created_at) latest.set(e.pubkey, e);
	}
	for (const [pubkey, e] of latest) {
		out.set(
			pubkey,
			parseRelayList(e)
				.filter((r) => r.write && r.url.startsWith('wss://'))
				.map((r) => r.url)
				.slice(0, 4)
		);
	}
	return out;
}

/** まだ取っていない（か、前に返事が無かった）リポストについて、直後の投稿を探す */
export async function loadAfterReposts(reposts: NostrEvent[]): Promise<void> {
	const todo = reposts.filter((r) => {
		const s = afterReposts.get(r.id);
		return !s || s.state === 'failed';
	});
	if (todo.length === 0) return;
	for (const r of todo) afterReposts.set(r.id, { state: 'loading' });
	let relaysOf = new Map<string, string[]>();
	try {
		relaysOf = await writeRelaysOf([...new Set(todo.map((r) => r.pubkey))]);
	} catch {
		// 書き込みリレーが分からなくても、既定の読み込みリレーとリポストを受け取ったリレーで探す
	}
	const queue = [...todo];
	const worker = async () => {
		for (let r = queue.shift(); r; r = queue.shift()) {
			const hint = relayHint(r.id);
			const relays = [...(relaysOf.get(r.pubkey) ?? []), ...(hint ? [hint] : [])];
			const spec: TimelineSpec = {
				filters: [{ kinds: KINDS, authors: [r.pubkey] }],
				relays,
				withDefault: true
			};
			let result: AfterRepost;
			try {
				result = await findNextPost(spec, r.pubkey, r.created_at);
			} catch {
				result = { state: 'failed' };
			}
			afterReposts.set(r.id, result);
		}
	};
	await Promise.all(Array.from({ length: Math.min(CONCURRENCY, todo.length) }, worker));
}

/** リポストから直後の投稿までの間（「3分後」など） */
export function elapsedLabel(seconds: number): string {
	const s = Math.max(0, Math.floor(seconds));
	if (s < 60) return `${s}秒後`;
	if (s < 3600) return `${Math.floor(s / 60)}分後`;
	if (s < 86_400) return `${Math.floor(s / 3600)}時間後`;
	return `${Math.floor(s / 86_400)}日後`;
}
