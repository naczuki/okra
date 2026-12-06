// npub で見るだけログイン（nostr-login の readOnly）。秘密鍵が無いので、署名・暗号化はできない。
// 署名が要る操作（投稿・リアクション・フォローなど）は、押した時点で「ログインし直す」の案内を出して止める
import { auth, login, logout } from './auth.svelte';
import { confirmAction } from './confirm.svelte';
import { guest, promptGuest, type GuestAction } from './guest.svelte';
import { t } from '../i18n';

/** 見るだけのときに署名・暗号化を止めたエラー。案内は出してあるので、エラーのトーストは出さない */
export class ReadOnlyError extends Error {
	constructor() {
		super(t.readOnly.blockedTitle);
		this.name = 'ReadOnlyError';
	}
}

/** npub で見るだけログインしているか */
export function isReadOnly(): boolean {
	return !!auth.pubkey && auth.method === 'readOnly';
}

/** 案内を出した直後は、止めた操作のエラーのトースト（「投稿できませんでした：…」など）を出さない */
let quietUntil = 0;
export function readOnlyQuiet(): boolean {
	return Date.now() < quietUntil;
}

/**
 * 見るだけなら案内を出して true（呼んだ側は何もしない）。それ以外は false。
 * ログインしていない（「ログインせずにのぞく」で見ている）ときも、新規作成の案内を出して true。
 * action は押したもの（案内の見出しを合わせる）
 */
export function blockIfReadOnly(action?: GuestAction): boolean {
	// のぞいている・ログインの準備（initAuth）が済んでいる（画面で操作している）とき。テストなどで準備前に署名するときは止めない
	if (!auth.pubkey && (guest.peeking || auth.initialized)) {
		quietUntil = Date.now() + 2000;
		promptGuest(action);
		return true;
	}
	if (!isReadOnly()) return false;
	quietUntil = Date.now() + 2000;
	void confirmAction({
		title: t.readOnly.blockedTitle,
		message: t.readOnly.blockedMessage,
		okLabel: t.readOnly.relogin,
		cancelLabel: t.common.close
	}).then((ok) => {
		if (ok) relogin();
	});
	return true;
}

/** 署名・暗号化の前に呼ぶ。見るだけなら案内を出して ReadOnlyError を投げる */
export function assertCanSign(action?: GuestAction): void {
	if (blockIfReadOnly(action)) throw new ReadOnlyError();
}

/** 見るだけをやめて、ログイン画面を開く */
export function relogin() {
	logout();
	setTimeout(login, 0);
}
