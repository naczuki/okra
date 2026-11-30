// NIP-51 のリストの非公開の項目（content の暗号文）。window.nostr（nostr-login が用意する）で暗号化・復号する。
// 書くときは NIP-44、読むときは NIP-04 の暗号文（"?iv=" を含む）も読む（NIP-51）
import { isNip04Ciphertext, isNip44Payload, parsePrivateTags } from './mutelist';
import { askSigner } from './signerQueue';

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

/**
 * 署名アプリに依頼し（ほかの依頼との順番は signerQueue.ts）、返事が来なければ時間切れにする。
 * 待ち時間は署名アプリに依頼したときから数える（前の依頼を待っている間に時間切れにしない）
 */
function oneAtATime<T>(ask: () => Promise<T>, message: string): Promise<T> {
	return askSigner(() => withTimeout(ask(), SIGNER_WAIT_MS, message));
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
		// 暗号文の形でないものは署名アプリに依頼せずに「読めない」とする（無いものとはしない。保存すると消えてしまうので）
		if (!isNip44Payload(content)) throw new Error('非公開の項目が暗号文の形になっていません');
		const nip44 = n?.nip44;
		if (!nip44) throw new Error('この署名方法は NIP-44 の復号に対応していません');
		plain = await oneAtATime(() => nip44.decrypt(me, content), timeout);
	}
	return parsePrivateTags(plain);
}

/**
 * 非公開の項目を NIP-44 で暗号化する（無ければ空文字）。what は「非公開でミュート」など、できないときの文言。
 * keepEmpty なら、項目が無くても空の配列を暗号化する（非公開のリストだと分かるようにするため）
 */
export async function encryptPrivateTags(
	tags: string[][],
	me: string,
	what: string,
	keepEmpty = false
): Promise<string> {
	if (tags.length === 0 && !keepEmpty) return '';
	const nip44 = window.nostr?.nip44;
	if (!nip44) throw new Error(`この署名方法は NIP-44 の暗号化に対応していないため、${what}できません`);
	return oneAtATime(() => nip44.encrypt(me, JSON.stringify(tags)), '暗号化がタイムアウトしました');
}

/**
 * 非公開の項目を、もとの暗号文と同じ方式で暗号化し直す（もとが NIP-04 なら NIP-04、ほかは NIP-44）。
 * 古い形式のリスト（kind:30001）は、作ったクライアントが NIP-04 しか読めないことがあるので、方式を変えない
 */
export async function encryptPrivateTagsLike(
	tags: string[][],
	me: string,
	original: string,
	what: string
): Promise<string> {
	if (tags.length === 0) return '';
	if (!isNip04Ciphertext(original)) return encryptPrivateTags(tags, me, what);
	const nip04 = window.nostr?.nip04;
	if (!nip04) throw new Error(`この署名方法は NIP-04 の暗号化に対応していないため、${what}できません`);
	return oneAtATime(() => nip04.encrypt(me, JSON.stringify(tags)), '暗号化がタイムアウトしました');
}
