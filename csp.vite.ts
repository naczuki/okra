// 画面の Content Security Policy（CSP）。vite.config.ts で SvelteKit の csp に渡す。
// 秘密鍵（nsec）は nostr-login が localStorage に平文で置いているので、ページに他所のスクリプトを差し込まれると
// 鍵を盗まれる。その二重目の守りとして、スクリプトは okra のファイルと app.html に書いたものだけを動かせるようにする
// （javascript: の URL も動かない）。画像・動画・リレー・埋め込みなどは誰が書いたどこのものでも出すので、
// そちらは https 全体を許す。
// 書き出した画面（/ や /nozoku）では SvelteKit が <meta> で入れる。<meta> では効かない frame-ancestors は
// プロジェクト直下の _headers と src/hooks.server.ts でヘッダーとして付ける。
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Config } from '@sveltejs/kit/vite';

type Directives = NonNullable<NonNullable<Config['csp']>['directives']>;
type HashSource = `sha256-${string}`;

/** HTML に直に書いた <script>（属性なし）の中身のハッシュ。app.html の文字の大きさ・テーマを先に効かせるスクリプト用 */
export function inlineScriptHashes(html: string): HashSource[] {
	return [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
		(m) => `sha256-${createHash('sha256').update(m[1], 'utf8').digest('base64')}` as const
	);
}

export function cspDirectives(appHtml = readFileSync(new URL('./src/app.html', import.meta.url), 'utf8')): Directives {
	return {
		'default-src': ['self'],
		// wasm は画像の WebP 書き出し・動画や音声の圧縮で使う
		'script-src': ['self', 'wasm-unsafe-eval', ...inlineScriptHashes(appHtml)],
		// Svelte のトランジション・nostr-login の画面・書体の見本が <style> を足すので unsafe-inline が要る
		'style-src': ['self', 'unsafe-inline', 'https://fonts.googleapis.com'],
		'font-src': ['self', 'data:', 'https://fonts.gstatic.com'],
		// 投稿・プロフィールの画像や動画は、どこのものでも出す（http はブラウザが https に直して読む）
		'img-src': ['self', 'data:', 'blob:', 'https:', 'http:'],
		'media-src': ['self', 'data:', 'blob:', 'https:', 'http:'],
		// リレー（ws: は手元のリレー用）・LNURL・NIP-05・アップロード先など
		'connect-src': ['self', 'data:', 'blob:', 'https:', 'wss:', 'ws:'],
		// YouTube・X・Spotify・SoundCloud・Apple Music の埋め込み、nostr-login の署名サービスの画面
		'frame-src': ['https:'],
		'worker-src': ['self', 'blob:'],
		'manifest-src': ['self'],
		'object-src': ['none'],
		'base-uri': ['none'],
		'form-action': ['self'],
		// <meta> では効かない（SvelteKit が外す）。Worker が描く画面（/npub1… など）のヘッダーでは効く
		'frame-ancestors': ['none']
	};
}
