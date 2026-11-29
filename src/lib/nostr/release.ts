// アプリのリリース（NIP-51 の Release artifact sets、kind:30063）。Zapstore が出している。
// 本文（content）はリリースノートの Markdown。アプリの名前・アイコンは、別のイベント（kind:32267 Software Application）にある
import { parseAddress } from './article';
import { dTag, firstTag, isSafeUrl } from './tags';
import type { NostrEvent } from './types';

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

/** 見出し（「Pinosu 1.0.0」）。アプリの名前がまだ分からなければアプリの ID、それも無ければ d */
export function releaseTitle(event: NostrEvent, app?: NostrEvent): string {
	const info = releaseInfo(event);
	const name = appMeta(app).name || info.appId;
	return [name, info.version].filter(Boolean).join(' ') || dTag(event) || '(無題のリリース)';
}
