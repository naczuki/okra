// npub で見るだけログイン（nostr-login の readOnly）。秘密鍵が無いので、署名・暗号化はできない。
// 署名が要る操作（投稿・リアクション・フォローなど）は、押した時点で「ログインし直す」の案内を出して止める
import { auth, login, logout } from './auth.svelte';
import { confirmAction } from './confirm.svelte';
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

/** 見るだけなら案内を出して true（呼んだ側は何もしない）。それ以外は false */
export function blockIfReadOnly(): boolean {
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
export function assertCanSign(): void {
	if (blockIfReadOnly()) throw new ReadOnlyError();
}

/** 見るだけをやめて、ログイン画面を開く */
export function relogin() {
	logout();
	setTimeout(login, 0);
}
