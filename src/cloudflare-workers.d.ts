// cloudflare:workers（Cloudflare のバインディングを読むモジュール）の型。
// @cloudflare/workers-types は入れていないので、okra が使う分（env）だけ書く。
// 中身は wrangler.jsonc で決まる（今は ratelimits の OGP_LIMITER・FONTS_LIMITER・IMAGE_LIMITER。src/routes/api/rateLimit.ts）
declare module 'cloudflare:workers' {
	export const env: Record<string, unknown>;
}
