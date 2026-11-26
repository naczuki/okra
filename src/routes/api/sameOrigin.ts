/** 同じオリジンのページから呼ばれたか。sec-fetch-site を送らない古いブラウザは Origin / Referer で見る */
export function isSameOrigin(request: Request, origin: string): boolean {
	const site = request.headers.get('sec-fetch-site');
	if (site) return site === 'same-origin';
	for (const name of ['origin', 'referer']) {
		const v = request.headers.get(name);
		if (!v) continue;
		try {
			return new URL(v).origin === origin;
		} catch {
			return false;
		}
	}
	return false;
}
