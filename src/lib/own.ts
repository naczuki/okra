/**
 * 名前 → 値の表（ふつうのオブジェクト）から、その名前で入れたものだけを取り出す。
 * ほかの人が決めた名前（カスタム絵文字のショートコードなど）でそのまま引くと、「constructor」「toString」のような、
 * どのオブジェクトにもある名前で関数が返ってきて、描画が例外で止まる（2026-12-22）
 */
export function own<T>(map: Readonly<Record<string, T>>, key: string): T | undefined {
	// 先に読む（$state の表でも、あとからその名前が足されたときに作り直されるように。hasOwn だけでは依存が付かない）
	const value = map[key];
	return Object.hasOwn(map, key) ? value : undefined;
}
