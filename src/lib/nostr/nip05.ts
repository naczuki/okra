// NIP-05（DNS のドメインと公開鍵の対応）の、状態を持たない関数。
// kind:0 の nip05（例：bob@example.com）を local-part とドメインに分け、
// https://<ドメイン>/.well-known/nostr.json?name=<local-part> の names に公開鍵があるかで確かめる
// https://github.com/nostr-protocol/nips/blob/master/05.md

export interface Nip05Id {
	/** 問い合わせに使う local-part（小文字） */
	local: string;
	/** ドメイン（小文字。ポート番号つきもある） */
	domain: string;
	/** 画面に出す形（`_@domain` はドメインだけ） */
	display: string;
}

// NIP-05：local-part は a-z0-9-_. だけ。大文字は小文字にして読む（大文字で書いている人もいるため）
const LOCAL_RE = /^[a-z0-9._-]+$/;
// ドメイン（パスや認証情報を混ぜられないよう、ホスト名に使える文字とポートだけ）
const DOMAIN_RE = /^(?=.{1,253}(?::\d{1,5})?$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+(?::\d{1,5})?$/;

/** nip05 の値を読む。形が違うものは undefined（確かめに行かない） */
export function parseNip05(value: string | undefined): Nip05Id | undefined {
	if (!value) return undefined;
	const v = value.trim().toLowerCase();
	const at = v.lastIndexOf('@');
	// 「@」の無いものはドメインだけとして読む（`_@domain` と同じ扱い）
	const local = at < 0 ? '_' : v.slice(0, at);
	const domain = at < 0 ? v : v.slice(at + 1);
	if (!LOCAL_RE.test(local) || !DOMAIN_RE.test(domain)) return undefined;
	return { local, domain, display: local === '_' ? domain : `${local}@${domain}` };
}

/** 問い合わせる URL */
export function nip05Url(id: Nip05Id): string {
	return `https://${id.domain}/.well-known/nostr.json?name=${encodeURIComponent(id.local)}`;
}

/**
 * nostr.json の中身の names に、local-part の公開鍵として pubkey があるか。
 * 公開鍵は16進の小文字（NIP-05）。大文字で返すサーバーもあるので小文字にして比べる
 */
export function nip05Matches(json: unknown, id: Nip05Id, pubkey: string): boolean {
	const found = nip05PubkeyOf(json, id);
	return found !== undefined && found === pubkey.toLowerCase();
}

/** nostr.json の names から、local-part の公開鍵を読む（16進64桁でなければ undefined。小文字にして返す） */
export function nip05PubkeyOf(json: unknown, id: Nip05Id): string | undefined {
	if (!json || typeof json !== 'object') return undefined;
	const names = (json as { names?: unknown }).names;
	if (!names || typeof names !== 'object') return undefined;
	const record = names as Record<string, unknown>;
	// キーの大文字小文字が違うだけのものも同じ名前として読む
	const key = Object.keys(record).find((k) => k.toLowerCase() === id.local);
	const value = key === undefined ? undefined : record[key];
	if (typeof value !== 'string') return undefined;
	const v = value.toLowerCase();
	return /^[0-9a-f]{64}$/.test(v) ? v : undefined;
}
