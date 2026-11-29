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
  .nl-footer {
    display: none !important;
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
`;

const DICT: Record<string, string> = {
	'Log in': 'ログイン',
	'Sign up': '新規登録',
	Connect: '接続',
	'Read only': '見るだけ（npub）',
	'With extension': 'ブラウザ拡張（NIP-07）',
	'With nsec': '秘密鍵（nsec）',
	"If you don't have a profile please": 'アカウントをお持ちでない方は',
	'If you already have a profile please': 'すでにアカウントをお持ちの方は',
	'sign up': '新規登録',
	'log in': 'ログイン',
	'Select key store:': 'キーストアを選択してください',
	'Other key stores': 'その他',
	offline: 'オフライン',
	'User name': 'ユーザー名',
	'Connection string': '接続用コード',
	'Bunker URL': 'Bunker URL',
	'Establishing connection to your key storage.': 'キーストアに接続しています…',
	'Press Cancel to abort': '中止するにはキャンセルを押してください',
	// 署名などを依頼してから5秒たっても応答が無いときに右上に出る案内（キャンセルで待つのをやめる）
	'No response from signer. Check your key storage app.':
		'キーストアから応答がありません。キーストアのアプリを開いて確認してください。',
	Cancel: 'キャンセル',
	'Signing in...': 'ログインしています…',
	'Nostr profiles are based on cryptographic keys. You can create keys right here, or with a key storage app.':
		'Nostrのプロフィールは暗号鍵で管理されています。ここで鍵を作成するか、キーストアアプリを使えます。',
	'Install browser extension!': 'ブラウザ拡張をインストールしてください',
	'Try Alby, nos2x or Nostore': 'nos2x（Chrome）、nos2x-fox（Firefox）、Nostash（iOS）など',
	'Scan or copy the connection string with key store app':
		'キーストアアプリでコードを読み取るか、URLをコピーしてください',
	'Login with nsec': '秘密鍵（nsec）でログイン',
	'Enter your private key (nsec) to log in.': 'nsec1 から始まる文字列を入力してください',
	'Use at your own risk': 'お知らせ',
	'Entering your private key directly is not recommended. We suggest migrating to a key store service for better security.':
		'安全のため、秘密鍵を直接入力するのではなく、ブラウザ拡張やキーストアの使用をおすすめします。',
	'Please enter your nsec': '秘密鍵（nsec）を入力してください',
	'Invalid nsec format': '秘密鍵（nsec）の形式が正しくありません',
	'Invalid key type, expected nsec': 'nsec1 から始まる秘密鍵を入力してください',
	'Secret key (nsec)': '秘密鍵（nsec）',
	Login: 'ログイン',
	Back: '戻る',
	Close: '閉じる',
	Confirm: '確認',
	'Confirming...': '確認中…',
	Continue: '続ける',
	'Continue to confirm the connection to your key storage.': 'キーストア側で接続の確認を続けてください。',
	Extension: '拡張機能',
	'No extension': '拡張機能なし',
	'No Nostr extension!': 'ブラウザ拡張が見つかりません',
	'Connect with bunker url': 'Bunker URLで接続',
	'Please enter the user name.': 'ユーザー名を入力してください。',
	'Please enter a bunker url provided by key store.': 'キーストアのBunker URLを入力してください。',
	'Invalid code': 'コードが正しくありません',
	'Invalid name': '名前が正しくありません',
	'Service unavailable': 'サービスが利用できません',
	'Copied!': 'コピーしました！',
	// ログイン画面の NIP-46 のリレー設定（開閉の ▶・▼ と同じテキストに入っている。translate で分けて訳す）
	'Advanced: Relay Settings': 'NIP-46 のリレー設定',
	'Nip46 Relays:': 'NIP-46 のリレー：',
	'Reset to defaults': '既定に戻す',
	Add: '追加',
	'Remove relay': 'リレーを削除',
	'Relay URL': 'リレーの URL',
	'Connect to key store': 'キーストアに接続',
	Advanced: '詳細',
	'checking...': '確認中…',
	'Copy to clipboard': 'クリップボードにコピー'
};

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
		if (err && DICT[err[1]]) node.textContent = `エラー：${DICT[err[1]]}`;
	}
	// 読み上げ用の名前とツールチップ（nsec 欄の「Secret key (nsec)」、リレーの削除ボタンなど）も訳す
	sr.querySelectorAll('[aria-label], [title]').forEach((el) => {
		for (const attr of ['aria-label', 'title']) {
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
	sr.querySelectorAll<HTMLElement>('.nl-button').forEach((btn) => {
		const text = btn.textContent ?? '';
		btn.classList.toggle('nl-button--nsec', text.includes('nsec') || text.includes('秘密鍵'));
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
