// アップロード先の型と初期値（設定から読むので、client.ts などを import しない）

export type UploadProtocol = 'nip96' | 'blossom';

export interface UploadServer {
	protocol: UploadProtocol;
	/** NIP-96 はアップロードの API の URL（例：https://share.yabu.me/api/v2/media）、Blossom はサーバーの URL */
	url: string;
}

/** eHagaki の設定画面にあった NIP-96 のアップロード先（eHagaki の配布物から） */
export const NIP96_PRESETS = [
	{ label: 'share.yabu.me', url: 'https://share.yabu.me/api/v2/media' },
	{ label: 'nostpic.com', url: 'https://nostpic.com/api/v2/media' },
	{ label: 'nostrcheck.me', url: 'https://nostrcheck.me/api/v2/media' },
	{ label: 'files.sovbit.host', url: 'https://files.sovbit.host/api/v2/media' },
	{ label: 'nostr.build', url: 'https://nostr.build/api/v2/nip96/upload' }
];

/** eHagaki の日本語の既定のアップロード先 */
export const DEFAULT_UPLOAD_SERVER: UploadServer = { protocol: 'nip96', url: NIP96_PRESETS[0].url };

export function isHttpUrl(url: string): boolean {
	try {
		const { protocol } = new URL(url);
		return protocol === 'https:' || protocol === 'http:';
	} catch {
		return false;
	}
}
