// ログインは nostr-login（拡張機能 NIP-07 と NIP-46）。window.nostr を用意する。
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

	const { init } = await import('@konemono/nostr-login');
	await init({
		noBanner: true,
		methods: ['connect', 'extension'],
		title: 'のすまど。',
		description: '拡張機能かNostr Connect（NIP-46）でログインします',
		perms: 'sign_event:1,sign_event:6,sign_event:7,sign_event:10030,sign_event:30030,sign_event:30078'
	});
	auth.initialized = true;
}

export function login() {
	document.dispatchEvent(new CustomEvent('nlLaunch', { detail: 'welcome' }));
}

export function logout() {
	document.dispatchEvent(new Event('nlLogout'));
}
