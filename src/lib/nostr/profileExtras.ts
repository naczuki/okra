// プロフィール画面の「もっと見る」に出すものの、状態を持たない関数：
// 誕生日（NIP-24）の書き方と、ほかのサービスのアカウント（NIP-39 kind:10011）
import type { Birthday, NostrEvent } from './types';

/** 誕生日を「2000年3月14日」「3月14日」の形にする（無い部分は書かない） */
export function birthdayText(b: Birthday): string {
	return `${b.year !== undefined ? `${b.year}年` : ''}${b.month !== undefined ? `${b.month}月` : ''}${
		b.day !== undefined ? `${b.day}日` : ''
	}`;
}

/**
 * 今日が誕生日か（見ている端末の日付の月・日で比べる。年は見ない）。
 * 月か日が無いときは分からないので false
 */
export function isBirthdayOn(b: Birthday | undefined, date: Date): boolean {
	return !!b && b.month === date.getMonth() + 1 && b.day === date.getDate();
}

/** ほかのサービスのアカウント（NIP-39 kind:10011） */
export const IDENTITY_LIST_KIND = 10011;

export interface ExternalIdentity {
	/** サービスの名前（github など） */
	platform: string;
	/** そのサービスでのアカウント */
	identity: string;
	/** 画面に出す形（NIP-39 の `platform:identity` のまま） */
	label: string;
	/** アカウントのページ（分かるサービスだけ） */
	url?: string;
}

// NIP-39：サービスの名前は a-z0-9._-/ だけ（「:」は使わない）
const PLATFORM_RE = /^[a-z0-9._/-]+$/;

/** アカウントのページ。NIP-39 に書かれているサービスのうち、アカウントから URL が決まるものだけ */
function profileUrl(platform: string, identity: string): string | undefined {
	const safe = (s: string) => /^[A-Za-z0-9._@/-]+$/.test(s) && !s.includes('..');
	if (!safe(identity)) return undefined;
	switch (platform) {
		case 'github':
			return /^[A-Za-z0-9-]+$/.test(identity) ? `https://github.com/${identity}` : undefined;
		case 'twitter':
			return /^[A-Za-z0-9_]+$/.test(identity) ? `https://twitter.com/${identity}` : undefined;
		case 'mastodon': {
			// <インスタンス>/@<ユーザー名>
			const m = /^([a-z0-9.-]+\.[a-z]{2,})\/@([A-Za-z0-9_]+)$/i.exec(identity);
			return m ? `https://${m[1]}/@${m[2]}` : undefined;
		}
		case 'bluesky':
			return /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(identity) ? `https://bsky.app/profile/${identity}` : undefined;
		default:
			return undefined;
	}
}

/** kind:10011 の i タグを読む（同じものは1つ。形の違うものは外す） */
export function identitiesOf(event: NostrEvent | undefined): ExternalIdentity[] {
	if (!event) return [];
	const out: ExternalIdentity[] = [];
	const seen = new Set<string>();
	for (const t of event.tags) {
		if (!Array.isArray(t) || t[0] !== 'i' || typeof t[1] !== 'string') continue;
		const i = t[1].indexOf(':');
		if (i <= 0) continue;
		const platform = t[1].slice(0, i).toLowerCase();
		const identity = t[1].slice(i + 1).trim();
		if (!PLATFORM_RE.test(platform) || !identity || identity.length > 200) continue;
		const label = `${platform}:${identity}`;
		if (seen.has(label.toLowerCase())) continue;
		seen.add(label.toLowerCase());
		out.push({ platform, identity, label, url: profileUrl(platform, identity) });
	}
	return out;
}
