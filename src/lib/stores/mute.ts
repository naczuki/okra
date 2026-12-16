// ミュート・ミュート解除のボタンから呼ぶ（確認してから保存し、結果をトーストで出す）
import { displayName } from '../nostr/cache.svelte';
import { setMuted } from '../nostr/mutes.svelte';
import type { MuteType } from '../nostr/mutelist';
import { confirmAction } from './confirm.svelte';
import { errorText, toast } from './ui.svelte';
import { t } from '../i18n';

const NOTE = t.actions.muteNote;

async function save(type: MuteType, value: string, mute: boolean, done: string) {
	try {
		await setMuted(type, value, mute);
		toast(done);
	} catch (e) {
		toast(errorText(e), true);
	}
}

export async function muteUser(pubkey: string) {
	const name = displayName(pubkey);
	const ok = await confirmAction({
		title: t.actions.confirmMuteUserTitle(name),
		message: t.actions.confirmMuteUserMessage(NOTE),
		okLabel: t.actions.confirmMuteOk
	});
	if (ok) await save('p', pubkey, true, t.actions.toastUserMuted(name));
}

export async function unmuteUser(pubkey: string) {
	await save('p', pubkey, false, t.actions.toastUserUnmuted(displayName(pubkey)));
}

export async function muteThread(rootId: string) {
	const ok = await confirmAction({
		title: t.actions.confirmMuteThreadTitle,
		message: t.actions.confirmMuteThreadMessage(NOTE),
		okLabel: t.actions.confirmMuteOk
	});
	if (ok) await save('e', rootId, true, t.actions.toastThreadMuted);
}

export async function unmuteThread(rootId: string) {
	await save('e', rootId, false, t.actions.toastThreadUnmuted);
}

export async function unmuteHashtag(tag: string) {
	await save('t', tag, false, t.actions.toastTagUnmuted(tag));
}

export async function unmuteWord(word: string) {
	await save('word', word, false, t.actions.toastWordUnmuted(word));
}

/** 投稿の「⋯」から。確認してから足す */
export async function confirmMuteHashtag(tag: string) {
	const ok = await confirmAction({
		title: t.actions.confirmMuteHashtagTitle(tag),
		message: t.actions.confirmMuteHashtagMessage(NOTE),
		okLabel: t.actions.confirmMuteOk
	});
	if (ok) await save('t', tag, true, t.actions.toastTagMuted(tag));
}

/** 設定画面から足す。保存できたら true（入力欄を空にするため） */
export async function muteHashtag(tag: string): Promise<boolean> {
	return saveOk('t', tag, t.actions.toastTagMuted(tag));
}

export async function muteWord(word: string): Promise<boolean> {
	return saveOk('word', word, t.actions.toastWordMuted(word));
}

async function saveOk(type: MuteType, value: string, done: string): Promise<boolean> {
	try {
		await setMuted(type, value, true);
		toast(done);
		return true;
	} catch (e) {
		toast(errorText(e), true);
		return false;
	}
}
