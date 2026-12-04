// ログインは nostr-login（拡張機能 NIP-07・NIP-46・秘密鍵 nsec）。window.nostr を用意する。
import { setupNostrLoginUi } from './nostrLoginUi';
import { useLiveSocketForNip46 } from '../nostr/liveSocket';
import { isDarkTheme, onThemeChange } from '../theme';
import { t } from '../i18n';
import { nsecEncode } from 'nostr-tools/nip19';
interface AuthDetail {
	type: 'login' | 'signup' | 'logout';
	pubkey?: string;
	method?: string;
}

/** nostr-login が今ログインしているアカウントを覚えておく場所（@konemono/nostr-login の src/utils） */
const NOSTR_LOGIN_CURRENT = '__nostrlogin_nip46';
/** 前回のログインの復元をこれ以上待たずに、ログインの案内を出すまでの時間 */
const RESTORE_TIMEOUT_MS = 10_000;

/** 前回ログインしたままか（nostr-login が覚えているアカウントがあるか）。読めなければ false */
function hasStoredLogin(): boolean {
	try {
		const info = JSON.parse(localStorage.getItem(NOSTR_LOGIN_CURRENT) ?? 'null') as {
			pubkey?: unknown;
		} | null;
		return typeof info?.pubkey === 'string' && info.pubkey.length > 0;
	} catch {
		return false;
	}
}

export const auth = $state({
	pubkey: null as string | null,
	method: '' as string,
	initialized: false,
	/**
	 * 前回のログインを nostr-login が復元している途中か。この間はログインの案内を出さず「読み込み中」にする
	 * （再読み込みのたびに一瞬ログイン画面が出ないように）。最初の描画に間に合うよう、読み込んだ時点で決める
	 */
	restoring: hasStoredLogin()
});

let started = false;

export async function initAuth() {
	if (started) return;
	started = true;

	// 復元が終わらない（拡張機能が返事をしない・NIP-46 のリレーにつながらない）ときは、ログインできるように案内を出す
	if (auth.restoring) setTimeout(() => (auth.restoring = false), RESTORE_TIMEOUT_MS);

	document.addEventListener('nlAuth', (e) => {
		const detail = (e as CustomEvent<AuthDetail>).detail;
		// アカウントを切り替えるときは logout → login の順に届くので、logout では復元を終わりにしない
		if (detail.type === 'logout') {
			auth.pubkey = null;
			auth.method = '';
			return;
		}
		if (detail.pubkey) {
			auth.pubkey = detail.pubkey;
			auth.method = detail.method ?? '';
			auth.restoring = false;
		} else {
			window.nostr
				?.getPublicKey()
				.then((pk) => (auth.pubkey = pk))
				.catch(() => {})
				.finally(() => (auth.restoring = false));
		}
	});

	setupNostrLoginUi();
	// NIP-46 のリレーの接続が黙って死んだら気づいてつなぎ直す（liveSocket.ts）。nostr-login を読み込む前に
	useLiveSocketForNip46();
	const { init, setDarkMode } = await import('@konemono/nostr-login');
	try {
		await init({
			noBanner: true,
			darkMode: isDarkTheme(),
			// 1.16.1 は methods に関係なく nsec のボタンを出す。readOnly は npub（か NIP-05）で見るだけ（readOnly.ts）
			methods: ['connect', 'extension', 'readOnly', 'nsec'],
			title: 'okra',
			description: t.login.description,
			// 投稿・フォロー（NIP-02 kind:3）・リポスト・リアクション・チャンネルの編集（kind:41）・チャンネル投稿・コメント（NIP-22 kind:1111）・削除・ミュート・
			// リレーリスト・チャンネル一覧・絵文字・ピン留めと、画像のアップロードの認証（Blossom kind:24242 / NIP-98 kind:27235）。
			// 投稿とアップロードも okra が署名する。
			// ミュートの非公開の項目（NIP-51）の暗号化・復号（NIP-44、古い NIP-04 の復号）。
			// ザップリクエスト（NIP-57 kind:9734）とステータス（NIP-38 kind:30315）。プロフィールバッジ（NIP-58 kind:10008）。リスト（NIP-51 kind:30000）と種類ごとのミュート（kind:30007）
			perms: [
				...[1, 3, 5, 6, 7, 16, 41, 42, 1111, 9734, 10000, 10002, 10005, 10008, 10030, 24242, 27235, 30000, 30007, 30030, 30078, 30315].map(
					(k) => `sign_event:${k}`
				),
				'nip44_encrypt',
				'nip44_decrypt',
				'nip04_decrypt'
			].join(',')
		});
	} finally {
		// 覚えていたアカウントが使えなかったとき（init の中で logout され、端末の記録が消える）は、ここでログインの案内を出す。
		// NIP-46（Amber など）は init が復元の終わりを待たずに返るので、記録が残っていれば nlAuth か時間切れまで待つ
		if (auth.pubkey || !hasStoredLogin()) auth.restoring = false;
	}
	// nostr-login は明暗を端末に覚えていて（nl-dark-mode）、init の darkMode よりそちらを使う。okra の色はテーマの設定
	// （端末の設定なら端末の明暗）で決まるので、okra を閉じている間に変わると食い違う（「Nostr ログイン」の見出しが
	// 背景と同じ色になって見えなくなる）。起動するたびと、テーマか端末の明暗が変わるたびに合わせ直す
	setDarkMode(isDarkTheme());
	onThemeChange(() => setDarkMode(isDarkTheme()));
	auth.initialized = true;
}

export function login() {
	document.dispatchEvent(new CustomEvent('nlLaunch', { detail: 'welcome' }));
}

/** npub で見るだけログインの入力画面を開く */
export function loginReadOnly() {
	document.dispatchEvent(new CustomEvent('nlLaunch', { detail: 'login-read-only' }));
}

/**
 * 今のアカウントの秘密鍵が、この端末（nostr-login の保存領域）にしか無いときの nsec。それ以外は null。
 * 秘密鍵（nsec）の貼り付けと、ログイン画面の新規登録で作った鍵がこれ（authMethod: 'local'）。nostr-login はログアウトで
 * これを消し、「最近のアカウント」にも残さないので、控えていないとアカウントに戻れなくなる。拡張機能（NIP-07）や
 * Nostr Connect（NIP-46）は鍵が外にあるので null
 */
export function deviceOnlyNsec(): string | null {
	try {
		const info = JSON.parse(localStorage.getItem(NOSTR_LOGIN_CURRENT) ?? 'null') as {
			authMethod?: unknown;
			sk?: unknown;
		} | null;
		if (info?.authMethod !== 'local' || typeof info.sk !== 'string' || !/^[0-9a-f]{64}$/i.test(info.sk)) return null;
		const bytes = new Uint8Array(32);
		for (let i = 0; i < 32; i++) bytes[i] = parseInt(info.sk.slice(i * 2, i * 2 + 2), 16);
		return nsecEncode(bytes);
	} catch {
		return null;
	}
}

export function logout() {
	document.dispatchEvent(new Event('nlLogout'));
}
