// NIP-51 のリストの非公開の項目（content の暗号文）。window.nostr（nostr-login が用意する）で暗号化・復号する。
// 書くときは NIP-44、読むときは NIP-04 の暗号文（"?iv=" を含む）も読む（NIP-51）
import { isNip04Ciphertext, isNip44Payload, parsePrivateTags } from './mutelist';
import { askSigner } from './signerQueue';
import { assertCanSign, isReadOnly, ReadOnlyError } from '../stores/readOnly';
import { t } from '../i18n';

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
	// 見るだけでログインしているときは秘密鍵が無く読めない。公開の項目だけ使う（書き込みは暗号化・署名の前に止まる）
	if (isReadOnly()) return [];
	const n = window.nostr;
	const timeout = t.errors.decryptTimeout;
	let plain: string;
	if (isNip04Ciphertext(content)) {
		const nip04 = n?.nip04;
		if (!nip04) throw new Error(t.errors.noNip04Decrypt);
		plain = await oneAtATime(() => nip04.decrypt(me, content), timeout);
	} else {
		// 暗号文の形でないものは署名アプリに依頼せずに「読めない」とする（無いものとはしない。保存すると消えてしまうので）
		if (!isNip44Payload(content)) throw new Error(t.errors.notCiphertext);
		const nip44 = n?.nip44;
		if (!nip44) throw new Error(t.errors.noNip44Decrypt);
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
	assertCanSign();
	const nip44 = window.nostr?.nip44;
	if (!nip44) throw new Error(t.errors.noNip44Encrypt(what));
	return oneAtATime(() => nip44.encrypt(me, JSON.stringify(tags)), t.errors.encryptTimeout);
}

/** 自分宛てに NIP-44 で暗号化した文字列を読む（アプリ専用データ kind:30078 の中身など） */
export async function decryptSelfText(content: string, me: string): Promise<string> {
	if (!isNip44Payload(content)) throw new Error(t.errors.notCiphertext);
	// 見るだけのときは読めない（呼んだ側は読めなかったものとして扱う）
	if (isReadOnly()) throw new ReadOnlyError();
	const nip44 = window.nostr?.nip44;
	if (!nip44) throw new Error(t.errors.noNip44Decrypt);
	return oneAtATime(() => nip44.decrypt(me, content), t.errors.decryptTimeout);
}

/** 文字列を自分宛てに NIP-44 で暗号化する。what はできないときの文言 */
export async function encryptSelfText(plain: string, me: string, what: string): Promise<string> {
	assertCanSign();
	const nip44 = window.nostr?.nip44;
	if (!nip44) throw new Error(t.errors.noNip44Encrypt(what));
	return oneAtATime(() => nip44.encrypt(me, plain), t.errors.encryptTimeout);
}
