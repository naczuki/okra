// テスト用：NIP-44（v2）の暗号文の形だけまねる（中身は暗号化しない）。
// 版（2）と nonce（32バイト）の後ろに平文を置き、MAC（32バイト）の代わりに 0 を付ける。
// 99バイト（NIP-44 の暗号文の下限）に満たないときは、平文の後ろを空白で埋める（JSON はそのまま読める）

export function fakeNip44Encrypt(text: string): string {
	const body = new TextEncoder().encode(text.padEnd(34, ' '));
	const data = new Uint8Array(1 + 32 + body.length + 32);
	data[0] = 2;
	data.set(body, 33);
	return btoa(String.fromCharCode(...data));
}

export function fakeNip44Decrypt(payload: string): string {
	const data = atob(payload);
	if (data.length < 99 || data.charCodeAt(0) !== 2) throw new Error('復号できません');
	const body = Uint8Array.from(data.slice(33, -32), (c) => c.charCodeAt(0));
	return new TextDecoder().decode(body).trimEnd();
}
