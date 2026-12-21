// 署名の確かめ（rx-nostr の verifier）を、同じイベントで繰り返さないようにする。
// rx-nostr は届いたものを全部確かめるので、同じイベントを読み込みリレーの数だけ（タイムラインを読み直せばその分も）確かめていた。
// 署名（schnorr）の確かめは重い（2026-11-25 にこの作業環境で 1 件約 1.5ms）ので、一度通ったものは覚えておく。
// 2回目からは、ID が中身から計算した値と同じかだけ確かめる（軽い）。署名は ID と公開鍵に対するものなので、
// 「同じ ID・公開鍵・署名」で一度通っていて、中身がその ID のものなら、署名も正しい
// rx-nostr の verifier は中身から計算した ID で署名を確かめるだけで、書かれた ID と同じかは見ない。
// そのままだと、他人の投稿の ID を名乗った（署名は自分の正しい）イベントが通り、同じ ID の本物を押しのけてしまう。
// なので初めて届いたときも、ID が中身と合っているかを先に確かめる（ID の計算は署名の確かめの 1% 未満と軽い）
import { getEventHash } from 'nostr-tools/pure';
import { trimOldest } from './bounded';
import type { NostrEvent } from './types';

/** 覚えておく数（超えたら古く入れたものから忘れる） */
const VERIFIED_MAX = 50_000;

export function cachedVerifier(
	verify: (event: NostrEvent) => Promise<boolean>,
	max = VERIFIED_MAX
): (event: NostrEvent) => Promise<boolean> {
	/** 確かめ終えた・確かめている途中のもの（ID＋公開鍵＋署名 -> 結果） */
	const results = new Map<string, Promise<boolean>>();
	const idMatches = (event: NostrEvent) => {
		try {
			return getEventHash(event) === event.id;
		} catch {
			return false;
		}
	};
	return (event) => {
		if (typeof event?.id !== 'string' || typeof event.sig !== 'string' || typeof event.pubkey !== 'string') {
			return verify(event);
		}
		const key = `${event.id}${event.pubkey}${event.sig}`;
		const known = results.get(key);
		if (known) return known.then((ok) => ok && idMatches(event));
		if (!idMatches(event)) return Promise.resolve(false);
		const p = verify(event).catch(() => false);
		results.set(key, p);
		trimOldest(results, max);
		// 通らなかったものは覚えない（次に届いたときもう一度確かめる）
		void p.then((ok) => {
			if (!ok && results.get(key) === p) results.delete(key);
		});
		return p;
	};
}
