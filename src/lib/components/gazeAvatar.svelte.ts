// アイコンの無い人の丸に出す絵。DiceBear の Gaze を公開鍵を種にして手元で作る（通信しない。同じ人はいつも同じ絵）。
// 作る部分（gazeRender.ts）は最初の表示を重くしないよう、初めて要ったときに読み込む。読み込むまでは空の丸
type Render = (seed: string) => string;

const loaded = $state<{ render?: Render }>({});
let loading = false;
const cache = new Map<string, string>();

function load() {
	if (loading) return;
	loading = true;
	import('./gazeRender')
		.then((m) => (loaded.render = m.renderGaze))
		.catch(() => {
			// 読み込めなければ次に要ったときにもう一度
			loading = false;
		});
}

/** 公開鍵（hex）から作った Gaze の絵（data:image/svg+xml の URI）。まだ読み込んでいなければ undefined */
export function gazeAvatar(pubkey: string): string | undefined {
	const render = loaded.render;
	if (!render) {
		load();
		return undefined;
	}
	let uri = cache.get(pubkey);
	if (!uri) {
		uri = render(pubkey);
		cache.set(pubkey, uri);
	}
	return uri;
}
