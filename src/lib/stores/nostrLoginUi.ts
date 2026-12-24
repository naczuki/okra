import { t } from '../i18n';
// nostr-login のモーダルを日本語にし、見た目を okra に合わせる（まとめたーの auth.ts から移植）。
// nostr-login の画面は NL-* 要素の Shadow DOM の中にあるので、attachShadow を差し替えて
// できた ShadowRoot ごとに CSS を入れ、MutationObserver で画面が変わるたびに訳し直す。

const NOSTR_LOGIN_CSS = `
  * {
    font-family: system-ui, -apple-system, 'Hiragino Sans', 'Noto Sans JP', sans-serif !important;
  }
  [class~='text-lg'],
  [class~='text-xl'] {
    font-size: 1rem !important;
  }
  /* nostr-login は幅 640px 以上でしか中央寄せしない（sm:mx-auto）。最大幅を 440px に絞っているので、
     画面幅が 440〜640px のときに左に寄ってしまう。どの幅でも中央に置く */
  .nl-bg {
    margin-left: auto !important;
    margin-right: auto !important;
    border-radius: var(--r-l) !important;
    max-height: 90dvh !important;
    overflow-y: auto !important;
    overflow-x: hidden !important;
    max-width: 440px !important;
    background-color: var(--surface) !important;
    color: var(--text) !important;
  }
  /* QRコードなど固定幅の要素がスマホで枠からはみ出さないように */
  canvas, img {
    max-width: 100% !important;
    height: auto !important;
  }
  .nl-title {
    font-size: 1.4rem !important;
    color: var(--text) !important;
  }
  /* 左上の「Nostr ログイン」。nostr-login の明暗（右上の ☀・🌙 で切り替わる）が okra と違っても読めるように、okra の色にする */
  .nl-logo {
    color: var(--text) !important;
  }
  div.nl-title,
  p.nl-title {
    font-size: 1rem !important;
  }
  .nl-description {
    color: var(--muted) !important;
  }
  .nl-button {
    border-radius: 999px !important;
    border: 1.5px solid var(--accent) !important;
    background-color: var(--accent) !important;
    color: var(--on-accent) !important;
    font-weight: 700 !important;
    padding-top: 0.7rem !important;
    padding-bottom: 0.7rem !important;
    white-space: normal !important;
    height: auto !important;
  }
  /* 秘密鍵(nsec)のボタンは、おすすめのログイン方法より目立たせない */
  .nl-button--nsec {
    border: 1.5px solid var(--border-strong) !important;
    background-color: var(--surface) !important;
    color: var(--muted) !important;
  }
  .nl-button--nsec:hover {
    border-color: var(--muted) !important;
    background-color: var(--bg) !important;
    color: var(--text) !important;
  }
  /* 見るだけ（npub）のボタン：文字だけ・小さく・上下を詰めて、一番下に置く */
  .nl-button--read-only {
    border: none !important;
    background-color: transparent !important;
    color: var(--muted) !important;
    font-weight: 400 !important;
    font-size: var(--fs-s) !important;
    padding-top: 0.2rem !important;
    padding-bottom: 0.2rem !important;
    min-height: 24px !important;
    text-decoration: underline !important;
    text-underline-offset: 0.2em !important;
  }
  .nl-button--read-only:hover {
    color: var(--text) !important;
  }
  .nl-button--read-only:focus-visible {
    outline: 2px solid var(--accent) !important;
    outline-offset: 2px !important;
  }
  .nl-button--read-only svg {
    display: none !important;
  }
  .nl-footer {
    display: none !important;
  }
  /* 「アプリで接続」の一覧のアプリ名。nostr-login は1行で「…」にする（truncate）ので、
     狭い幅や文字を大きくしたときも全文が読めるよう折り返す */
  li .nl-title.truncate {
    white-space: normal !important;
    overflow: visible !important;
    text-overflow: clip !important;
    overflow-wrap: anywhere !important;
    line-height: 1.4 !important;
  }
  /* NIP-46 のリレー設定の「追加」ボタンが細く、日本語が縦に折り返すので */
  .nip46-relay-settings button {
    white-space: nowrap !important;
  }
  /* 応答が無いときの案内の「Go to （ドメイン）」。Amber などドメインの無いキーストアでは https:// だけの壊れたリンクになるので隠す */
  a[href="https://"] {
    display: none !important;
  }
  .nl-action-button,
  a,
  [class*='text-blue'] {
    color: var(--accent) !important;
  }
  [class*='bg-blue'] {
    background-color: var(--accent) !important;
  }
  rect[fill="#6951FA"] {
    fill: var(--accent) !important;
  }
  .nl-input {
    border: 1.5px solid var(--border-strong) !important;
    border-radius: var(--r-s) !important;
    background-color: var(--surface) !important;
    color: var(--text) !important;
    box-shadow: none !important;
  }
  .nl-input:focus {
    outline: 2px solid var(--accent) !important;
    outline-offset: 0 !important;
    box-shadow: none !important;
    --tw-ring-color: transparent !important;
  }
`;

// 訳は src/lib/i18n/ja/login.ts
const DICT: Record<string, string> = t.login.library;

function translate(sr: ShadowRoot): void {
	const walker = document.createTreeWalker(sr, NodeFilter.SHOW_TEXT);
	let node: Node | null;
	while ((node = walker.nextNode())) {
		const text = node.textContent?.trim() ?? '';
		const ja = DICT[text];
		if (ja) {
			node.textContent = ja;
			continue;
		}
		// 開閉の印（▶・▼）が前に付いているものは、印のあとを訳す
		const toggle = /^([▶▼]\s*)(.+)$/.exec(text);
		if (toggle && DICT[toggle[2]]) {
			node.textContent = `${toggle[1]}${DICT[toggle[2]]}`;
			continue;
		}
		// エラーは Error オブジェクトを文字列にした「Error: 〜」の形で出る
		const err = /^Error: (.+)$/.exec(text);
		if (err && DICT[err[1]]) {
			node.textContent = `${t.login.errorPrefix}${DICT[err[1]]}`;
			continue;
		}
		// ⓘ の画面のバージョン（番号は nostr-login の版で変わる）
		const version = /^Version: (.+)$/.exec(text);
		if (version) node.textContent = t.login.version(version[1]);
	}
	// 読み上げ用の名前・ツールチップ・入力欄の薄い文字（nsec 欄の「Secret key (nsec)」、リレーの削除ボタン、
	// 見るだけの欄の「npub or name@domain」など）も訳す
	sr.querySelectorAll('[aria-label], [title], [placeholder]').forEach((el) => {
		for (const attr of ['aria-label', 'title', 'placeholder']) {
			const value = el.getAttribute(attr)?.trim() ?? '';
			if (DICT[value]) el.setAttribute(attr, DICT[value]);
		}
	});
	sr.querySelectorAll('input').forEach((input) => {
		// nsec 欄は type="password" なので、ブラウザのパスワードマネージャに保存され、
		// ほかの入力欄で候補に出てしまう。保存しないと宣言する
		// （observer は属性の変化を見ていないので再発火しない）
		if (!input.hasAttribute('autocomplete')) input.setAttribute('autocomplete', 'off');
	});
	// 秘密鍵(nsec)のボタンに目立たせない色を付ける
	// 見るだけ（npub）のボタンは、わかっている人しか使わないので文字だけの控えめな見た目にして一番下に置く
	// （並びは CSS の order で変える。nostr-login が描き直しても DOM の順は動かさない）
	sr.querySelectorAll<HTMLElement>('.nl-button').forEach((btn) => {
		const text = btn.textContent ?? '';
		const readOnly = text.includes('Read only') || text.includes(t.login.readOnlyWord);
		btn.classList.toggle('nl-button--nsec', !readOnly && (text.includes('nsec') || text.includes(t.login.nsecWord)));
		btn.classList.toggle('nl-button--read-only', readOnly);
		const host = btn.closest('button-base') ?? (btn.getRootNode() as ShadowRoot).host;
		if (host instanceof HTMLElement && host.tagName === 'BUTTON-BASE') host.style.order = readOnly ? '99' : '';
	});
	// <summary> は ▶ が混ざるので部分一致で訳す
	sr.querySelectorAll('summary').forEach((summary) => {
		const text = summary.textContent ?? '';
		for (const [en, ja] of Object.entries(DICT)) {
			if (text.includes(en)) {
				summary.textContent = text.replace(en, ja);
				break;
			}
		}
	});
	// 秘密鍵を預けるサービス（nsec.app・highlighter.com）で新しく作るのは止まりがちで日本では知られていないので、
	// 新規登録の「キーストアで作る」と、登録後の「キーストアに取り込む」を隠す（すでに使っている人のために接続の一覧の Nsec.app は残す）
	for (const en of ['With key store', 'Import to key store']) {
		sr.querySelectorAll<HTMLElement>('button-base').forEach((btn) => {
			const text = btn.textContent?.trim() ?? '';
			if (text === en || text === DICT[en]) btn.style.display = 'none';
		});
	}
	sr.querySelectorAll<HTMLLIElement>('li').forEach((li) => {
		const text = li.textContent?.trim() ?? '';
		// 「ほかのアプリ」は Amber と押したときの動き（nostrconnect:// を開く）が同じなので、Amber の行
		// （「Amber などの署名アプリ」と訳す）にまとめる
		const other = ['Other key stores', DICT['Other key stores']];
		if (other.includes(text)) li.style.display = 'none';
		if (text === 'Amber' || text === DICT['Amber']) openQrOnPc(sr, li);
	});
	// Nostore は廃止済みなので後継の Nostash に差し替え
	sr.querySelectorAll<HTMLAnchorElement>('a[href*="nostore"]').forEach((a) => {
		a.href = 'https://apps.apple.com/jp/app/nostash/id6744309333';
		a.textContent = 'Nostash（iOS）';
	});
	// Alby はアカウント登録が必要なので外す（後ろの区切り文字も消す）
	sr.querySelectorAll<HTMLAnchorElement>('a[href*="alby"]').forEach((a) => {
		const next = a.nextSibling;
		if (next?.nodeType === Node.TEXT_NODE) next.textContent = '';
		a.remove();
	});
	// nos2x に Chrome と書き、隣に Firefox 版の nos2x-fox を足す（何度呼んでも1回だけ）
	sr.querySelectorAll<HTMLAnchorElement>('a[href*="nos2x"]:not([href*="nos2x-fox"])').forEach(
		(a) => {
			a.textContent = 'nos2x（Chrome）';
			if (!sr.querySelector('a[href*="nos2x-fox"]')) {
				const fox = document.createElement('a');
				fox.href = 'https://addons.mozilla.org/ja/firefox/addon/nos2x-fox/';
				fox.target = '_blank';
				fox.rel = 'noopener noreferrer';
				fox.textContent = 'nos2x-fox（Firefox）';
				a.after(document.createTextNode('、'), fox);
			}
		}
	);
}

/** スマホ（Android・iPhone・iPad）か。iPad は Mac と同じ名乗りをするので、タッチできる Mac もスマホ側に数える */
function isMobile(): boolean {
	const ua = navigator.userAgent;
	return /Android|iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

/**
 * 接続の一覧の Amber の行は nostrconnect:// のリンクを開くだけなので、PC で押しても何も起きない。
 * PC では、スマホの Amber で読み取れる QR コードの画面（「もっと見る」の中の「接続用コード」）を開く
 */
function openQrOnPc(sr: ShadowRoot, li: HTMLLIElement): void {
	if (li.dataset.okraQr) return;
	li.dataset.okraQr = '1';
	li.addEventListener(
		'click',
		(e) => {
			if (isMobile()) return;
			const label = DICT['Connection string'];
			const btn = [...sr.querySelectorAll<HTMLElement>('button-base')].find(
				(b) => b.textContent?.trim() === label || b.textContent?.trim() === 'Connection string'
			);
			const target = btn?.querySelector('button') ?? btn;
			if (!target) return;
			e.preventDefault();
			e.stopPropagation();
			target.click();
		},
		true
	);
}

function observe(root: ShadowRoot): void {
	const options: MutationObserverInit = { childList: true, subtree: true, characterData: true };
	// 自分の書き換えで再発火しないよう、訳している間は止める
	const observer = new MutationObserver(() => {
		observer.disconnect();
		translate(root);
		observer.observe(root, options);
	});
	translate(root);
	observer.observe(root, options);
}

let installed = false;

/** nostr-login の init() より前に1回だけ呼ぶ */
export function setupNostrLoginUi(): void {
	if (installed) return;
	installed = true;
	const original = Element.prototype.attachShadow;
	Object.defineProperty(Element.prototype, 'attachShadow', {
		configurable: true,
		value(this: Element, init: ShadowRootInit): ShadowRoot {
			const root = original.call(this, init);
			if (this.tagName.startsWith('NL-')) {
				const style = document.createElement('style');
				style.textContent = NOSTR_LOGIN_CSS;
				root.appendChild(style);
				observe(root);
			}
			return root;
		}
	});
}
