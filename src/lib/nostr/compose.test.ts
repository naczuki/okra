import { describe, expect, it } from 'vitest';
import {
	extractMentions,
	composeContent,
	arrangeContent,
	shiftPlacements,
	composeOutput,
	contentWarningTags,
	emojiAlias,
	emojiQueryAt,
	emojiTags,
	extractQuoteRefs,
	pasteQuoteRefs,
	pastedWithQuoteRefs,
	takeTypedQuoteRefs,
	hashtagsOf,
	hashtagTags,
	imetaTag,
	insertEmojiText,
	insertMentionText,
	applyMentions,
	hasMentions,
	mentionAlias,
	mentionLabel,
	mentionQueryAt,
	searchMentions,
	previewTokens,
	type MentionCandidate,
	resolveEmojis,
	searchEmojis,
	toHalfWidth,
	usableEmojis,
	type ComposerEmoji
} from './compose';
import * as nip19 from 'nostr-tools/nip19';
import { buildPost } from './post';

const A = 'a'.repeat(64);
const ID1 = '1'.repeat(64);
const empty = { reply: null, quotes: [], channel: null };

describe('hashtagsOf / hashtagTags', () => {
	it('行頭か空白（全角スペース・改行を含む）のあとの # だけをハッシュタグにする', () => {
		expect(hashtagsOf('#a b #c\n#d　#e')).toEqual(['a', 'c', 'd', 'e']);
		expect(hashtagsOf('x#a https://x.test/#frag ##b')).toEqual([]);
	});

	it('# の次の空白・# ・句読点・記号までがタグ。日本語も使える', () => {
		expect(hashtagsOf('今日の #ごはん、おいしい #foo#bar')).toEqual(['ごはん', 'foo']);
	});

	it('表示と同じ切り方（#nostr! は nostr、「#かっこ」もタグ）', () => {
		expect(hashtagsOf('#nostr! 「#かっこ」 #C++ #テレビ実況・NHK')).toEqual(['nostr', 'かっこ', 'C', 'テレビ実況・NHK']);
		expect(hashtagTags('#Nostr、#okra。')).toEqual([
			['t', 'nostr'],
			['t', 'okra']
		]);
	});

	it('t タグは小文字。大文字小文字だけ違うものは1つ', () => {
		expect(hashtagTags('#Nostr #nostr #Okra')).toEqual([
			['t', 'nostr'],
			['t', 'okra']
		]);
	});
});

describe('contentWarningTags', () => {
	it('CW がオフで #nsfw も無ければ付けない', () => {
		expect(contentWarningTags([], { enabled: false, reason: 'x' })).toEqual([]);
	});

	it('CW をオンにしたら content-warning（理由つき）と t の nsfw', () => {
		expect(contentWarningTags([['t', 'a']], { enabled: true, reason: ' ネタバレ ' })).toEqual([
			['content-warning', 'ネタバレ'],
			['t', 'nsfw']
		]);
		expect(contentWarningTags([], { enabled: true, reason: '  ' })).toEqual([['content-warning'], ['t', 'nsfw']]);
	});

	it('#nsfw があれば CW がオフでも content-warning を付け、nsfw は重ねない', () => {
		expect(contentWarningTags([['t', 'nsfw']], { enabled: false, reason: '' })).toEqual([['content-warning']]);
		expect(contentWarningTags([['t', 'nsfw']], { enabled: true, reason: 'r' })).toEqual([['content-warning', 'r']]);
	});
});

describe('imetaTag', () => {
	it('url のあと、m・x・ox・size・dim・blurhash・alt の順。空のものは入れない', () => {
		expect(
			imetaTag({
				url: 'https://x.test/a.webp',
				alt: 'alt text',
				dim: '10x20',
				size: '123',
				ox: 'o'.repeat(64),
				x: '',
				m: 'image/webp'
			})
		).toEqual([
			'imeta',
			'url https://x.test/a.webp',
			'm image/webp',
			`ox ${'o'.repeat(64)}`,
			'size 123',
			'dim 10x20',
			'alt alt text'
		]);
	});
});

describe('composeContent', () => {
	it('添付の URL は本文のあとに1行ずつ。本文の末尾の空白・改行は落とす', () => {
		expect(composeContent('こんにちは\n\n', ['https://x.test/a', 'https://x.test/b'])).toBe(
			'こんにちは\nhttps://x.test/a\nhttps://x.test/b'
		);
		expect(composeContent('  ', ['https://x.test/a'])).toBe('https://x.test/a');
		expect(composeContent('  字下げ', [])).toBe('  字下げ');
	});
});

describe('composeOutput', () => {
	it('タグは t → content-warning → imeta の順。buildPost でそのまま送るイベントになる', () => {
		const output = composeOutput({
			text: '見て #Photo',
			media: [{ url: 'https://x.test/a.webp', m: 'image/webp', size: '100', dim: '1x1' }],
			contentWarning: { enabled: true, reason: '' },
			context: empty
		});
		expect(output.content).toBe('見て #Photo\nhttps://x.test/a.webp');
		expect(output.tags).toEqual([
			['t', 'photo'],
			['content-warning'],
			['t', 'nsfw'],
			['imeta', 'url https://x.test/a.webp', 'm image/webp', 'size 100', 'dim 1x1']
		]);
		expect(buildPost(output)).toEqual({ kind: 1, content: output.content, tags: output.tags });
	});

	it('返信の文脈は buildPost が e/p タグにする', () => {
		const output = composeOutput({
			text: 'へんじ',
			media: [],
			contentWarning: { enabled: false, reason: '' },
			context: { ...empty, reply: { eventId: ID1, relayHints: [], authorPubkey: A } }
		});
		const target = { id: ID1, pubkey: A, created_at: 0, kind: 1, tags: [], content: '', sig: '' };
		expect(buildPost(output, { replyTarget: target }).tags).toEqual([
			['e', ID1, '', 'root', A],
			['p', A]
		]);
	});
});

const WAVE: ComposerEmoji = { shortcode: 'wave', url: 'https://x.test/wave.png' };
const WAVE_SET: ComposerEmoji = { shortcode: 'wave', url: 'https://y.test/wave.webp', address: `30030:${A}:set` };
const OK: ComposerEmoji = { shortcode: 'ok_hand', url: 'https://x.test/ok.png' };

describe('カスタム絵文字', () => {
	it('使えるのはショートコード（文字・数字・_ + -、64文字まで）と http(s) の URL が正しいものだけ', () => {
		expect(
			usableEmojis([
				WAVE,
				{ shortcode: 'わーい', url: 'https://x.test/a.png' },
				{ shortcode: 'bad space', url: 'https://x.test/a.png' },
				{ shortcode: 'x', url: 'javascript:alert(1)' },
				{ shortcode: 'y'.repeat(65), url: 'https://x.test/a.png' }
			]).map((e) => e.shortcode)
		).toEqual(['wave', 'わーい']);
	});

	it('同じ名前で違う絵文字がもう本文にあれば _2・_3 を付ける（同じ絵文字・本文から消えた名前はそのまま使う）', () => {
		expect(emojiAlias(WAVE, {}, '')).toBe('wave');
		expect(emojiAlias(WAVE, { wave: WAVE }, ':wave:')).toBe('wave');
		expect(emojiAlias(WAVE_SET, { wave: WAVE }, 'a :wave:')).toBe('wave_2');
		expect(emojiAlias(WAVE_SET, { wave: WAVE, wave_2: OK }, ':wave: :wave_2:')).toBe('wave_3');
		expect(emojiAlias(WAVE_SET, { wave: WAVE }, '消した')).toBe('wave');
	});

	it('本文の :name: は、選んだもの → 自分の絵文字の順に探す。emoji タグは出てくる順で、セットのアドレスは4つ目', () => {
		const resolved = resolveEmojis(':ok_hand: と :wave_2: と :wave: :none: :ok_hand:', { wave_2: WAVE_SET }, [WAVE, OK]);
		expect([...resolved.keys()]).toEqual(['ok_hand', 'wave_2', 'wave']);
		expect(emojiTags(resolved)).toEqual([
			['emoji', 'ok_hand', 'https://x.test/ok.png'],
			['emoji', 'wave_2', 'https://y.test/wave.webp', `30030:${A}:set`],
			['emoji', 'wave', 'https://x.test/wave.png']
		]);
	});

	it('プレビューは絵文字になるところだけ分ける', () => {
		const resolved = resolveEmojis('a:wave:b:none:', {}, [WAVE]);
		expect(previewTokens('a:wave:b:none:', resolved)).toEqual([
			{ type: 'text', text: 'a' },
			{ type: 'emoji', name: 'wave', emoji: WAVE },
			{ type: 'text', text: 'b:none:' }
		]);
	});

	it('入力中の :xx を見つける（:: ・ /: ・ URL の中では出さない。完成した絵文字のすぐあとは出す）', () => {
		expect(emojiQueryAt('こんにちは :wa', 10)).toEqual({ start: 6, query: 'wa' });
		expect(emojiQueryAt(':wa', 3)).toEqual({ start: 0, query: 'wa' });
		expect(emojiQueryAt(':wave::ok', 9)).toEqual({ start: 6, query: 'ok' });
		expect(emojiQueryAt('a::ok', 5)).toBeNull();
		expect(emojiQueryAt('https://x.test/:ok', 18)).toBeNull();
		expect(emojiQueryAt('see https://x.test:8080', 23)).toBeNull();
		expect(emojiQueryAt(':wave:', 6)).toBeNull();
		expect(emojiQueryAt(':', 1)).toBeNull();
		expect(emojiQueryAt(':わー', 3)).toEqual({ start: 0, query: 'わー' });
		// カーソルより後ろは見ない
		expect(emojiQueryAt(':wa rest', 3)).toEqual({ start: 0, query: 'wa' });
	});

	it('全角の「：」や英数字（日本語のキーボードの未確定の文字など）も半角と同じに扱う', () => {
		expect(emojiQueryAt('やあ：ｗａ', 5)).toEqual({ start: 2, query: 'wa' });
		expect(emojiQueryAt('やあ：wa', 5)).toEqual({ start: 2, query: 'wa' });
		expect(emojiQueryAt(':ｏｋ_', 4)).toEqual({ start: 0, query: 'ok_' });
		expect(emojiQueryAt('ｈｔｔｐｓ：／／ｘ', 10)).toBeNull();
	});

	it('候補は小文字の部分一致で、前方一致を先に。30件まで', () => {
		const list = [OK, { shortcode: 'Hand', url: 'https://x.test/h.png' }, WAVE];
		expect(searchEmojis(list, 'HAND').map((e) => e.shortcode)).toEqual(['Hand', 'ok_hand']);
		const many = Array.from({ length: 40 }, (_, i) => ({ shortcode: `e${i}`, url: 'https://x.test/e.png' }));
		expect(searchEmojis(many, 'e')).toHaveLength(30);
	});

	it('入力中の :xx を :name: に置き換え、カーソルはそのあと', () => {
		expect(insertEmojiText('やあ :wa です', 3, 6, 'wave')).toEqual({ text: 'やあ :wave: です', caret: 9 });
	});

	it('composeOutput：emoji タグは content-warning と imeta の間（eHagaki と同じ順）', () => {
		const output = composeOutput({
			text: 'やあ :wave_2: #Hi',
			media: [{ url: 'https://x.test/a.webp', m: 'image/webp' }],
			contentWarning: { enabled: true, reason: '' },
			context: empty,
			emojis: { wave_2: WAVE_SET },
			catalog: [WAVE]
		});
		expect(output.tags.map((t) => t[0])).toEqual(['t', 'content-warning', 't', 'emoji', 'imeta']);
		expect(output.tags[3]).toEqual(['emoji', 'wave_2', 'https://y.test/wave.webp', `30030:${A}:set`]);
	});
});

describe('toHalfWidth', () => {
	it('全角の英数字・記号を半角にし、長さは変えない', () => {
		const text = '：ｗａｖｅ＿１！かな';
		expect(toHalfWidth(text)).toBe(':wave_1!かな');
		expect(toHalfWidth(text)).toHaveLength(text.length);
	});
});

const B = 'b'.repeat(64);
const C = 'c'.repeat(64);

describe('メンション', () => {
	it('入力中の @xx を見つける（@ だけでもよい。メールアドレス・URL の中では出さない。全角の＠も）', () => {
		expect(mentionQueryAt('やあ @na', 6)).toEqual({ start: 3, query: 'na' });
		expect(mentionQueryAt('@', 1)).toEqual({ start: 0, query: '' });
		expect(mentionQueryAt('こんにちは@なつ', 8)).toEqual({ start: 5, query: 'なつ' });
		expect(mentionQueryAt('やあ＠ｎａ', 5)).toEqual({ start: 2, query: 'na' });
		expect(mentionQueryAt('mail me a@b', 11)).toBeNull();
		expect(mentionQueryAt('https://x.test/@na', 18)).toBeNull();
		expect(mentionQueryAt('@na me', 6)).toBeNull();
	});

	it('本文に書く名前：空白は1つ、@ は除く。空なら代わりの名前', () => {
		expect(mentionLabel('  なつき  @home\n', 'npub1x')).toBe('なつき home');
		expect(mentionLabel('@@', 'npub1x')).toBe('npub1x');
	});

	it('同じ名前の別の人がもう本文にいれば _2 を付ける（同じ人・本文から消えた名前はそのまま）', () => {
		expect(mentionAlias('なつき', A, {}, '')).toBe('なつき');
		expect(mentionAlias('なつき', A, { なつき: A }, '@なつき ')).toBe('なつき');
		expect(mentionAlias('なつき', B, { なつき: A }, 'やあ @なつき ')).toBe('なつき_2');
		expect(mentionAlias('なつき', B, { なつき: A }, '消した')).toBe('なつき');
	});

	it('@名前 を nostr:npub… にする。長い名前を先に見る・メールアドレスの中は替えない・英数字が続けば空白を入れる', () => {
		const npubA = nip19.npubEncode(A);
		const npubB = nip19.npubEncode(B);
		const chosen = { nat: A, natsuki: B };
		expect(applyMentions('@natsuki と @nat さん', chosen)).toBe(`nostr:${npubB} と nostr:${npubA} さん`);
		expect(applyMentions('x@nat', chosen)).toBe('x@nat');
		expect(applyMentions('@natです @natX', { nat: A })).toBe(`nostr:${npubA}です nostr:${npubA} X`);
		expect(hasMentions('なし', chosen)).toBe(false);
		expect(hasMentions('a @nat', chosen)).toBe(true);
	});

	it('入れると「@名前 」（すぐあとに空白。もともと空白があれば重ねない）', () => {
		expect(insertMentionText('やあ @na', 3, 6, 'なつき')).toEqual({ text: 'やあ @なつき ', caret: 8 });
		expect(insertMentionText('@na です', 0, 3, 'なつき')).toEqual({ text: '@なつき です', caret: 5 });
	});

	it('候補：表示名・名前の前方一致 → 部分一致 → nip05 の順、同じなら rank（リプライ先 → フォロー → ほか）の順', () => {
		const list: MentionCandidate[] = [
			{ pubkey: A, displayName: 'Ana', name: 'ana', nip05: '', rank: 2 },
			{ pubkey: B, displayName: 'Banana', name: '', nip05: '', rank: 1 },
			{ pubkey: C, displayName: 'Cat', name: '', nip05: 'anna@x.test', rank: 0 }
		];
		expect(searchMentions(list, 'an').map((c) => c.pubkey)).toEqual([A, B, C]);
		expect(searchMentions(list, '').map((c) => c.pubkey)).toEqual([C, B, A]);
		expect(searchMentions(list, nip19.npubEncode(B).slice(0, 12)).map((c) => c.pubkey)).toEqual([B]);
		expect(searchMentions(list, 'zzz')).toEqual([]);
	});

	it('プレビューはメンションと絵文字を分ける', () => {
		expect(previewTokens('@nat :wave:', resolveEmojis('@nat :wave:', {}, [WAVE]), { nat: A })).toEqual([
			{ type: 'mention', label: 'nat', pubkey: A },
			{ type: 'text', text: ' ' },
			{ type: 'emoji', name: 'wave', emoji: WAVE }
		]);
	});

	it('composeOutput：本文は nostr:npub… になり、buildPost で p タグが付く。名前の # はハッシュタグにしない', () => {
		const output = composeOutput({
			text: 'やあ @猫 #tag',
			media: [],
			contentWarning: { enabled: false, reason: '' },
			context: empty,
			mentions: { '猫': B, 'x #notag': C }
		});
		expect(output.content).toBe(`やあ nostr:${nip19.npubEncode(B)} #tag`);
		const params = buildPost(output);
		expect(params.tags).toEqual([['p', B], ['t', 'tag']]);
	});
});

describe('pasteQuoteRefs（貼り付けた文の中での引用の場所）', () => {
	const q1 = `nostr:${nip19.neventEncode({ id: ID1 })}`;
	const q2 = `nostr:${nip19.noteEncode('2'.repeat(64))}`;
	/** 貼り付けて、そのまま送ったときの本文 */
	const sent = (text: string, start: number, end: number, pasted: string) => {
		const r = pasteQuoteRefs(text, start, end, pasted)!;
		const uri = new Map([
			[ID1, 'Q1'],
			['2'.repeat(64), 'Q2']
		]);
		return arrangeContent(
			r.text,
			r.refs.map((ref, i) => ({ after: r.lines[i], ord: i, uri: uri.get(ref.id)! })),
			[]
		);
	};

	it('行のあいだの引用は元の場所に残る', () => {
		expect(sent('', 0, 0, `見出し\n\n3位\n選評\n${q1}\n\n2位\n選評\n${q2}\n\n総評\n#タグ`)).toBe(
			'見出し\n\n3位\n選評\nQ1\n\n2位\n選評\nQ2\n\n総評\n#タグ'
		);
		expect(sent('', 0, 0, `${q1}\n${q2}\nおわり`)).toBe('Q1\nQ2\nおわり');
	});

	it('書きかけの本文の途中に貼っても、前後の行とつながらず場所も合う', () => {
		expect(sent('前\nあと', 2, 2, `文\n${q1}\n`)).toBe('前\n文\nQ1\nあと');
		expect(sent('前', 1, 1, `\n${q1}\n文`)).toBe('前\nQ1\n文');
		// 行の途中に貼ったとき
		expect(sent('前', 1, 1, `の続き\n${q1}\n文`)).toBe('前の続き\nQ1\n文');
	});

	it('打って入った ID（takeTypedQuoteRefs）も、元の行のあいだの場所を返す', () => {
		const r = takeTypedQuoteRefs(`選評\n${q1}\n\n次\n${q2}\n`, 0);
		expect(r).toMatchObject({ text: '選評\n\n次\n', lines: [1, 2] });
	});

	it('ID が無ければ null。ID だけなら本文は変わらない', () => {
		expect(pasteQuoteRefs('a', 1, 1, 'b')).toBeNull();
		expect(pasteQuoteRefs('a\nb', 2, 2, q1)).toMatchObject({ text: 'a\nb', caret: 2, lines: [1] });
	});
});

describe('pastedWithQuoteRefs（paste が起きない貼り付けの見分け）', () => {
	const id = `nostr:${nip19.neventEncode({ id: ID1 })}`;
	it('ID と文がまとめて入ったときだけ true', () => {
		expect(pastedWithQuoteRefs('', `選評\n${id}\n次`)).toBe(true);
		expect(pastedWithQuoteRefs('前\nあと', `前\n選評\n${id}\n次\nあと`)).toBe(true);
		// ID だけ・1文字ずつ・ID の前に nostr: と打った・消した
		expect(pastedWithQuoteRefs('前', `前\n${id}\n`)).toBe(false);
		expect(pastedWithQuoteRefs(`前\n${id.slice(0, -1)}`, `前\n${id}`)).toBe(false);
		expect(pastedWithQuoteRefs(`前\n${id.slice(6)}`, `前\n${id}`)).toBe(false);
		expect(pastedWithQuoteRefs(`前\n${id}`, `${id}`)).toBe(false);
	});
});

describe('extractQuoteRefs（貼り付けた投稿の ID を引用欄へ）', () => {
	const ID2 = '2'.repeat(64);
	const nevent = nip19.neventEncode({ id: ID1, relays: ['wss://r.example', 'ws://insecure'], author: A });
	const note = nip19.noteEncode(ID2);

	it('nostr:nevent を取り出して本文から消す（リレーは wss だけ・作者つき）', () => {
		expect(extractQuoteRefs(`nostr:${nevent}`)).toEqual({
			text: '',
			refs: [{ id: ID1, relays: ['wss://r.example'], author: A }]
		});
	});

	it('nostr: なしの note・前後の文も扱い、空行を詰める。同じ ID は1つ', () => {
		const r = extractQuoteRefs(`見て\n${note}\n\n\nnostr:${nevent} \nnostr:${note}\nおわり`);
		expect(r.refs.map((x) => x.id)).toEqual([ID2, ID1]);
		expect(r.text).toBe('見て\n\nおわり');
	});

	it('URL の一部や壊れた ID はそのまま', () => {
		const url = `https://njump.me/${nevent}`;
		expect(extractQuoteRefs(url)).toEqual({ text: url, refs: [] });
		expect(extractQuoteRefs('nostr:nevent1zzzz')).toEqual({ text: 'nostr:nevent1zzzz', refs: [] });
	});

	it('JSON からコピーした本文（改行が \\n の2文字）でも、\\n のすぐあとの ID を取り出す', () => {
		const r = extractQuoteRefs(`たぶんね\\nnostr:${nevent}\\n${note}`);
		expect(r.refs.map((x) => x.id)).toEqual([ID1, ID2]);
		// \ のついていない英字のすぐあとは、今までどおり単語の途中として扱う
		expect(extractQuoteRefs(`abcnostr:${nevent}`).refs).toEqual([]);
	});

	it('naddr も取り出す（id はアドレス kind:公開鍵:d、作者は公開鍵）', () => {
		const naddr = nip19.naddrEncode({ kind: 30023, pubkey: A, identifier: 'okra', relays: ['wss://r.example'] });
		expect(extractQuoteRefs(`読んで\nnostr:${naddr}`)).toEqual({
			text: '読んで',
			refs: [
				{
					id: `30023:${A}:okra`,
					relays: ['wss://r.example'],
					author: A,
					address: { kind: 30023, pubkey: A, identifier: 'okra' }
				}
			]
		});
	});
});

describe('takeTypedQuoteRefs（本文に打った投稿の ID を引用欄へ）', () => {
	const naddr = nip19.naddrEncode({ kind: 30023, pubkey: A, identifier: 'okra' });
	const nevent = nip19.neventEncode({ id: ID1 });

	it('ID だけの行は行ごと消し、カーソルもずらす', () => {
		const text = `読んで\nnostr:${naddr}\nおわり`;
		const r = takeTypedQuoteRefs(text, text.length);
		expect(r.text).toBe('読んで\nおわり');
		expect(r.caret).toBe('読んで\nおわり'.length);
		expect(r.refs.map((x) => x.id)).toEqual([`30023:${A}:okra`]);
	});

	it('行の終わりの ID は前の空白も消す。文の途中の ID はあとの空白だけ', () => {
		expect(takeTypedQuoteRefs(`見て nostr:${nevent}`, 0).text).toBe('見て');
		expect(takeTypedQuoteRefs(`前 nostr:${nevent} 後`, 0).text).toBe('前 後');
	});

	it('nostr: が無いもの・打ちかけ・URL の中はそのまま', () => {
		for (const text of [naddr, 'nostr:naddr1qqqq', `https://njump.me/nostr:${naddr}`]) {
			expect(takeTypedQuoteRefs(text, 0)).toEqual({ text, caret: 0, refs: [], lines: [] });
		}
	});
});

describe('extractMentions（検索欄の @ユーザー）', () => {
	const a = 'a'.repeat(64);
	const b = 'b'.repeat(64);
	it('選んだ @名前 を除いて、そのユーザーを返す', () => {
		expect(extractMentions('オクラ @なつき 花', { なつき: a })).toEqual({ text: 'オクラ 花', pubkeys: [a] });
	});
	it('複数のユーザー・同じユーザーの重なり', () => {
		expect(extractMentions('@なつき @ゆず @なつき 夏', { なつき: a, ゆず: b })).toEqual({ text: '夏', pubkeys: [a, b] });
	});
	it('選んでいない @ やメールアドレスの @ はそのまま', () => {
		expect(extractMentions('x@なつき @だれか', { なつき: a })).toEqual({ text: 'x@なつき @だれか', pubkeys: [] });
	});
	it('消した @名前 は使わない', () => {
		expect(extractMentions('オクラ', { なつき: a })).toEqual({ text: 'オクラ', pubkeys: [] });
	});
});

describe('arrangeContent', () => {
	const text = 'きょうは川沿い\nそのあと山へ\n\n夕方の空';
	it('置いたものは、その行のすぐ下に1行ずつ。置いていない添付は最後', () => {
		expect(
			arrangeContent(
				text,
				[
					{ after: 2, ord: 1, uri: 'nostr:nevent1q' },
					{ after: 1, ord: 0, uri: 'https://x.test/a' }
				],
				['https://x.test/b']
			)
		).toBe('きょうは川沿い\nhttps://x.test/a\nそのあと山へ\nnostr:nevent1q\n\n夕方の空\nhttps://x.test/b');
	});
	it('先頭（0行目のあと）と、同じ場所に置いたものは ord の順', () => {
		expect(
			arrangeContent(
				'本文',
				[
					{ after: 0, ord: 2, uri: 'b' },
					{ after: 0, ord: 1, uri: 'a' }
				],
				[]
			)
		).toBe('a\nb\n本文');
	});
	it('行が減って場所が無いものは本文の最後（置いていない添付より前）', () => {
		expect(arrangeContent('1行\n', [{ after: 3, ord: 0, uri: 'a' }], ['b'])).toBe('1行\na\nb');
		expect(arrangeContent('', [{ after: 0, ord: 0, uri: 'a' }], ['b'])).toBe('a\nb');
	});
});

describe('shiftPlacements', () => {
	const p = { img: { after: 2, ord: 0 }, q: { after: 1, ord: 1 } };
	it('上に行を足すと、下の行のあいだに置いたものも一緒に下がる', () => {
		expect(shiftPlacements('a\nb\nc', 'x\na\nb\nc', p)).toEqual({ img: { after: 3, ord: 0 }, q: { after: 2, ord: 1 } });
	});
	it('行の途中を書き換えても、場所は変わらない', () => {
		expect(shiftPlacements('a\nb\nc', 'a\nbY\nc', p)).toEqual(p);
	});
	it('あいだで改行して行を増やすと、それより下のものだけ下がる', () => {
		expect(shiftPlacements('a\nb\nc', 'a\nb\nb2\nc', p)).toEqual({ img: { after: 3, ord: 0 }, q: { after: 1, ord: 1 } });
	});
	it('最後の行を消すと、その上に置いたものは場所が無くなる（最後に回る）', () => {
		expect(shiftPlacements('a\nb\nc', 'a\nb', p)).toEqual({ img: { after: 2, ord: 0 }, q: { after: 1, ord: 1 } });
		expect(arrangeContent('a\nb', [{ after: 2, ord: 0, uri: 'img' }], [])).toBe('a\nb\nimg');
	});
});
