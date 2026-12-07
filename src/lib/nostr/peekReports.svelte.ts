// 覗く TL のユーザーが通報（kind:1984）されているかを、覗く TL のリレーに聞いて覚える。決まりは peek.ts。
// yabu.me は何人分もまとめて聞くと、通報はすぐ届きはじめるのに返事の終わり（EOSE）が10秒以上来ないことがある
// （12-07 測った。1人分ならすぐ来る）。なので最初に少しだけ待ってから出し、あとから届いた通報でも消す
import { SvelteSet } from 'svelte/reactivity';
import { streamEvents } from './client';
import { addReports, PEEK_RELAYS, type Reporters } from './peek';

/** 出してよくなったユーザー（通報を少し待った） */
export const reportChecked = new SvelteSet<string>();
/** 通報が多くて出さないユーザー */
export const reportBlocked = new SvelteSet<string>();

/** 出す前に通報を待つ長さ */
const GRACE_MS = 1500;

const reporters: Reporters = new Map();
const seen = new Set<string>();
const pending: string[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;

/** まだならまとめて聞きに行く（少し待って、そのあいだに来た分を1回で） */
export function requestReportCheck(pubkey: string): void {
	if (seen.has(pubkey)) return;
	seen.add(pubkey);
	pending.push(pubkey);
	timer ??= setTimeout(flush, 200);
}

function flush() {
	timer = undefined;
	const batch = pending.splice(0);
	for (let i = 0; i < batch.length; i += 100) check(batch.slice(i, i + 100));
}

function check(pubkeys: string[]) {
	const release = () => {
		for (const pk of pubkeys) reportChecked.add(pk);
	};
	const graceTimer = setTimeout(release, GRACE_MS);
	streamEvents(
		{ kinds: [1984], '#p': pubkeys },
		(reports) => {
			for (const pk of addReports(reporters, reports)) reportBlocked.add(pk);
		},
		{ relays: [...PEEK_RELAYS], timeout: 15_000 }
	)
		.catch(() => {
			// 聞けなかったときは通報なしとして出す（覗く TL が空のままになるよりよい）
		})
		.finally(() => {
			clearTimeout(graceTimer);
			release();
		});
}
