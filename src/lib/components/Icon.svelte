<script lang="ts" module>
	/**
	 * アプリの UI で使うアイコン（線の SVG。24×24、色は文字色）。
	 * UI には絵文字や記号の文字を使わず、ここのアイコンを使う（絵文字は端末ごとに見た目が変わるため）。
	 * パスの文字列か、[パス, 線の太さ]（点を打つときなど）
	 */
	const ICONS = {
		// 吹き出し（リプライ・コメント）
		reply: ['M5 4.5h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-4.5 3.5v-3.5H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Z'],
		// 回る2本の矢印（リポスト）
		repost: [
			'M17 2.5 20.5 6 17 9.5',
			'M3.5 11.5V10a4 4 0 0 1 4-4h13',
			'M7 21.5 3.5 18 7 14.5',
			'M20.5 12.5V14a4 4 0 0 1-4 4h-13'
		],
		// 稲妻（ザップ）
		zap: ['M13 2.5 4.5 13.5H11l-1 8 8.5-11H12l1-8Z'],
		// 横に3つの点（その他）
		more: [
			['M5 12h.01', 3],
			['M12 12h.01', 3],
			['M19 12h.01', 3]
		],
		'chevron-down': ['M6 9l6 6 6-6'],
		'chevron-up': ['M6 15l6-6 6 6'],
		'chevron-left': ['M15 6l-6 6 6 6'],
		'chevron-right': ['M9 6l6 6-6 6'],
		plus: ['M12 5v14', 'M5 12h14'],
		close: ['M6 6l12 12', 'M18 6 6 18'],
		// 縦2列の6つの点（ドラッグで並べ替えるつまみ）
		grip: [
			['M9 6h.01', 3],
			['M15 6h.01', 3],
			['M9 12h.01', 3],
			['M15 12h.01', 3],
			['M9 18h.01', 3],
			['M15 18h.01', 3]
		],
		'arrow-left': ['M19 12H5', 'M11.5 5.5 5 12l6.5 6.5'],
		'arrow-up': ['M12 19V5', 'M5.5 11.5 12 5l6.5 6.5'],
		'arrow-down': ['M12 5v14', 'M5.5 12.5 12 19l6.5-6.5'],
		// 右回りの矢印（再読み込み）
		refresh: ['M20.5 12a8.5 8.5 0 1 1-2.5-6', 'M18 1.5V6h-4.5'],
		// 左上へ曲がる矢印（〜への返信）
		'reply-to': ['M9 14 4 9l5-5', 'M4 9h10.5a5.5 5.5 0 0 1 0 11H11'],
		// 星（「+」のリアクション＝いいね）
		star: [
			'M12 2.75l2.86 5.8 6.4.93-4.63 4.51 1.09 6.37L12 17.35l-5.72 3.01 1.09-6.37-4.63-4.51 6.4-.93Z'
		],
		// 下向きの親指（「-」のリアクション）
		'thumbs-down': [
			'M17 3.5h3v10h-3Z',
			'M17 13.5l-3.6 7a2.3 2.3 0 0 1-2.4-2.3V14H7.3a2 2 0 0 1-2-2.4l1.3-6.5a2 2 0 0 1 2-1.6H17'
		],
		// okra のアイコン（オクラの輪切り）の輪郭（リアクションの見出し・通知の絞り込み）。
		// static/icon-transparent.svg の外側の輪郭の比率（出っ張りの先・くぼみの丸み）に合わせて、左右対称に描き直したもの
		okra: [
			'M13.32 3.5L16.08 6.79A0.91 0.91 0 0 0 16.44 7.05L20.42 8.65A1.73 1.73 0 0 1 21.24 11.17L18.96 14.81A0.91 0.91 0 0 0 18.82 15.23L18.53 19.51A1.73 1.73 0 0 1 16.38 21.07L12.22 20.03A0.91 0.91 0 0 0 11.78 20.03L7.62 21.07A1.73 1.73 0 0 1 5.47 19.51L5.18 15.23A0.91 0.91 0 0 0 5.04 14.81L2.76 11.17A1.73 1.73 0 0 1 3.58 8.65L7.56 7.05A0.91 0.91 0 0 0 7.92 6.79L10.68 3.5A1.73 1.73 0 0 1 13.32 3.5Z'
		],
		// 笑顔（絵文字の入力）
		smile: [
			'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',
			'M8.5 14.5a4.5 4.5 0 0 0 7 0',
			['M9 9.5h.01', 2.6],
			['M15 9.5h.01', 2.6]
		],
		// 笑顔と＋（リアクションにリアクション）
		'smile-plus': [
			'M10.5 21a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15Z',
			'M7.6 15.6a3.6 3.6 0 0 0 5.8 0',
			['M8 11.8h.01', 2.4],
			['M13 11.8h.01', 2.4],
			'M19.5 2.5v5',
			'M17 5h5'
		],
		// アットマーク（メンション）
		at: [
			'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z',
			'M15.5 8.5v4.25a2.75 2.75 0 0 0 5.5 0V12a9 9 0 1 0-3.6 7.2'
		],
		// 引用符（引用）
		quote: [
			'M4 13V8.5A1.5 1.5 0 0 1 5.5 7H8a1.5 1.5 0 0 1 1.5 1.5v4c0 3-1.5 5-4.5 5.5',
			'M4 13h5.5',
			'M14 13V8.5A1.5 1.5 0 0 1 15.5 7H18a1.5 1.5 0 0 1 1.5 1.5v4c0 3-1.5 5-4.5 5.5',
			'M14 13h5.5'
		],
		// 文書（長文記事）
		article: [
			'M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8Z',
			'M14 3v5h5',
			'M8.5 13h7',
			'M8.5 17h7'
		],
		// 行のある四角（投稿）
		note: [
			'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z',
			'M8 9h8',
			'M8 13h8',
			'M8 17h5'
		],
		// 鎖（リンク）
		link: [
			'M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1',
			'M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1'
		],
		// 錠（非公開）
		lock: ['M6.5 11h11a1 1 0 0 1 1 1v7.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1V12a1 1 0 0 1 1-1Z', 'M8.5 11V8a3.5 3.5 0 0 1 7 0v3'],
		// しおり（ブックマーク）
		bookmark: ['M7 3.5h10a1 1 0 0 1 1 1V21l-6-4.5L6 21V4.5a1 1 0 0 1 1-1Z'],
		// 画びょう（ピン留め）
		pin: ['M9 3h6', 'M10 3v6l-3.5 4h11L14 9V3', 'M12 13v8'],
		// 家（ホームのタブ。広い画面の左のメニュー）
		home: ['M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1Z'],
		// 鈴（通知のタブ）
		bell: ['M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15Z', 'M10 21h4'],
		// #（ピン留めしたチャンネルのタブ）
		hash: ['M9.5 4 7.5 20', 'M16.5 4l-2 16', 'M4.5 9h15.5', 'M4 15h15.5'],
		// 2つの吹き出し（チャンネル一覧のタブ）
		chat: ['M3.5 4.5h12v9h-6.5l-3.5 3v-3h-2Z', 'M18.5 8.5h2v9h-2v3l-3.5-3h-5v-1.5'],
		// 地球（グローバルのタブ）
		globe: [
			'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Z',
			'M3.5 12h17',
			'M12 3.5c3 3.2 3 13.8 0 17',
			'M12 3.5c-3 3.2-3 13.8 0 17'
		],
		// 箇条書き（リストのタブ）
		list: ['M9 6.5h11', 'M9 12h11', 'M9 17.5h11', ['M4.5 6.5h.01', 3], ['M4.5 12h.01', 3], ['M4.5 17.5h.01', 3]],
		// 虫めがね（検索）
		search: ['M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Z', 'm16 16 4.5 4.5'],
		// つまみ2つ（設定）
		settings: [
			'M4 7h10',
			'M18 7h2',
			'M4 17h4',
			'M12 17h8',
			'M16 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z',
			'M10 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z'
		],
		// 太陽（ライトのテーマ）
		sun: [
			'M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z',
			'M12 2.5v2',
			'M12 19.5v2',
			'M5.3 5.3l1.4 1.4',
			'M17.3 17.3l1.4 1.4',
			'M2.5 12h2',
			'M19.5 12h2',
			'M5.3 18.7l1.4-1.4',
			'M17.3 6.7l1.4-1.4'
		],
		// 三日月（ダークのテーマ）
		moon: ['M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z'],
		// 画面（テーマを端末の設定に合わせる。スマホの絵はモバイル用で使っているので別の形）
		monitor: ['M4 4h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z', 'M8.5 20h7', 'M12 16v4'],
		// スマホ（モバイル用）
		phone: [
			'M8 2.5h8A1.5 1.5 0 0 1 17.5 4v16a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 20V4A1.5 1.5 0 0 1 8 2.5Z',
			'M11 18.5h2'
		],
		// 電波（WiFi 用）
		wifi: ['M2.5 8.5a14 14 0 0 1 19 0', 'M5.5 12a9.5 9.5 0 0 1 13 0', 'M8.5 15.5a5 5 0 0 1 7 0', ['M12 19.5h.01', 3]],
		// 画像
		image: [
			'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z',
			'M4 16l4.5-4.5a1.5 1.5 0 0 1 2.1 0L16 17',
			'M14 15l1.5-1.5a1.5 1.5 0 0 1 2.1 0L20 16',
			['M15.5 8.5h.01', 3]
		],
		// 動画（再生ボタンの付いた四角）
		video: ['M5 5h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z', 'M10 9.5v5l4.5-2.5Z'],
		// 再生（三角。塗って使う）
		play: ['M8 5.5v13l10.5-6.5Z'],
		// 鉛筆（投稿する・編集）
		pencil: ['M4 20h4L19 9a2.83 2.83 0 0 0-4-4L4 16Z', 'M13.5 6.5l4 4'],
		// 吹き出し（ステータスのひとこと）
		status: [
			'M12 3.5c4.97 0 9 3.36 9 7.5s-4.03 7.5-9 7.5c-1.1 0-2.15-.16-3.12-.46L4 20l1.3-3.9C4.15 14.8 3 13 3 11c0-4.14 4.03-7.5 9-7.5Z'
		],
		// 音符（聴いている曲）
		music: [
			'M9 18V5l11-2v13',
			'M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
			'M17 19a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z'
		],
		// 2枚の紙（コピー）
		copy: [
			'M9 9h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1Z',
			'M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5'
		],
		// 外へ出る矢印（ほかのアプリで開く）
		external: ['M14 4h6v6', 'M20 4l-9 9', 'M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5'],
		// チェック（済み）
		check: ['M4.5 12.5l5 5 10-11'],
		// ホールケーキに火のついたろうそく3本（誕生日。NIP-24 birthday）。真ん中だけ少し長い
		cake: [
			['M4 21h16', 1.6],
			['M5 21v-7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v7', 1.6],
			['M5 16c1.2 1 2.3 1 3.5 0s2.3-1 3.5 0 2.3 1 3.5 0 2.3-1 3.5 0', 1.6],
			['M8 12v-1.5M12 12V9.5M16 12v-1.5', 1.6],
			['M8 8.8c-.7-.6-.7-1.4 0-2.3.7.9.7 1.7 0 2.3ZM12 7.8c-.7-.6-.7-1.4 0-2.3.7.9.7 1.7 0 2.3ZM16 8.8c-.7-.6-.7-1.4 0-2.3.7.9.7 1.7 0 2.3Z', 1.6]
		],
		// 鍵（公開鍵）
		key: [
			['M4 15a4 4 0 1 0 8 0 4 4 0 1 0-8 0Z', 1.6],
			['M10.8 12.2 20 3M17 6l2.5 2.5M14.5 8.5l2 2', 1.6]
		],
		// クリップと顔の名札（呼び名。NIP-02 の petname）
		'name-tag': [
			['M5 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z', 1.6],
			['M10 7V4.5h4V7', 1.6],
			['M6.5 12.5a2 2 0 1 0 4 0 2 2 0 1 0-4 0Z', 1.6],
			['M5.8 17.5a3 3 0 0 1 5.4 0M14 11.5h4M14 15h3', 1.6]
		],
		// リボンつきのメダル（バッジ。NIP-58）
		medal: [
			['M7.5 2.5h3.3L12 6.2l1.2-3.7h3.3L14 9.4', 1.8],
			['M10 9.4 7.5 2.5', 1.8],
			['M6 15a6 6 0 1 0 12 0 6 6 0 1 0-12 0Z', 1.8],
			['M12 12.2l.9 1.8 2 .3-1.45 1.4.35 2-1.8-.95-1.8.95.35-2-1.45-1.4 2-.3Z', 1.4]
		],
		// 横棒グラフ（投票。NIP-88）
		poll: ['M4 4v16', 'M7.5 7.5h9', 'M7.5 12h12', 'M7.5 16.5h5'],
		// 丸の中の「?」（確かめられなかったもの）
		help: ['M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0Z', 'M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6', ['M12 17h.01', 3]],
		// ごみ箱（削除・取り消し）
		trash: [
			'M4 7h16',
			'M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7',
			'M6 7l1 12.5A1.5 1.5 0 0 0 8.5 21h7a1.5 1.5 0 0 0 1.5-1.5L18 7',
			'M10 11v6',
			'M14 11v6'
		],
		// 人（ユーザー）
		user: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z', 'M4 21a8 8 0 0 1 16 0'],
		// 音の出ないスピーカー（スレッドのミュート）
		mute: ['M11 5 6.5 9H3.5v6h3l4.5 4Z', 'M16 9.5l5 5', 'M21 9.5l-5 5'],
		// 上下の矢印と真ん中の線（前後のタイムライン）
		around: ['M5 12h14', 'M12 3v5', 'M9 5.5 12 3l3 2.5', 'M12 21v-5', 'M9 18.5 12 21l3-2.5'],
		// 山かっこと斜線（JSON）
		code: ['M8 7l-5 5 5 5', 'M16 7l5 5-5 5', 'M13.5 4.5l-3 15'],
		// 積み重ねた箱（リレー）
		relay: [
			'M5 4h14a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z',
			'M5 14h14a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1Z',
			['M8 7h.01', 3],
			['M8 17h.01', 3]
		]
	} satisfies Record<string, (string | [string, number])[]>;

	/**
	 * ミュートのアイコン：元のアイコンに左上から右下への斜め線を引く（斜め線の両側は元の線を消して、重なって見えないようにする）。
	 * 2026-12-01 にユーザーとモックで決めた（ユーザー・リポスト・リアクションのミュートを見分けやすく。
	 * 右下にバツの案で一度作ったが、実物ではミュートらしさが足りないと言われて斜め線にした）
	 */
	const MUTED = {
		'user-mute': 'user',
		'repost-mute': 'repost',
		'okra-mute': 'okra'
	} satisfies Record<string, keyof typeof ICONS>;
	const MUTED_SLASH = 'M3 3l18 18';
	/** 元の線を消す幅（斜め線のまわり） */
	const MUTED_CUT_WIDTH = 4.5;

	export type IconName = keyof typeof ICONS | keyof typeof MUTED;

	function basePaths(name: keyof typeof ICONS): { d: string; w: number }[] {
		return (ICONS[name] as (string | [string, number])[]).map((p) =>
			typeof p === 'string' ? { d: p, w: 2 } : { d: p[0], w: p[1] }
		);
	}

	/**
	 * アイコンの SVG を data: URL にする（HTML の文字列で作る所で、CSS の mask に使う）。
	 * 線の色は黒にしておき、mask と background-color: currentColor で文字色にする
	 */
	export function iconDataUrl(name: IconName): string {
		let paths: string;
		if (name in MUTED) {
			const base = basePaths(MUTED[name as keyof typeof MUTED])
				.map((p) => `<path d="${p.d}" stroke-width="${p.w}"/>`)
				.join('');
			paths =
				`<mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="white"/><path d="${MUTED_SLASH}" stroke="black" stroke-width="${MUTED_CUT_WIDTH}"/></mask>` +
				`<g mask="url(#m)">${base}</g><path d="${MUTED_SLASH}" stroke-width="2"/>`;
		} else {
			paths = basePaths(name as keyof typeof ICONS)
				.map((p) => `<path d="${p.d}" stroke-width="${p.w}"/>`)
				.join('');
		}
		const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="black" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
		return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
	}
</script>

<script lang="ts">
	let {
		name,
		size = 18,
		fill = false
	}: {
		name: IconName;
		size?: number | string;
		/** 中を塗る（星など） */
		fill?: boolean;
	} = $props();
	const length = $derived(typeof size === 'number' ? `${size}px` : size);
	const mutedBase = $derived(name in MUTED ? MUTED[name as keyof typeof MUTED] : undefined);
	const paths = $derived(basePaths(mutedBase ?? (name as keyof typeof ICONS)));
	const maskId = $props.id();
</script>

<svg
	class="icon"
	viewBox="0 0 24 24"
	style:width={length}
	style:height={length}
	fill="none"
	stroke="currentColor"
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
	focusable="false"
>
	{#if mutedBase}
		<mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
			<rect width="24" height="24" fill="white" />
			<path d={MUTED_SLASH} stroke="black" stroke-width={MUTED_CUT_WIDTH} />
		</mask>
		<g mask="url(#{maskId})">
			{#each paths as p, i (i)}
				<path d={p.d} stroke-width={p.w} />
			{/each}
		</g>
		<path d={MUTED_SLASH} stroke-width="2" />
	{:else}
		{#each paths as p, i (i)}
			<path d={p.d} stroke-width={p.w} fill={fill && i === 0 ? 'currentColor' : 'none'} />
		{/each}
	{/if}
</svg>

<style>
	.icon {
		display: inline-block;
		flex: none;
		vertical-align: -0.2em;
	}
</style>
