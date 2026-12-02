// アプリのリリース（NIP-51 の Release artifact sets、kind:30063）。Zapstore が出している。
// 本文（content）はリリースノートの Markdown。アプリの名前・アイコンは、別のイベント（kind:32267 Software Application）にある
import { parseAddress } from './article';
import { isNip44Payload } from './mutelist';
import { dTag, firstTag, isSafeUrl } from './tags';
import type { NostrEvent } from './types';
import { t } from '../i18n';

export const RELEASE_KIND = 30063;
export const APP_KIND = 32267;

export interface ReleaseInfo {
	/** アプリの ID（`io.github.omochice.pinosu` など）。分からなければ空 */
	appId: string;
	version: string;
	/** アプリ（kind:32267）のアドレス（kind:pubkey:d）。アプリの ID が分からなければ undefined */
	appAddress?: string;
}

/**
 * アプリとバージョンを読む。NIP-51 の例はアプリを `a` タグ（32267:pubkey:アプリの ID）で指すが、
 * 2026-11 時点の Zapstore のものは `a` タグが無く、`i`（アプリの ID）と `version` を付けている。
 * どちらも無ければ `d`（アプリの ID@バージョン）から取る
 */
export function releaseInfo(event: NostrEvent): ReleaseInfo {
	const d = dTag(event);
	const at = d.lastIndexOf('@');
	const app = event.tags
		.filter((t) => t[0] === 'a')
		.map((t) => parseAddress(t[1] ?? ''))
		.find((a) => a?.kind === APP_KIND && a.identifier);
	const appId = app?.identifier || firstTag(event, 'i')?.[1]?.trim() || (at > 0 ? d.slice(0, at) : '');
	const version = firstTag(event, 'version')?.[1]?.trim() || (at > 0 ? d.slice(at + 1) : '');
	return {
		appId,
		version,
		appAddress: appId ? `${APP_KIND}:${app?.pubkey ?? event.pubkey}:${appId}` : undefined
	};
}

/** アプリ（kind:32267）の名前とアイコン */
export function appMeta(event: NostrEvent | undefined): { name?: string; icon?: string } {
	if (!event) return {};
	const icon = firstTag(event, 'icon')?.[1];
	return {
		name: firstTag(event, 'name')?.[1]?.trim() || undefined,
		icon: isSafeUrl(icon) ? icon : undefined
	};
}

const BASE64 = '[A-Za-z0-9+/]+={0,2}';
const NIP04_RE = new RegExp(`^${BASE64}\\?iv=${BASE64}$`);
const BASE64_RE = new RegExp(`^${BASE64}$`);

/**
 * 本文が暗号文か。NIP-51 ではセットの content は非公開の項目を暗号化して入れる場所なので、
 * リリースノートの代わりに暗号文が入っていることがある。そのときは本文を出さない（2026-11-29 にユーザーと決めた）。
 * NIP-04（base64?iv=base64）か NIP-44 の形で、全体がそれだけのもの。リリースノートの中の URL に ?iv= があっても、
 * 空白を含む文（atob は空白を読み飛ばすので、英字と空白だけの文が NIP-44 の形に見えることがある）でも暗号文とはしない
 */
export function isEncryptedContent(content: string): boolean {
	const c = content.trim();
	return NIP04_RE.test(c) || (BASE64_RE.test(c) && isNip44Payload(c));
}

/** 見出し（「Pinosu 1.0.0」）。アプリの名前がまだ分からなければアプリの ID、それも無ければ d */
export function releaseTitle(event: NostrEvent, app?: NostrEvent): string {
	const info = releaseInfo(event);
	const name = appMeta(app).name || info.appId;
	return [name, info.version].filter(Boolean).join(' ') || dTag(event) || t.common.untitledRelease;
}
