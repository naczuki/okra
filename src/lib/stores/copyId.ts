// 「ID をコピー」。わかる人用モード（設定 › 表示）では「ID（nevent）をコピー」のように形まで書き、
// 16進数の ID（イベント ID・公開鍵）のコピーも出す
import { settings } from './settings.svelte';
import { toast } from './ui.svelte';
import { t } from '../i18n';

/** NIP-19 の ID（nevent1…・naddr1…・npub1… など）の形の名前 */
export function idType(id: string): string {
	return id.slice(0, id.indexOf('1'));
}

/** メニューの項目名。id は NIP-19 の ID（nostr: は付けない） */
export function copyIdLabel(id: string): string {
	return settings.expertMode ? t.common.copyIdAs(idType(id)) : t.common.copyId;
}

/** コピーしたあとのお知らせ */
export function idCopiedText(id: string): string {
	return settings.expertMode ? t.common.toastIdCopiedAs(idType(id)) : t.common.toastIdCopied;
}

/** NIP-19 の ID をコピーする。text を渡すとその文字（nostr: 付きなど）をコピーする。うまくいったら true */
export async function copyId(id: string, text = id): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(text);
		toast(idCopiedText(id));
		return true;
	} catch {
		toast(t.common.toastCopyFailed, true);
		return false;
	}
}

/** 16進数の ID（イベント ID・公開鍵）をコピーする */
export async function copyHexId(hex: string) {
	try {
		await navigator.clipboard.writeText(hex);
		toast(t.common.toastHexIdCopied);
	} catch {
		toast(t.common.toastCopyFailed, true);
	}
}
