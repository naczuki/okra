import { describe, expect, it, vi } from 'vitest';
import { limiterOf, overLimit, tooManyRequests, type RateLimiter } from './rateLimit';

const req = (ip?: string) => new Request('https://okra.example/api/ogp', { headers: ip ? { 'cf-connecting-ip': ip } : {} });
const limiter = (success: boolean): RateLimiter & { limit: ReturnType<typeof vi.fn> } => ({
	limit: vi.fn(async () => ({ success }))
});

describe('overLimit', () => {
	it('IP ごとに数え、超えたら true', async () => {
		const ok = limiter(true);
		expect(await overLimit(ok, req('203.0.113.5'))).toBe(false);
		expect(ok.limit).toHaveBeenCalledWith({ key: '203.0.113.5' });
		expect(await overLimit(limiter(false), req('203.0.113.5'))).toBe(true);
	});
	it('回数制限が無い・IP が分からない・数えられないときは通す', async () => {
		expect(await overLimit(undefined, req('203.0.113.5'))).toBe(false);
		const l = limiter(false);
		expect(await overLimit(l, req())).toBe(false);
		expect(l.limit).not.toHaveBeenCalled();
		expect(await overLimit({ limit: async () => Promise.reject(new Error('down')) }, req('203.0.113.5'))).toBe(false);
	});
});

describe('limiterOf', () => {
	it('Cloudflare の外（テスト）では無い', () => {
		expect(limiterOf('OGP_LIMITER')).toBeUndefined();
	});
});

describe('tooManyRequests', () => {
	it('429 で、覚えさせない', async () => {
		const res = tooManyRequests();
		expect(res.status).toBe(429);
		expect(res.headers.get('cache-control')).toBe('no-store');
		expect(res.headers.get('retry-after')).toBe('60');
		expect(await res.json()).toEqual({ error: 'too many requests' });
	});
});
