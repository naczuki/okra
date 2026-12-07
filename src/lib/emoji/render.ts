// 絵文字の画像をブラウザの canvas で作る（文字から描く・画像ファイルを縮める）。
// 表示は小さいので、高さは EMOJI_HEIGHT（128px）までにし、PNG と WebP のうち小さい方で書き出す。

import { isAnimatedImage } from './imageFormat';
import { t } from '../i18n';
import {
	EMOJI_HEIGHT,
	FONTS,
	MAX_WIDE,
	fontCssUrl,
	fontString,
	sampleAlias,
	sampleCssUrl,
	placeRows,
	renameFontFamilies,
	resolveOutline,
	widthOf,
	type EmojiSpec,
	type FontId
} from './textEmoji';

/** 字の大きさを測るときの文字サイズ（描くときは枠に合わせて拡大・縮小する） */
const MEASURE_PX = 100;

/** 書体ごとに、CSS を読み込んだかどうか（読み込み中も含む） */
const stylesheets = new Map<FontId, Promise<void>>();

/**
 * 書体の CSS を取ってきて、書体名を絵文字用の名前に変えてからページに入れる。
 * <link> でそのまま入れると、アプリ本体の 'Noto Sans JP' まで極太になってしまうため。
 */
function loadStylesheet(font: FontId): Promise<void> {
	const had = stylesheets.get(font);
	if (had) return had;
	const p = fetchStylesheet(font);
	stylesheets.set(font, p);
	// 失敗したら、次に開いたときにもう一度試す
	p.catch(() => {
		if (stylesheets.get(font) === p) stylesheets.delete(font);
	});
	return p;
}

async function fetchStylesheet(font: FontId): Promise<void> {
	const ctrl = new AbortController();
	const timer = setTimeout(() => ctrl.abort(), 10_000);
	try {
		const res = await fetch(fontCssUrl(font), { signal: ctrl.signal });
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		const style = document.createElement('style');
		style.textContent = renameFontFamilies(await res.text());
		document.head.append(style);
	} catch {
		throw new Error(t.emoji.errorFont);
	} finally {
		clearTimeout(timer);
	}
}

async function loadOne(font: FontId, chars: string): Promise<boolean> {
	try {
		await loadStylesheet(font);
		const faces = await document.fonts.load(fontString(font, MEASURE_PX), chars);
		return faces.length > 0;
	} catch {
		return false;
	}
}

/**
 * 書体のうち、この文字に要る部分を読み込む。読めなければ false（そのときは端末の書体で描く）。
 * 「他」の書体は、書体に無い字をゴシックで描くので、ゴシックも読み込む
 */
export async function loadEmojiFont(font: FontId, text: string): Promise<boolean> {
	const chars = text.replace(/\s/g, '') || 'あ';
	if (!FONTS[font]) return false;
	const [ok] = await Promise.all([
		loadOne(font, chars),
		font !== 'gothic' && FONTS[font].group ? loadOne('gothic', chars) : true
	]);
	return ok;
}

/** 書体ごとの、見本用に読み込んだ字と、その読み込み */
const samples = new Map<FontId, { chars: string; done: Promise<boolean> }>();

/**
 * 「他」の一覧の見本用に、この字の分だけの書体を読み込む（drawTextEmoji の sample で使う）。
 * 字が変わったら読み直す。読めなければ false（そのときはゴシックなどで描く）
 */
export function loadEmojiFontSample(font: FontId, text: string): Promise<boolean> {
	const chars = [...new Set(text.replace(/\s/g, '') || 'あ')].sort().join('');
	const had = samples.get(font);
	if (had && had.chars === chars) return had.done;
	const done = (async () => {
		try {
			const res = await fetch(sampleCssUrl(font, chars), { signal: AbortSignal.timeout(10_000) });
			if (!res.ok) return false;
			const css = (await res.text()).replace(/font-family:\s*[^;]+;/g, `font-family: '${sampleAlias(font)}';`);
			let style = document.head.querySelector<HTMLStyleElement>(`style[data-okra-emoji-sample="${font}"]`);
			if (!style) {
				style = document.createElement('style');
				style.dataset.okraEmojiSample = font;
				document.head.append(style);
			}
			style.textContent = css;
			const faces = await document.fonts.load(fontString(font, MEASURE_PX, true), chars);
			return faces.length > 0;
		} catch {
			return false;
		}
	})();
	samples.set(font, { chars, done });
	done.then((ok) => {
		if (!ok && samples.get(font)?.done === done) samples.delete(font);
	});
	return done;
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
	const c = document.createElement('canvas');
	c.width = w;
	c.height = h;
	return c;
}

function context(c: HTMLCanvasElement): CanvasRenderingContext2D {
	const ctx = c.getContext('2d');
	if (!ctx) throw new Error(t.emoji.errorCanvas);
	return ctx;
}

/**
 * 塗った部分を半径 r だけ太らせて、縁取りの色で塗った画像を作る。
 * 字を縦横別々に伸ばしても縁の太さがそろうように、伸ばしたあとの画像から作る。
 */
function outlineOf(src: HTMLCanvasElement, r: number, color: string): HTMLCanvasElement {
	const out = makeCanvas(src.width, src.height);
	const ctx = context(out);
	if (r > 0) {
		const ir = Math.floor(r);
		for (let dy = -ir; dy <= ir; dy++) {
			for (let dx = -ir; dx <= ir; dx++) {
				if (dx * dx + dy * dy <= r * r) ctx.drawImage(src, dx, dy);
			}
		}
		// 円周上もずらして重ね、縁の外側をなめらかにする
		const steps = Math.max(8, Math.ceil(Math.PI * r * 2));
		for (let i = 0; i < steps; i++) {
			const a = (Math.PI * 2 * i) / steps;
			ctx.drawImage(src, r * Math.cos(a), r * Math.sin(a));
		}
	}
	ctx.globalCompositeOperation = 'source-in';
	ctx.fillStyle = color;
	ctx.fillRect(0, 0, out.width, out.height);
	return out;
}

/**
 * 文字から絵文字の画像を描く。背景は透明。
 * scale は小さいプレビュー用（1 で高さ 128px）。sample は「他」の一覧の見本（loadEmojiFontSample で読んだ書体）で描く
 */
export function drawTextEmoji(spec: EmojiSpec, scale = 1, sample = false): HTMLCanvasElement {
	const height = Math.round(EMOJI_HEIGHT * scale);
	// 字の大きさを測る（幅は字で決まることがあるので、先に測る）
	const measure = context(makeCanvas(1, 1));
	measure.font = fontString(spec.font, MEASURE_PX, sample);
		const metrics = spec.lines.map((l) => measure.measureText(l));
	// 行の頭や終わりの空白も1字分の幅として数える（空白は塗られないので、インクの外まで広げる）
	const lefts = spec.lines.map((l, i) =>
		/^\s/.test(l) ? Math.max(0, metrics[i].actualBoundingBoxLeft) : metrics[i].actualBoundingBoxLeft
	);
	const rights = spec.lines.map((l, i) =>
		/\s$/.test(l) ? Math.max(metrics[i].width, metrics[i].actualBoundingBoxRight) : metrics[i].actualBoundingBoxRight
	);
	const inks = metrics.map((m, i) => ({
		w: lefts[i] + rights[i],
		h: m.actualBoundingBoxAscent + m.actualBoundingBoxDescent
	}));
	const fullWidth = widthOf(spec.lines, spec.shape, inks, spec);
	const width = Math.round(fullWidth * scale);
	const text = makeCanvas(width, height);
	const ctx = context(text);
	const places = placeRows(inks, spec, fullWidth, EMOJI_HEIGHT);
	ctx.font = measure.font;
	ctx.textAlign = 'left';
	ctx.textBaseline = 'alphabetic';
	ctx.fillStyle = spec.color;
	places.forEach((p, i) => {
		if (!p) return;
		const m = metrics[i];
		ctx.save();
		ctx.scale(scale, scale);
		ctx.translate(p.x, p.y);
		ctx.scale(p.sx, p.sy);
		// インク（空白を含めた幅）の左上が (0, 0) に来るように置く
		ctx.fillText(spec.lines[i], lefts[i], m.actualBoundingBoxAscent);
		ctx.restore();
	});

	const outline = resolveOutline(spec);
	if (!outline) return text;
	const out = makeCanvas(width, height);
	const octx = context(out);
	octx.drawImage(outlineOf(text, spec.outlineWidth * scale, outline), 0, 0);
	octx.drawImage(text, 0, 0);
	return out;
}

function toBlob(c: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
	return new Promise((resolve) => {
		try {
			// 書き出せない形式だと PNG が返ってくるブラウザがあるので、形式も確かめる
			c.toBlob((b) => resolve(b && b.size > 0 && b.type === type ? b : null), type, quality);
		} catch {
			resolve(null);
		}
	});
}

function isOpaque(c: HTMLCanvasElement): boolean {
	const data = context(c).getImageData(0, 0, c.width, c.height).data;
	for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) return false;
	return true;
}

/**
 * いくつかの形式で書き出して、いちばん小さいものを返す。
 * lossy が false なら劣化しない形式だけ（PNG と、品質 1 の WebP。Chromium では品質 1 の WebP は無劣化）。
 * lossy が true なら品質 0.9 の WebP と、透明な部分が無ければ JPEG も試す。
 */
export async function encodeSmallest(c: HTMLCanvasElement, lossy: boolean): Promise<Blob> {
	const tries = [toBlob(c, 'image/png'), toBlob(c, 'image/webp', 1)];
	if (lossy) {
		tries.push(toBlob(c, 'image/webp', 0.9));
		if (isOpaque(c)) tries.push(toBlob(c, 'image/jpeg', 0.9));
	}
	const blobs = (await Promise.all(tries)).filter((b): b is Blob => !!b);
	if (blobs.length === 0) throw new Error(t.emoji.errorExport);
	return blobs.reduce((a, b) => (b.size < a.size ? b : a));
}

const EXT: Record<string, string> = {
	'image/png': 'png',
	'image/webp': 'webp',
	'image/jpeg': 'jpg'
};

function fileName(base: string, type: string): string {
	return `${base.replace(/\.[^.]*$/, '') || 'emoji'}.${EXT[type] ?? 'png'}`;
}

/** 文字から作った絵文字の画像ファイル（書体を読み込んでから描く） */
export async function textEmojiFile(spec: EmojiSpec, name: string): Promise<File> {
	await loadEmojiFont(spec.font, spec.lines.join(''));
	const blob = await encodeSmallest(drawTextEmoji(spec), false);
	return new File([blob], fileName(name, blob.type), { type: blob.type });
}

function decodeImage(url: string): Promise<HTMLImageElement> {
	return new Promise((resolve, reject) => {
		const img = new Image();
		img.decoding = 'async';
		img.onload = () => resolve(img);
		img.onerror = () => reject(new Error(t.emoji.errorLoadImage));
		img.src = url;
	});
}

/** 大きく縮めるときは半分ずつ縮めて、ぎざぎざを抑える */
function downscale(img: HTMLImageElement, tw: number, th: number): HTMLCanvasElement {
	let src: CanvasImageSource = img;
	let sw = img.naturalWidth;
	let sh = img.naturalHeight;
	while (sw / 2 >= tw && sh / 2 >= th) {
		const nw = Math.round(sw / 2);
		const nh = Math.round(sh / 2);
		const step = makeCanvas(nw, nh);
		const sctx = context(step);
		sctx.imageSmoothingQuality = 'high';
		sctx.drawImage(src, 0, 0, nw, nh);
		src = step;
		sw = nw;
		sh = nh;
	}
	const out = makeCanvas(tw, th);
	const octx = context(out);
	octx.imageSmoothingQuality = 'high';
	octx.drawImage(src, 0, 0, tw, th);
	return out;
}

/** 縮めて書き出す形式（GIF・SVG などはそのまま送る） */
const SHRINKABLE = new Set(['image/png', 'image/apng', 'image/jpeg', 'image/webp', 'image/avif', 'image/bmp']);

/**
 * 絵文字にする画像ファイルを、高さ 128px・幅 384px までに縮めて小さい形式で書き出す。
 * 動く画像（GIF・APNG・動く WebP / AVIF）は1枚目だけになってしまうのでそのまま返す。
 * 縮めても元より大きくなるときも、元のファイルを返す。
 */
export async function shrinkEmojiImage(file: File): Promise<File> {
	if (!SHRINKABLE.has(file.type)) return file;
	const bytes = new Uint8Array(await file.arrayBuffer());
	if (isAnimatedImage(file.type, bytes)) return file;
	const url = URL.createObjectURL(file);
	try {
		const img = await decodeImage(url);
		const w = img.naturalWidth;
		const h = img.naturalHeight;
		if (!w || !h) return file;
		const scale = Math.min(1, EMOJI_HEIGHT / h, MAX_WIDE / w);
		const tw = Math.max(1, Math.round(w * scale));
		const th = Math.max(1, Math.round(h * scale));
		const blob = await encodeSmallest(downscale(img, tw, th), true);
		if (blob.size >= file.size) return file;
		return new File([blob], fileName(file.name, blob.type), { type: blob.type });
	} finally {
		URL.revokeObjectURL(url);
	}
}
