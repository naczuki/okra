// NIP-05 の確認の結果（プロフィール画面の nip05 の横の印）。同じ人・同じ値は一度だけ確かめる
import { SvelteMap } from 'svelte/reactivity';
import { nip05Matches, nip05PubkeyOf, nip05Url, parseNip05 } from './nip05';

/**
 * pending＝確認中、ok＝nostr.json の公開鍵と一致、ng＝一致しない・その名前が無い・NIP-05 の形でない、
 * unknown＝確かめられなかった（つながらない・CORS で読めない・転送された・JSON でないなど）
 */
export type Nip05State = 'pending' | 'ok' | 'ng' | 'unknown';

const results = new SvelteMap<string, Nip05State>();
const MAX = 300;
const TIMEOUT = 8000;

const keyOf = (pubkey: string, nip05: string) => `${pubkey}\n${nip05}`;

/** 確認の結果（まだ確かめていなければ確かめ始め、pending を返す） */
export function nip05State(pubkey: string, nip05: string): Nip05State {
	const key = keyOf(pubkey, nip05);
	const cur = results.get(key);
	if (cur) return cur;
	queueMicrotask(() => void verify(key, pubkey, nip05));
	return 'pending';
}

async function verify(key: string, pubkey: string, nip05: string) {
	if (results.has(key)) return;
	const id = parseNip05(nip05);
	if (!id) {
		put(key, 'ng');
		return;
	}
	put(key, 'pending');
	const ctrl = new AbortController();
	const timer = setTimeout(() => ctrl.abort(), TIMEOUT);
	try {
		// NIP-05：転送（リダイレクト）には従わない。redirect: 'error' なら転送されたときに失敗する
		const res = await fetch(nip05Url(id), {
			redirect: 'error',
			signal: ctrl.signal,
			headers: { Accept: 'application/json' },
			referrerPolicy: 'no-referrer',
			credentials: 'omit'
		});
		if (res.status === 404) return put(key, 'ng');
		if (!res.ok) return put(key, 'unknown');
		const json: unknown = await res.json();
		put(key, nip05Matches(json, id, pubkey) ? 'ok' : 'ng');
	} catch {
		put(key, 'unknown');
	} finally {
		clearTimeout(timer);
	}
}

function put(key: string, state: Nip05State) {
	results.delete(key);
	results.set(key, state);
	while (results.size > MAX) {
		const oldest = results.keys().next().value;
		if (oldest === undefined) break;
		results.delete(oldest);
	}
}

/** 確かめ直す（プロフィール画面の再読み込み） */
export function forgetNip05(pubkey: string, nip05: string) {
	results.delete(keyOf(pubkey, nip05));
}

/** NIP-05 の識別子（name@domain）から公開鍵を引く（リストにユーザーを追加するとき）。見つからなければ undefined */
export async function lookupNip05(value: string): Promise<string | undefined> {
	const id = parseNip05(value);
	if (!id) return undefined;
	const ctrl = new AbortController();
	const timer = setTimeout(() => ctrl.abort(), TIMEOUT);
	try {
		const res = await fetch(nip05Url(id), {
			redirect: 'error',
			signal: ctrl.signal,
			headers: { Accept: 'application/json' },
			referrerPolicy: 'no-referrer',
			credentials: 'omit'
		});
		if (!res.ok) return undefined;
		return nip05PubkeyOf(await res.json(), id);
	} catch {
		return undefined;
	} finally {
		clearTimeout(timer);
	}
}
