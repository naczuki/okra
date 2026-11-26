// 絵文字メーカーで、文字から作った絵文字のショートコードを決めるためのローマ字変換。
// ひらがな・カタカナはローマ字に、英数字（全角も）はそのまま、記号と空白は取り除く。
// 漢字など読みが決められない字が入っていたら null（呼ぶ側で見た目のハッシュにする）

const BASE: Record<string, string> = {
	あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o',
	か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko',
	が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go',
	さ: 'sa', し: 'shi', す: 'su', せ: 'se', そ: 'so',
	ざ: 'za', じ: 'ji', ず: 'zu', ぜ: 'ze', ぞ: 'zo',
	た: 'ta', ち: 'chi', つ: 'tsu', て: 'te', と: 'to',
	だ: 'da', ぢ: 'ji', づ: 'zu', で: 'de', ど: 'do',
	な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no',
	は: 'ha', ひ: 'hi', ふ: 'fu', へ: 'he', ほ: 'ho',
	ば: 'ba', び: 'bi', ぶ: 'bu', べ: 'be', ぼ: 'bo',
	ぱ: 'pa', ぴ: 'pi', ぷ: 'pu', ぺ: 'pe', ぽ: 'po',
	ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo',
	や: 'ya', ゆ: 'yu', よ: 'yo',
	ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro',
	わ: 'wa', ゐ: 'wi', ゑ: 'we', を: 'wo', ん: 'n',
	ゔ: 'vu',
	// 小さい字だけで出てきたとき
	ぁ: 'a', ぃ: 'i', ぅ: 'u', ぇ: 'e', ぉ: 'o',
	ゃ: 'ya', ゅ: 'yu', ょ: 'yo', ゎ: 'wa', ゕ: 'ka', ゖ: 'ke'
};

/** 2字で1音になるもの（きゃ・ふぁ・てぃ など） */
const COMBO: Record<string, string> = {
	きゃ: 'kya', きゅ: 'kyu', きょ: 'kyo', ぎゃ: 'gya', ぎゅ: 'gyu', ぎょ: 'gyo',
	しゃ: 'sha', しゅ: 'shu', しょ: 'sho', じゃ: 'ja', じゅ: 'ju', じょ: 'jo',
	ちゃ: 'cha', ちゅ: 'chu', ちょ: 'cho', ぢゃ: 'ja', ぢゅ: 'ju', ぢょ: 'jo',
	にゃ: 'nya', にゅ: 'nyu', にょ: 'nyo', ひゃ: 'hya', ひゅ: 'hyu', ひょ: 'hyo',
	びゃ: 'bya', びゅ: 'byu', びょ: 'byo', ぴゃ: 'pya', ぴゅ: 'pyu', ぴょ: 'pyo',
	みゃ: 'mya', みゅ: 'myu', みょ: 'myo', りゃ: 'rya', りゅ: 'ryu', りょ: 'ryo',
	しぇ: 'she', じぇ: 'je', ちぇ: 'che', いぇ: 'ye',
	うぃ: 'wi', うぇ: 'we', うぉ: 'wo',
	ふぁ: 'fa', ふぃ: 'fi', ふぇ: 'fe', ふぉ: 'fo', ふゅ: 'fyu',
	てぃ: 'ti', でぃ: 'di', とぅ: 'tu', どぅ: 'du', てゅ: 'tyu', でゅ: 'dyu',
	つぁ: 'tsa', つぃ: 'tsi', つぇ: 'tse', つぉ: 'tso',
	ゔぁ: 'va', ゔぃ: 'vi', ゔぇ: 've', ゔぉ: 'vo', ゔゅ: 'vyu'
};

/** カタカナをひらがなに（ヷ〜ヺは同じ音のゔ＋小さい字に） */
function toHiragana(s: string): string {
	return s
		.replace(/ヷ/g, 'ゔぁ')
		.replace(/ヸ/g, 'ゔぃ')
		.replace(/ヹ/g, 'ゔぇ')
		.replace(/ヺ/g, 'ゔぉ')
		.replace(/[ァ-ヶヽヾ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

const VOWELS = new Set(['a', 'i', 'u', 'e', 'o']);

/**
 * かな・英数字をローマ字のショートコードに変える。読めない字（漢字など）が入っていたら null。
 * 例：えらい → erai、すごーい → sugooi、ちょっと → chotto、OKです → OKdesu、えらい！ → erai
 */
export function toRomaji(text: string): string | null {
	// 全角の英数字・半角カナを揃える
	const s = toHiragana(text.normalize('NFKC'));
	const chars = Array.from(s);
	let out = '';
	/** っ の数（次の音の最初の字を重ねる） */
	let sokuon = 0;
	/** 直前の音（ゝ・ゞ で繰り返す） */
	let prev = '';

	const push = (r: string) => {
		if (sokuon > 0) {
			// ch は tch ではなく cch にする（ワープロ式。打つときと同じ）
			if (!VOWELS.has(r[0]) && r[0] !== 'n') out += r[0].repeat(sokuon);
			sokuon = 0;
		}
		out += r;
		prev = r;
	};

	for (let i = 0; i < chars.length; i++) {
		const c = chars[i];
		const pair = c + (chars[i + 1] ?? '');
		if (COMBO[pair]) {
			push(COMBO[pair]);
			i++;
		} else if (c === 'っ' || c === 'ッ') {
			sokuon++;
		} else if (BASE[c]) {
			push(BASE[c]);
		} else if (c === 'ー') {
			// 伸ばす音は、直前の母音を重ねる（前が母音でなければ取り除く）
			const v = out.at(-1);
			if (v && VOWELS.has(v)) out += v;
		} else if (c === 'ゝ' || c === 'ゞ') {
			if (prev) push(prev);
		} else if (/^[a-zA-Z0-9_-]$/.test(c)) {
			sokuon = 0;
			out += c;
			prev = '';
		} else if (/[\p{L}\p{N}]/u.test(c)) {
			// 漢字・ハングル・アクセント付きの字など、ローマ字にできない字
			return null;
		} else {
			// 記号・絵文字・空白は取り除く
			sokuon = 0;
		}
	}
	return out || null;
}
