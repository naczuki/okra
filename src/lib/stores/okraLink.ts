// okra でそのまま開けるリンク（https://（okra のドメイン）/nevent1… など）をコピーする。
// ⋯ メニューの「nevent をコピー」などのすぐ下に出す（2026-12-04 にユーザーと決めた）
import { toast } from './ui.svelte';
import { t } from '../i18n';

/** id は NIP-19 の nevent・naddr・npub など（nostr: は付けない） */
export function okraLinkOf(id: string, origin = location.origin): string {
	return `${origin}/${id}`;
}

export async function copyOkraLink(id: string) {
	try {
		await navigator.clipboard.writeText(okraLinkOf(id));
		toast(t.common.toastOkraLinkCopied);
	} catch {
		toast(t.common.toastCopyFailed, true);
	}
}
