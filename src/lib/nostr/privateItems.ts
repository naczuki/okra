// NIP-51 のリストの非公開の項目（content の暗号文）。window.nostr（nostr-login が用意する）で暗号化・復号する。
// 書くときは NIP-44、読むときは NIP-04 の暗号文（"?iv=" を含む）も読む（NIP-51）
import { isNip04Ciphertext, parsePrivateTags } from './mutelist';

/**
 * キーストアの応答を待つ時間。nostr-login の NIP-46 の待ち時間（60秒）より少し長くして、
 * 時間切れや「許可が無い」などの nostr-login の理由のほうを先に出す
 */
const SIGNER_WAIT_MS = 70_000;

export function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => reject(new Error(message)), ms);
		p.then(
			(v) => {
				clearTimeout(timer);
				resolve(v);
			},
			(e) => {
				clearTimeout(timer);
				reject(e instanceof Error ? e : new Error(String(e)));
			}
		);
	});
}

/** 最後に頼んだ暗号化・復号が終わる（成功でも失敗でも）と解決する。失敗しても次の頼みを止めない */
let signerTail: Promise<unknown> = Promise.resolve();

/**
 * 署名アプリへの暗号化・復号の頼みを1件ずつにする（前の頼みの返事か時間切れを待ってから次を頼む）。
 * Nostash（NIP-07）は返事の宛先を1つしか覚えておらず、同時に頼むと前の頼みの返事が次の頼みに届き、
 * 前の頼みには返事が来ない（https://github.com/tyiu/nostash/issues/1）。ログインした直後にミュート・
 * ブックマーク・フォローセットを一度に復号すると、中身が1つずつずれて別のリストに入ってしまう。
 * 待ち時間は署名アプリに頼んだときから数える（前の頼みを待っている間に時間切れにしない）
 */
function oneAtATime<T>(ask: () => Promise<T>, message: string): Promise<T> {
	const run = signerTail.then(() => withTimeout(ask(), SIGNER_WAIT_MS, message));
	signerTail = run.catch(() => {});
	return run;
}

/** 非公開の項目を復号して読む（空なら []） */
export async function decryptPrivateTags(content: string, me: string): Promise<string[][]> {
	if (!content.trim()) return [];
	const n = window.nostr;
	const timeout = '非公開の項目の復号がタイムアウトしました';
	let plain: string;
	if (isNip04Ciphertext(content)) {
		const nip04 = n?.nip04;
		if (!nip04) throw new Error('この署名方法は NIP-04 の復号に対応していません');
		plain = await oneAtATime(() => nip04.decrypt(me, content), timeout);
	} else {
		const nip44 = n?.nip44;
		if (!nip44) throw new Error('この署名方法は NIP-44 の復号に対応していません');
		plain = await oneAtATime(() => nip44.decrypt(me, content), timeout);
	}
	return parsePrivateTags(plain);
}

/** 非公開の項目を NIP-44 で暗号化する（無ければ空文字）。what は「非公開でミュート」など、できないときの文言 */
export async function encryptPrivateTags(tags: string[][], me: string, what: string): Promise<string> {
	if (tags.length === 0) return '';
	const nip44 = window.nostr?.nip44;
	if (!nip44) throw new Error(`この署名方法は NIP-44 の暗号化に対応していないため、${what}できません`);
	return oneAtATime(() => nip44.encrypt(me, JSON.stringify(tags)), '暗号化がタイムアウトしました');
}
