// タブの並び（設定で並べ替えたもの）。保存した並びに無いタブ（あとからピン留めしたチャンネルなど）は、
// もとの並びで直前にあるタブのすぐ後ろに入れる（直前のタブが無ければ先頭）

/** all（もとの並び）を order（保存した key の並び）に従って並べ直す */
export function orderTabs<T extends { key: string }>(all: T[], order: readonly string[] | undefined): T[] {
	if (!order || order.length === 0) return all;
	const byKey = new Map(all.map((t) => [t.key, t]));
	const out: T[] = [];
	const placed = new Set<string>();
	for (const key of order) {
		const tab = byKey.get(key);
		if (!tab || placed.has(key)) continue;
		out.push(tab);
		placed.add(key);
	}
	all.forEach((tab, i) => {
		if (placed.has(tab.key)) return;
		let at = 0;
		for (let j = i - 1; j >= 0; j--) {
			const k = out.findIndex((t) => t.key === all[j].key);
			if (k >= 0) {
				at = k + 1;
				break;
			}
		}
		out.splice(at, 0, tab);
		placed.add(tab.key);
	});
	return out;
}

/** keys の from 番目を to 番目へ動かした並び */
export function moveKey(keys: readonly string[], from: number, to: number): string[] {
	const out = [...keys];
	if (from < 0 || from >= out.length || to < 0 || to >= out.length) return out;
	const [k] = out.splice(from, 1);
	out.splice(to, 0, k);
	return out;
}
