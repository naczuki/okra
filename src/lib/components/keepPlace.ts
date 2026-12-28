// タイムラインの上の方が変わっても、読んでいる投稿を画面の同じ位置に保つ。
// 下へ読み進めると、上限を超えた新しい方（画面のずっと上）を外す。画面の上に出ていった投稿の画像・引用・
// リンクのプレビューが後から読み込まれて、高さが変わることもある。ブラウザのスクロールの固定（scroll anchoring）が
// あれば位置は保たれるが、Safari には 27 まで無いので、自分で合わせる（2026-12-24）。
// Safari 27 からはあるが、続きを読み込んだときなどに逆に飛ぶことがある（iPadOS 27 で報告。ほかのサイトでも
// overflow-anchor: none で止まっている）ので、Safari（WebKit）ではいつも切って自分で合わせる（2026-12-28）。
//
// iOS・iPadOS では、指で動かしている間にスクロール位置を書き換えても次の動きで元に戻され（WebKit の bug 310358）、
// 指を離したあとの惰性の間に書き換えると惰性が止まる。前はすぐ書き換えていたので、スクロール中に読み込むと
// ずれていた（2026-12-28）。そこで、ずれた分はまず一覧の先頭の余白（マイナスもある）で打ち消し、
// スクロールが止まってから、余白を無くすのと同時にスクロール位置を動かす（どちらも見た目は動かない）。

/** 最後のスクロールからこの時間（ミリ秒）たち、指も離れていたら、止まったとみなす */
const IDLE_MS = 200;

/** ブラウザに任せてよいか。Safari と、iOS・iPadOS のほかのブラウザ（どれも WebKit）には任せない */
function browserKeepsPlace(): boolean {
	const webkit = CSS.supports('font', '-apple-system-body');
	return !webkit && CSS.supports('overflow-anchor', 'auto');
}

export interface PlaceOptions {
	/** 一覧の先頭の印（高さ 0）。ずれを打ち消す余白をここに付ける */
	top: HTMLElement;
	/** 一覧の下端の要素。top の次からこの手前までが投稿 */
	foot: () => Element | undefined;
	/** スクロールする要素。無ければページ自体 */
	scroller: Element | null;
	/** 読んでいる範囲の上端（固定した見出しの下端）の、画面での位置 */
	line: () => number;
}

export class PlaceKeeper {
	readonly #o: PlaceOptions;
	/** 目印（上に見えているものから順に。無くなったら次を使う）と、スクロールに左右されない位置 */
	#places: { el: Element; y: number }[] = [];
	/** 今付けている余白 */
	#gap = 0;
	/** 下を読んでいる（一番上を見ている間は合わせない。新着が上に入るのを見せる） */
	#on = false;
	#touching = false;
	#lastScroll = -Infinity;
	#timer: ReturnType<typeof setTimeout> | undefined;
	#ro: ResizeObserver;

	/** ブラウザが自分で位置を保つなら undefined（二重にずらさないよう、何もしない） */
	static create(options: PlaceOptions): PlaceKeeper | undefined {
		if (browserKeepsPlace()) return undefined;
		return new PlaceKeeper(options);
	}

	private constructor(options: PlaceOptions) {
		this.#o = options;
		// 自分で合わせる間は、ブラウザの固定を切る（二重にずれないように）。同じ所にほかのタイムラインもあるので戻さない
		const root = options.scroller ?? document.documentElement;
		if (root instanceof HTMLElement) root.style.overflowAnchor = 'none';
		// 投稿の高さが変わると、一覧を入れている要素の高さも変わる。画面に出る前に呼ばれる
		this.#ro = new ResizeObserver(() => this.#fix());
		if (options.top.parentElement) this.#ro.observe(options.top.parentElement);
		for (const type of ['touchstart', 'touchend', 'touchcancel'] as const) {
			window.addEventListener(type, this.#onTouch, { passive: true });
		}
	}

	destroy() {
		this.#ro.disconnect();
		clearTimeout(this.#timer);
		for (const type of ['touchstart', 'touchend', 'touchcancel'] as const) {
			window.removeEventListener(type, this.#onTouch);
		}
		this.#setGap(0);
	}

	/** 余白をマイナスにして隠している高さ。先頭の印は、本当はこの分だけ上にある */
	get hidden(): number {
		return Math.max(0, -this.#gap);
	}

	/** スクロールしたとき。on は下を読んでいるか */
	scrolled(on: boolean) {
		this.#on = on;
		this.#lastScroll = performance.now();
		// 覚え直す前に、まだ合わせていないずれ（高さが変わった直後にスクロールの知らせが先に来た分）を打ち消す
		if (!on) this.#places = [];
		else if (this.#places.length > 0) this.#correct();
		else this.#remember();
		if (this.#gap !== 0) this.#settleLater();
	}

	/**
	 * 一覧の中身を変える直前に呼び、変えたらすぐ changed を呼ぶ。上を外すとページが縮んで、余白を付ける前に
	 * スクロール位置が下の端へ詰められるので、その間だけ下端の要素を大きくして縮まないようにする
	 */
	changing() {
		const foot = this.#o.foot();
		if (this.#on && foot instanceof HTMLElement) foot.style.paddingBottom = '1000000px';
	}

	changed() {
		this.#correct();
		const foot = this.#o.foot();
		if (foot instanceof HTMLElement) foot.style.paddingBottom = '';
		this.#settleIfIdle();
	}

	/** 高さが変わったとき（画面に出る前に呼ぶ）。目印がずれていたら、ずれた分を打ち消す */
	#fix() {
		this.#correct();
		this.#settleIfIdle();
	}

	#correct() {
		if (!this.#on || !this.#shown()) return;
		const kept = this.#places.find((p) => p.el.isConnected);
		if (!kept) {
			// 読み直して全部入れ替わった
			this.#places = [];
			this.#setGap(0);
			return;
		}
		const moved = this.#offset(kept.el) - kept.y;
		if (Math.abs(moved) >= 1) this.#setGap(this.#gap - moved);
		this.#remember();
	}

	#settleIfIdle() {
		if (this.#gap === 0) return;
		if (this.#idle() && this.#shown()) this.#settle();
		else this.#settleLater();
	}

	#onTouch = (e: TouchEvent) => {
		this.#touching = e.touches.length > 0;
		if (!this.#touching && this.#gap !== 0) this.#settleLater();
	};

	#idle(): boolean {
		return !this.#touching && performance.now() - this.#lastScroll >= IDLE_MS;
	}

	#settleLater() {
		clearTimeout(this.#timer);
		this.#timer = setTimeout(() => {
			if (this.#gap === 0 || this.#touching || !this.#shown()) return; // 指を離した・また動かしたときに決め直す
			if (this.#idle()) this.#settle();
			else this.#settleLater();
		}, IDLE_MS);
	}

	/** 余白を無くして、その分だけスクロール位置を動かす */
	#settle() {
		const { scroller } = this.#o;
		// 行き先は余白を無くす前に決める（無くすとページが縮んで、スクロール位置が先に詰められることがある）
		const to = (scroller ? scroller.scrollTop : window.scrollY) - this.#gap;
		this.#setGap(0);
		(scroller ?? window).scrollTo({ top: to, behavior: 'instant' });
		if (this.#on) this.#remember();
	}

	#setGap(px: number) {
		this.#gap = Math.abs(px) < 1 ? 0 : px;
		this.#o.top.style.marginBottom = this.#gap === 0 ? '' : `${this.#gap}px`;
	}

	/** 隠れているタブ（display: none）では測れない */
	#shown(): boolean {
		return this.#o.top.getBoundingClientRect().width > 0;
	}

	/**
	 * スクロールに左右されない位置。画面での位置で比べると、スクロールの知らせがまだ届いていない分まで
	 * ずれとして数えてしまう
	 */
	#offset(el: Element): number {
		const { scroller } = this.#o;
		return el.getBoundingClientRect().top + (scroller ? scroller.scrollTop : window.scrollY);
	}

	/** 上に見えているものを目印として覚える */
	#remember() {
		const { top, foot, line } = this.#o;
		const at = line();
		const items: Element[] = [];
		for (let el = foot()?.previousElementSibling; el && el !== top; el = el.previousElementSibling) {
			const rect = el.getBoundingClientRect();
			if (rect.height === 0) continue;
			// 見えている投稿が無い（下端だけが見えている）ときは、一番下の投稿を目印にする
			if (rect.bottom <= at && items.length > 0) break;
			items.unshift(el);
			if (rect.bottom <= at) break;
		}
		// 上端をまたぐ長い投稿は、その中で見えている一番上のものを目印にする（上に隠れた画像の高さが変わっても
		// 読んでいるところが動かないように）。それが消えたら、囲んでいるものを順に使う
		const inner: Element[] = [];
		let el: Element | undefined = items[0];
		while (el && el.getBoundingClientRect().top < at) {
			el = [...el.children].find((c) => {
				const rect = c.getBoundingClientRect();
				return rect.height > 0 && rect.bottom > at;
			});
			if (el) inner.unshift(el);
		}
		this.#places = [...inner, ...items].map((e) => ({ el: e, y: this.#offset(e) }));
	}
}
