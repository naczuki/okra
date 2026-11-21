import { untrack } from 'svelte';

/** Map・Set（SvelteMap・SvelteSet も）のうち、ここで使う部分 */
interface Trimmable<K> {
	readonly size: number;
	keys(): IterableIterator<K> | MapIterator<K> | SetIterator<K>;
	delete(key: K): boolean;
}

/**
 * 件数が max を超えていたら、先に入れたものから消して max 件にする。
 * Map・Set はキーを入れた順に返すので、いちばん古く入れたものから消える（読んだだけでは順番は変わらない）。
 * 消したキーは onEvict に渡す（ほかの表の後始末用）。
 * $effect の中から呼ばれても、全部のキーを読んだことで依存が付かないように untrack で包む
 */
export function trimOldest<K>(collection: Trimmable<K>, max: number, onEvict?: (key: K) => void): void {
	if (collection.size <= max) return;
	untrack(() => {
		const excess = collection.size - max;
		const victims: K[] = [];
		for (const key of collection.keys()) {
			victims.push(key);
			if (victims.length >= excess) break;
		}
		for (const key of victims) {
			collection.delete(key);
			onEvict?.(key);
		}
	});
}
