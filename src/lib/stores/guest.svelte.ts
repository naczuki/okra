// ログインしていない人（のぞいている人）。ログイン前の画面の「ログインせずにのぞく」で TL を出し、
// リアクションなど署名が要る操作を押したら、新規作成を主役にした案内（GuestDialog）を出す
export type GuestAction = 'reaction' | 'repost' | 'post' | 'zap' | 'other';

/** ログインせずにのぞく TL を直接開く URL のパス（routes/nozoku） */
export const PEEK_PATH = '/nozoku';

export const guest = $state({
	/** ログインせずに、のぞく TL（/nozoku）を出している。Main.svelte が URL から決める */
	peeking: false,
	/** 出している案内（null は出していない） */
	prompt: null as GuestAction | null
});

/** 新規登録の画面（nostr-login の「新規登録」と「秘密鍵を作る」）を開く */
export function signup() {
	guest.prompt = null;
	document.dispatchEvent(new CustomEvent('nlLaunch', { detail: 'welcome-signup' }));
}

/** ログインの画面を開く（新規登録は出さない） */
export function loginExisting() {
	guest.prompt = null;
	document.dispatchEvent(new CustomEvent('nlLaunch', { detail: 'welcome-login' }));
}

export function promptGuest(action: GuestAction = 'other') {
	guest.prompt = action;
}
