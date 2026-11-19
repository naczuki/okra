// localStorage は使えない環境（プライベートモード等）があるので必ず try/catch で包む
export function loadJson<T>(key: string, fallback: T): T {
	try {
		const raw = localStorage.getItem(key);
		if (!raw) return fallback;
		return { ...fallback, ...JSON.parse(raw) } as T;
	} catch {
		return fallback;
	}
}

export function saveJson(key: string, value: unknown) {
	try {
		localStorage.setItem(key, JSON.stringify(value));
	} catch {
		// 保存できなくても動作は続ける
	}
}
