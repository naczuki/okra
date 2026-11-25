import type { NostrEvent } from './types';

/** 最初の1件で先に進み、そのあと届いた新しい版を知らせる取得（client.ts の fetchLatestEarly） */
export interface EarlyLatest {
	/** 最初に届いた1件。1件も届かなければ、問い合わせを終えたときに undefined */
	first: Promise<NostrEvent | undefined>;
	/** 問い合わせを終えたとき（全部のリレーの返事か時間切れ）。そこまでに届いた一番新しい版 */
	settled: Promise<NostrEvent | undefined>;
}

/**
 * 置き換え可能イベントの最新版を、ほかのリレーの返事を待たずに使う。
 * run は問い合わせを始め、届いたイベント（同じ ID は1回）を onEvent に渡し、全部のリレーの返事か時間切れで終わる。
 * 最初の1件で first を返し、そのあとそれより新しい版（created_at が新しいもの）が届くたびに onNewer に渡す
 */
export function firstThenNewer(
	run: (onEvent: (event: NostrEvent) => void) => Promise<unknown>,
	onNewer?: (event: NostrEvent) => void
): EarlyLatest {
	let latest: NostrEvent | undefined;
	let answered = false;
	let answer!: (event: NostrEvent | undefined) => void;
	const first = new Promise<NostrEvent | undefined>((resolve) => (answer = resolve));
	const settled = run((event) => {
		if (!answered) {
			answered = true;
			latest = event;
			answer(event);
			return;
		}
		if (latest && event.created_at <= latest.created_at) return;
		latest = event;
		onNewer?.(event);
	}).then(
		() => latest,
		() => latest
	);
	void settled.then((event) => {
		if (answered) return;
		answered = true;
		answer(event);
	});
	return { first, settled };
}
