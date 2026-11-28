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

/** 非公開の項目を復号して読む（空なら []） */
export async function decryptPrivateTags(content: string, me: string): Promise<string[][]> {
	if (!content.trim()) return [];
	const n = window.nostr;
	let plain: string;
	if (isNip04Ciphertext(content)) {
		if (!n?.nip04) throw new Error('この署名方法は NIP-04 の復号に対応していません');
		plain = await withTimeout(n.nip04.decrypt(me, content), SIGNER_WAIT_MS, '非公開の項目の復号がタイムアウトしました');
	} else {
		if (!n?.nip44) throw new Error('この署名方法は NIP-44 の復号に対応していません');
		plain = await withTimeout(n.nip44.decrypt(me, content), SIGNER_WAIT_MS, '非公開の項目の復号がタイムアウトしました');
	}
	return parsePrivateTags(plain);
}

/** 非公開の項目を NIP-44 で暗号化する（無ければ空文字）。what は「非公開でミュート」など、できないときの文言 */
export async function encryptPrivateTags(tags: string[][], me: string, what: string): Promise<string> {
	if (tags.length === 0) return '';
	const n = window.nostr;
	if (!n?.nip44) throw new Error(`この署名方法は NIP-44 の暗号化に対応していないため、${what}できません`);
	return withTimeout(n.nip44.encrypt(me, JSON.stringify(tags)), SIGNER_WAIT_MS, '暗号化がタイムアウトしました');
}
