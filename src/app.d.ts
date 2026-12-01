// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
import type { View } from '#lib/stores/nav.svelte.js';

declare global {
	/** ビルドした日付（日本時間、例: 2026.12.01）。vite.config.ts で埋め込む */
	const __APP_VERSION__: string;
	/** ビルドしたコミットの頭7文字。取れなかったときは空 */
	const __APP_COMMIT__: string;

	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		interface PageState {
			/** 重ねて開いている画面（プロフィール・スレッドなど） */
			stack?: View[];
			/** このアプリが積んだ履歴の数（開いた画面の数。URL を直接開いた画面は含まない） */
			depth?: number;
		}
		// interface Platform {}
	}

	interface Window {
		nostr?: {
			getPublicKey(): Promise<string>;
			signEvent<T>(event: T): Promise<T & { id: string; sig: string; pubkey: string }>;
			nip04?: {
				encrypt(pubkey: string, plaintext: string): Promise<string>;
				decrypt(pubkey: string, ciphertext: string): Promise<string>;
			};
			nip44?: {
				encrypt(pubkey: string, plaintext: string): Promise<string>;
				decrypt(pubkey: string, ciphertext: string): Promise<string>;
			};
		};
		/** WebLN（Alby などのライトニングの拡張機能）。ザップの支払いに使う */
		webln?: {
			enable(): Promise<void>;
			sendPayment(paymentRequest: string): Promise<{ preimage: string }>;
		};
	}
}

export {};
