// テーマ（ライト・ダーク・端末に合わせる）。色そのものは app.css の :root[data-theme] にある。
// 開いた瞬間のちらつきを防ぐため、app.html の先頭のスクリプトでも同じことをしている（そちらも合わせて直す）

export type Theme = 'system' | 'light' | 'dark';
export const THEMES: Theme[] = ['system', 'light', 'dark'];

/** スマホのステータスバーなどの色（app.css の --surface） */
const THEME_COLOR = { light: '#fafcf6', dark: '#151c18' } as const;

export function validTheme(t: unknown): Theme {
	return THEMES.includes(t as Theme) ? (t as Theme) : 'system';
}

/** いま画面がダークで出ているか（「端末に合わせる」なら端末の設定で決まる） */
export function isDarkTheme(): boolean {
	const t = document.documentElement.dataset.theme;
	if (t === 'dark') return true;
	if (t === 'light') return false;
	return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/** テーマを画面に効かせる。「端末に合わせる」は data-theme を外して prefers-color-scheme に任せる */
export function applyTheme(theme: Theme) {
	const root = document.documentElement;
	if (theme === 'system') delete root.dataset.theme;
	else root.dataset.theme = theme;
	document
		.querySelector('meta[name="color-scheme"]')
		?.setAttribute('content', theme === 'system' ? 'light dark' : theme);
	// theme-color は media（端末の明暗）ごとに2つある。テーマを決めているときは両方を同じ色にする
	for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
		const own = meta.media.includes('dark') ? 'dark' : 'light';
		meta.content = THEME_COLOR[theme === 'system' ? own : theme];
	}
	themeListeners.forEach((f) => f());
}

const themeListeners = new Set<() => void>();
/** テーマか端末の明暗が変わったら呼ぶ（ログイン画面など、CSS の変数で色を変えられないもの用） */
export function onThemeChange(f: () => void): () => void {
	themeListeners.add(f);
	const media = window.matchMedia('(prefers-color-scheme: dark)');
	media.addEventListener('change', f);
	return () => {
		themeListeners.delete(f);
		media.removeEventListener('change', f);
	};
}
