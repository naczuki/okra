// リレーとのつながりの状態（わかる人用モードの印・補助リレーの一覧・リレーの画面に使う）。
// rx-nostr の状態を、画面から読める形で覚えておく。アプリを開いてから一度でも使ったリレーは、切れても一覧に残す（最近使ったもの）
import type { ConnectionState } from 'rx-nostr';
import { rxNostr } from './client';
import { relayKey } from './relays';

/** 画面に出す状態。'ok'＝接続中、'retry'＝再接続中（落ちたがつなぎ直している）、'error'＝エラー（つなげなかった）、null＝無印（ふつうに切れているだけ） */
export type RelayMark = 'ok' | 'retry' | 'error' | null;

export function relayMark(state: ConnectionState | undefined): RelayMark {
	switch (state) {
		case 'connecting':
		case 'connected':
			return 'ok';
		case 'waiting-for-retrying':
		case 'retrying':
			return 'retry';
		case 'error':
		case 'rejected':
			return 'error';
		default:
			return null;
	}
}

/** relayKey -> { 元の URL, 状態 } */
export const relayStates = $state<Record<string, { url: string; state: ConnectionState }>>({});

function set(url: string, state: ConnectionState) {
	// 一度もつながろうとしていないもの（initialized）は、使ったうちに入れない
	const key = relayKey(url);
	if (state === 'initialized' && !relayStates[key]) return;
	relayStates[key] = { url, state };
}

let watching = false;

/** 見張りを始める（アプリを開いたときに1回。止めない） */
export function watchRelayStates() {
	if (watching) return;
	watching = true;
	for (const [url, s] of Object.entries(rxNostr.getAllRelayStatus())) set(url, s.connection);
	rxNostr.createConnectionStateObservable().subscribe(({ from, state }) => set(from, state));
}

/** そのリレーの印 */
export function markOf(url: string): RelayMark {
	return relayMark(relayStates[relayKey(url)]?.state);
}
