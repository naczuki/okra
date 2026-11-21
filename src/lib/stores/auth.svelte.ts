// ログインは nostr-login（拡張機能 NIP-07・NIP-46・秘密鍵 nsec）。window.nostr を用意する。
import { setupNostrLoginUi } from './nostrLoginUi';
interface AuthDetail {
	type: 'login' | 'signup' | 'logout';
	pubkey?: string;
	method?: string;
}

export const auth = $state({
	pubkey: null as string | null,
	method: '' as string,
	initialized: false
});

let started = false;

export async function initAuth() {
	if (started) return;
	started = true;

	document.addEventListener('nlAuth', (e) => {
		const detail = (e as CustomEvent<AuthDetail>).detail;
		if (detail.type === 'logout') {
			auth.pubkey = null;
			auth.method = '';
			return;
		}
		if (detail.pubkey) {
			auth.pubkey = detail.pubkey;
			auth.method = detail.method ?? '';
		} else {
			window.nostr
				?.getPublicKey()
				.then((pk) => (auth.pubkey = pk))
				.catch(() => {});
		}
	});

	setupNostrLoginUi();
	const dark = window.matchMedia('(prefers-color-scheme: dark)');
	const { init, setDarkMode } = await import('@konemono/nostr-login');
	await init({
		noBanner: true,
		darkMode: dark.matches,
		// まとめたーと同じ。1.16.1 は methods に関係なく nsec のボタンを出す
		methods: ['connect', 'extension', 'nsec'],
		title: 'okra',
		description: '拡張機能・Nostr Connect（NIP-46）・秘密鍵（nsec）でログインします',
		// 投稿・フォロー（NIP-02 kind:3）・リポスト・リアクション・チャンネル投稿・コメント（NIP-22 kind:1111）・削除・ミュート・
		// リレーリスト・チャンネル一覧・絵文字・ピン留めと、画像のアップロードの認証（Blossom kind:24242 / NIP-98 kind:27235）。
		// 投稿とアップロードも okra が署名する（eHagaki は Host-owned Composer Lite）。
		// ミュートの非公開の項目（NIP-51）の暗号化・復号（NIP-44、古い NIP-04 の復号）。
		// ザップリクエスト（NIP-57 kind:9734）とステータス（NIP-38 kind:30315）
		perms: [
			...[1, 3, 5, 6, 7, 16, 42, 1111, 9734, 10000, 10002, 10005, 10030, 24242, 27235, 30030, 30078, 30315].map(
				(k) => `sign_event:${k}`
			),
			'nip44_encrypt',
			'nip44_decrypt',
			'nip04_decrypt'
		].join(',')
	});
	dark.addEventListener('change', (e) => setDarkMode(e.matches));
	auth.initialized = true;
}

export function login() {
	document.dispatchEvent(new CustomEvent('nlLaunch', { detail: 'welcome' }));
}

export function logout() {
	document.dispatchEvent(new Event('nlLogout'));
}
