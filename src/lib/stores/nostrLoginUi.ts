// nostr-login のモーダルを日本語にし、見た目をのすまど。に合わせる（まとめたーの auth.ts から移植）。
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
  .nl-bg {
    border-radius: 14px !important;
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
  .nl-footer {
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
    border-radius: 10px !important;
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
  .nl-hidden {
    display: none !important;
  }
`;

const DICT: Record<string, string> = {
	'Log in': 'ログイン',
	'Sign up': '新規登録',
	Connect: '接続',
	'Read only': '見るだけ(npub)',
	'With extension': 'ブラウザ拡張(NIP-07)',
	"If you don't have a profile please": 'アカウントをお持ちでない方は',
	'If you already have a profile please': 'すでにアカウントをお持ちの方は',
	'sign up': '新規登録',
	'log in': 'ログイン',
	'Select key store:': '選んでください',
	'Other key stores': 'その他',
	offline: 'オフライン',
	'User name': 'ユーザー名',
	'Connection string': 'QRコード',
	'Bunker URL': 'Bunker URL',
	'Establishing connection to your key storage.': '鍵ストアにつないでいます。',
	'Press Cancel to abort': '中止するにはキャンセルを押してください',
	Cancel: 'キャンセル',
	'Signing in...': 'ログインしています…',
	'Nostr profiles are based on cryptographic keys. You can create keys right here, or with a key storage app.':
		'Nostrのプロフィールは暗号鍵に基づいています。ここで鍵を作成するか、鍵管理アプリを使用できます。',
	'Install browser extension!': 'ブラウザ拡張をインストールしてください',
	'Try Alby, nos2x or Nostore': 'nos2x（Chrome）、nos2x-fox（Firefox）、Nostash（iOS）など',
	'Scan or copy the connection string with key store app':
		'サイナーアプリでコードをスキャンまたはURLをコピーしてください',
	Login: 'ログイン',
	Back: '戻る',
	Close: '閉じる',
	Confirm: '確認',
	'Confirming...': '確認中…',
	Continue: '続ける',
	'Continue to confirm the connection to your key storage.': '接続を確認してください。',
	Extension: '拡張機能',
	'No extension': '拡張機能なし',
	'No Nostr extension!': 'ブラウザ拡張が見つかりません！',
	'Connect with bunker url': 'Bunker URLで接続',
	'Please enter the user name.': 'ユーザー名を入力してください。',
	'Please enter a bunker url provided by key store.': 'キーストアのBunker URLを入力してください。',
	'Invalid code': '無効なコード',
	'Invalid name': '無効な名前',
	'Service unavailable': 'サービスが利用できません',
	'Copied!': 'コピーしました！',
	'Copy to clipboard': 'クリップボードにコピー'
};

/** 出さないボタン（titleBtn は属性に出ないので、要素のプロパティで見分ける） */
const HIDDEN_BUTTONS = new Set([
	// 仕様のログイン方法は拡張機能と NIP-46 だけ。この版は methods に関係なく nsec ボタンを出す
	'With nsec'
]);

function translate(sr: ShadowRoot): void {
	sr.querySelectorAll<HTMLElement & { titleBtn?: string }>('button-base').forEach((btn) => {
		if (btn.titleBtn && HIDDEN_BUTTONS.has(btn.titleBtn)) btn.classList.add('nl-hidden');
	});
	const walker = document.createTreeWalker(sr, NodeFilter.SHOW_TEXT);
	let node: Node | null;
	while ((node = walker.nextNode())) {
		const text = node.textContent?.trim() ?? '';
		const ja = DICT[text];
		if (ja) node.textContent = ja;
	}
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
