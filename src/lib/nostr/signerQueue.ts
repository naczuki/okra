// 署名アプリ（window.nostr）への頼み（署名・暗号化・復号）を1件ずつにする。
// Nostash（NIP-07）は返事の宛先を1つしか覚えておらず、同時に頼むと前の頼みの返事が次の頼みに届き、
// 前の頼みには返事が来ない（https://github.com/tyiu/nostash/issues/1）。ログインした直後にミュート・
// ブックマーク・フォローセットを一度に復号すると、中身が1つずつずれて別のリストに入ってしまう
import { auth } from '../stores/auth.svelte';

/**
 * 前の頼みの返事を、頼んでからこの時間まで待つ。過ぎたら返事を待たずに次を頼む。
 * Nostash は復号に失敗すると返事をしないので、その頼みの時間切れ（70秒）まで後ろを止めないようにする
 */
export const SIGNER_HOLD_MS = 10_000;

/** 最後に頼んだものの番が終わる（返事が来るか、SIGNER_HOLD_MS が過ぎる）と解決する */
let tail: Promise<void> = Promise.resolve();

/**
 * 署名アプリに頼む。前の頼みの返事が来てから（来なければ SIGNER_HOLD_MS 待ってから）頼む。
 * NIP-46（nostr-login の connect）は同時に頼んでもずれず、1件ずつだとリレーの往復を待つぶん遅くなるので、すぐ頼む
 */
export function askSigner<T>(ask: () => Promise<T>): Promise<T> {
	if (auth.method === 'connect') return ask();
	const before = tail;
	let release!: () => void;
	tail = new Promise<void>((resolve) => (release = resolve));
	return before.then(() => {
		// ask がその場で投げても番を返す
		const answer = (async () => ask())();
		const timer = setTimeout(release, SIGNER_HOLD_MS);
		const done = () => {
			clearTimeout(timer);
			release();
		};
		answer.then(done, done);
		return answer;
	});
}
