// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
import type { View } from '#lib/stores/nav.svelte.js';

declare global {
	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		interface PageState {
			/** 重ねて開いている画面（プロフィール・スレッドなど） */
			stack?: View[];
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
	}
}

export {};
