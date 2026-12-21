import { describe, expect, it } from 'vitest';
import * as nip19 from 'nostr-tools/nip19';
import { emojify, groupImages, parseDim, hasMedia, hashtagColor, emojiLabel, mediaName, previewText, resolveTagRefs, tokenize, type Token } from './content';
import type { NostrEvent } from './types';

const ID = 'a'.repeat(64);
const PK = 'b'.repeat(64);

function ev(content: string, tags: string[][] = []): NostrEvent {
	return { id: ID, pubkey: PK, created_at: 0, kind: 1, tags, content, sig: '' };
}

const types = (tokens: Token[]) => tokens.map((t) => t.type);

describe('tokenize：URL', () => {
	it('拡張子で画像・動画・リンクを分ける', () => {
		const t = tokenize(ev('a https://x.test/a.png b https://x.test/v.mp4 c https://x.test/page'));
		expect(types(t)).toEqual(['text', 'image', 'text', 'video', 'text', 'link']);
	});

	it('拡張子で音声と分かる（mp3・m4a・wav・ogg・opus など）', () => {
		for (const ext of ['mp3', 'm4a', 'wav', 'ogg', 'oga', 'opus', 'aac', 'flac', 'MP3']) {
			const url = `https://x.test/a.${ext}`;
			expect(tokenize(ev(url))).toEqual([{ type: 'audio', url }]);
		}
	});

	it('拡張子が無くても imeta の m で音声と分かり、alt を説明として持つ', () => {
		const url = 'https://x.test/blob/abc';
		const t = tokenize(ev(url, [['imeta', `url ${url}`, 'm audio/mp4', 'alt 鳥の声']]));
		expect(t).toEqual([{ type: 'audio', url, alt: '鳥の声' }]);
	});

	it('imeta の m が動画なら .ogg でも動画（m が拡張子より先）', () => {
		const url = 'https://x.test/a.ogg';
		expect(types(tokenize(ev(url, [['imeta', `url ${url}`, 'm video/ogg']])))).toEqual(['video']);
	});

	it('拡張子が無くても imeta の m で画像と分かる', () => {
		const url = 'https://x.test/blob/abc';
		const t = tokenize(ev(url, [['imeta', `url ${url}`, 'm image/webp']]));
		expect(t).toEqual([{ type: 'image', url }]);
	});

	it('imeta の dim を画像の大きさとして持つ（読み込む前に枠を取る）。おかしな値は無いことにする', () => {
		const url = 'https://nostpic.com/media/abc/def.webp';
		const [tok] = tokenize(ev(url, [['imeta', `url ${url}`, 'm image/webp', 'dim 1024x537']]));
		expect(tok).toEqual({ type: 'image', url, dim: [1024, 537] });
		expect(parseDim('0x10')).toBeUndefined();
		expect(parseDim('abc')).toBeUndefined();
		expect(parseDim(' 640x480 ')).toEqual([640, 480]);
		expect(parseDim(undefined)).toBeUndefined();
	});

	it('imeta の alt（NIP-92）を画像・動画の説明として持つ。空の alt は無いのと同じ', () => {
		const a = 'https://x.test/a.png';
		const v = 'https://x.test/v.mp4';
		const b = 'https://x.test/b.png';
		const t = tokenize(
			ev(`${a} ${v} ${b}`, [
				['imeta', `url ${a}`, 'm image/png', 'alt 夕日の川'],
				['imeta', `url ${v}`, 'alt 猫が走る'],
				['imeta', `url ${b}`, 'alt  ']
			])
		);
		expect(t.filter((x) => x.type !== 'text')).toEqual([
			{ type: 'image', url: a, alt: '夕日の川' },
			{ type: 'video', url: v, alt: '猫が走る' },
			{ type: 'image', url: b }
		]);
	});

	it('文末の句読点や閉じかっこは URL に含めない', () => {
		const t = tokenize(ev('見て https://x.test/page。'));
		expect(t[1]).toEqual({ type: 'link', url: 'https://x.test/page' });
		expect(t[2]).toEqual({ type: 'text', text: '。' });
	});

	it('URL の中で対になっている閉じかっこは URL に含める', () => {
		const url = 'https://ja.wikipedia.org/wiki/Web_(%E3%82%A6%E3%82%A7%E3%83%96)';
		expect(tokenize(ev(`見て ${url}`))[1]).toEqual({ type: 'link', url });
		const t = tokenize(ev(`（${url}）。`));
		expect(t[1]).toEqual({ type: 'link', url });
		expect(t[2]).toEqual({ type: 'text', text: '）。' });
	});

	it('対になる開きかっこが無い閉じかっこは URL に含めない', () => {
		const t = tokenize(ev('(https://x.test/page)'));
		expect(t[1]).toEqual({ type: 'link', url: 'https://x.test/page' });
		expect(t[2]).toEqual({ type: 'text', text: ')' });
		const u = tokenize(ev('(https://x.test/a_(b)).'));
		expect(u[1]).toEqual({ type: 'link', url: 'https://x.test/a_(b)' });
		expect(u[2]).toEqual({ type: 'text', text: ').' });
	});

	it('日本語の括弧・句読点で URL を終わりにする（後ろに字が続いても）', () => {
		const t = tokenize(ev('「https://x.test/a」と言った'));
		expect(t[1]).toEqual({ type: 'link', url: 'https://x.test/a' });
		expect(t[2]).toEqual({ type: 'text', text: '」と言った' });
		for (const tail of ['』', '】', '！', '？', '…', '、続き', '。続き']) {
			expect(tokenize(ev(`https://x.test/a${tail}`))[0]).toEqual({ type: 'link', url: 'https://x.test/a' });
		}
	});

	it('末尾に残すのは文字・数字・= _ / + - # & ~ と対のある閉じかっこだけ（twitter-text と同じ考え方）', () => {
		for (const tail of [';', ':', '*', '!', '?', "'", '.', ',', '$', '@', '|', '%']) {
			expect(tokenize(ev(`https://x.test/a${tail}`))[0]).toEqual({ type: 'link', url: 'https://x.test/a' });
		}
		for (const url of ['https://x.test/a/', 'https://x.test/?q=a&b=c', 'https://x.test/a#top', 'https://x.test/~me', 'https://x.test/a-', 'https://x.test/a=']) {
			expect(tokenize(ev(url))[0]).toEqual({ type: 'link', url });
		}
	});

	it('URL の中で対になっている括弧（{ }・《》【】「」など）は URL に含める', () => {
		for (const url of [
			'https://x.test/a{b}',
			'https://zh.wikipedia.org/wiki/《BanG_Dream!》手游',
			'https://x.test/【告知】お知らせ',
			'https://x.test/「a」'
		]) {
			expect(tokenize(ev(`${url} を見て`))[0]).toEqual({ type: 'link', url });
		}
		const t = tokenize(ev('「https://x.test/a」と《https://x.test/b》'));
		expect(t[1]).toEqual({ type: 'link', url: 'https://x.test/a' });
		expect(t[3]).toEqual({ type: 'link', url: 'https://x.test/b' });
		expect(tokenize(ev('https://x.test/a}'))[0]).toEqual({ type: 'link', url: 'https://x.test/a' });
	});

	it('日本語の字そのものは URL に含める', () => {
		for (const url of ['https://ja.wikipedia.org/wiki/日本', 'https://ja.wikipedia.org/wiki/Web_(曖昧さ回避)']) {
			expect(tokenize(ev(`${url} を見て`))[0]).toEqual({ type: 'link', url });
		}
	});
});

describe('tokenize：nostr: と絵文字・ハッシュタグ', () => {
	it('npub はメンション、nevent は引用になる', () => {
		const npub = nip19.npubEncode(PK);
		const nevent = nip19.neventEncode({ id: ID, relays: ['wss://r.test'] });
		const t = tokenize(ev(`nostr:${npub} nostr:${nevent}`));
		expect(t[0]).toMatchObject({ type: 'nostr', pointer: { type: 'profile', pubkey: PK } });
		expect(t[2]).toMatchObject({
			type: 'nostr',
			pointer: { type: 'event', id: ID, relays: ['wss://r.test'] }
		});
	});

	it('引用のリレーヒントと作者を q タグから補う', () => {
		const note = nip19.noteEncode(ID);
		const t = tokenize(ev(`nostr:${note}`, [['q', ID, 'wss://q.test', PK]]));
		expect(t[0]).toMatchObject({
			type: 'nostr',
			pointer: { type: 'event', id: ID, relays: ['wss://q.test'], author: PK }
		});
	});

	it('emoji タグにある :shortcode: だけ絵文字にする', () => {
		const t = tokenize(ev(':ok: :ng:', [['emoji', 'ok', 'https://x.test/ok.png']]));
		expect(t[0]).toEqual({ type: 'emoji', shortcode: 'ok', url: 'https://x.test/ok.png' });
		expect(t[1]).toEqual({ type: 'text', text: ' :ng:' });
	});

	it('emoji タグの4つ目（絵文字セットのアドレス、NIP-30）も持たせる', () => {
		const set = `30030:${'b'.repeat(64)}:blobs`;
		const t = tokenize(ev(':ok:', [['emoji', 'ok', 'https://x.test/ok.png', set]]));
		expect(t[0]).toEqual({ type: 'emoji', shortcode: 'ok', url: 'https://x.test/ok.png', address: set });
		expect(emojify(':ok:', { ok: 'https://x.test/ok.png' }, { ok: set })[0]).toEqual({
			type: 'emoji',
			shortcode: 'ok',
			url: 'https://x.test/ok.png',
			address: set
		});
	});

	it('emoji タグの URL が http(s) でなければ絵文字にしない', () => {
		const t = tokenize(ev(':x:', [['emoji', 'x', 'javascript:alert(1)']]));
		expect(t).toEqual([{ type: 'text', text: ':x:' }]);
	});

	it('行頭・空白のあとの # をハッシュタグにする', () => {
		const t = tokenize(ev('#nostr と a#b'));
		expect(t[0]).toEqual({ type: 'hashtag', tag: 'nostr' });
		expect(types(t)).toEqual(['hashtag', 'text']);
	});

	it('ハッシュタグは句読点・記号の前で終わる（・〜ー と数字・絵文字は含める）', () => {
		expect(tokenize(ev('#ポケモン。今日'))[0]).toEqual({ type: 'hashtag', tag: 'ポケモン' });
		expect(types(tokenize(ev('#nostr、#okra')))).toEqual(['hashtag', 'text', 'hashtag']);
		for (const [text, tag] of [
			['#ポケモン！', 'ポケモン'],
			['#ポケモン」', 'ポケモン'],
			['#C++', 'C'],
			['#テレビ実況・NHK', 'テレビ実況・NHK'],
			['#あ〜ー', 'あ〜ー'],
			['#123', '123'],
			['#絵文字🍣', '絵文字🍣']
		]) {
			expect(tokenize(ev(text))[0]).toEqual({ type: 'hashtag', tag });
		}
	});

	it('開きかっこ・句読点のすぐ後ろの # もハッシュタグにする（英数字・かなの後ろはしない）', () => {
		expect(tokenize(ev('「#かっこ」'))[1]).toEqual({ type: 'hashtag', tag: 'かっこ' });
		expect(tokenize(ev('(#paren)'))[1]).toEqual({ type: 'hashtag', tag: 'paren' });
		expect(tokenize(ev('見た、#tag'))[1]).toEqual({ type: 'hashtag', tag: 'tag' });
		expect(types(tokenize(ev('これ#タグ abc#tag')))).toEqual(['text']);
	});
});

describe('resolveTagRefs（NIP-08 の #[N]）', () => {
	it('e タグは nevent、p タグは npub に直し、それ以外は消す', () => {
		const out = resolveTagRefs('#[0] #[1] #[2] #[9]', [
			['e', ID, 'wss://r.test'],
			['p', PK],
			['t', 'tag']
		]);
		const [e, p, t, missing] = out.split(' ');
		expect(nip19.decode(e.replace('nostr:', ''))).toMatchObject({
			type: 'nevent',
			data: { id: ID, relays: ['wss://r.test'] }
		});
		expect(p).toBe(`nostr:${nip19.npubEncode(PK)}`);
		expect(t).toBe('');
		expect(missing).toBe('');
	});
});

describe('emojify', () => {
	it('名前の中の :shortcode: を絵文字にする', () => {
		expect(emojify('a :x: b', { x: 'https://x.test/x.png' })).toEqual([
			{ type: 'text', text: 'a ' },
			{ type: 'emoji', shortcode: 'x', url: 'https://x.test/x.png' },
			{ type: 'text', text: ' b' }
		]);
	});
});

describe('hashtagColor', () => {
	it('#RRGGBB のハッシュタグは色を返す（大文字・小文字どちらも）', () => {
		const t = tokenize(ev('きょうの色 #ff8800 と #00FFaa'));
		const tags = t.flatMap((x) => (x.type === 'hashtag' ? [x.tag] : []));
		expect(tags).toEqual(['ff8800', '00FFaa']);
		expect(tags.map(hashtagColor)).toEqual(['#ff8800', '#00FFaa']);
	});
	it('6桁の16進以外は色とみなさない', () => {
		for (const tag of ['fff', 'ff880080', 'gg0000', 'ff8800の色', 'nostr', '']) {
			expect(hashtagColor(tag)).toBeUndefined();
		}
	});
});

describe('hasMedia：プロフィールの「メディア」タブに出すか', () => {
	it('本文に画像か動画の URL があれば出す', () => {
		expect(hasMedia(ev('写真 https://x.test/a.jpg'))).toBe(true);
		expect(hasMedia(ev('https://x.test/v.webm'))).toBe(true);
	});

	it('音声の URL も出す', () => {
		expect(hasMedia(ev('録音 https://x.test/a.m4a'))).toBe(true);
	});

	it('拡張子が無くても imeta の m で画像・動画と分かれば出す', () => {
		const url = 'https://x.test/blob/abc';
		expect(hasMedia(ev(url, [['imeta', `url ${url}`, 'm video/mp4']]))).toBe(true);
	});

	it('ふつうのリンク・カスタム絵文字・本文に無い imeta だけなら出さない', () => {
		expect(hasMedia(ev('https://x.test/page'))).toBe(false);
		expect(hasMedia(ev(':smile:', [['emoji', 'smile', 'https://x.test/smile.png']]))).toBe(false);
		expect(hasMedia(ev('文字だけ', [['imeta', 'url https://x.test/a.png', 'm image/png']]))).toBe(false);
	});
});

describe('previewText', () => {
	it('nostr: の参照を除き、改行と空白を1つにまとめる', () => {
		const nevent = nip19.neventEncode({ id: ID });
		expect(previewText(ev(`そうそう\n\nかつや\nてんや\n\nnostr:${nevent}`))).toBe('そうそう かつや てんや');
	});
	it('参照だけなら空', () => {
		expect(previewText(ev(`nostr:${nip19.noteEncode(ID)}`))).toBe('');
	});
});

describe('groupImages', () => {
	it('間が空白・改行だけの画像を1つにまとめ、間の空白は消す', () => {
		const parts = groupImages(tokenize(ev('見て\nhttps://x.test/a.png\nhttps://x.test/b.jpg https://x.test/c.webp\nすごい')));
		expect(parts).toEqual([
			{ type: 'text', text: '見て\n' },
			{ type: 'gallery', urls: ['https://x.test/a.png', 'https://x.test/b.jpg', 'https://x.test/c.webp'] },
			{ type: 'text', text: '\nすごい' }
		]);
	});
	it('間に文字がある画像は別のまとまり。1枚でもまとまりにする', () => {
		const parts = groupImages(tokenize(ev('https://x.test/a.png 1枚目\nhttps://x.test/b.png')));
		expect(parts).toEqual([
			{ type: 'gallery', urls: ['https://x.test/a.png'] },
			{ type: 'text', text: ' 1枚目\n' },
			{ type: 'gallery', urls: ['https://x.test/b.png'] }
		]);
	});
	it('動画・リンクはまとめない', () => {
		const parts = groupImages(tokenize(ev('https://x.test/a.png https://x.test/v.mp4 https://x.test/b.png')));
		expect(parts.map((p) => p.type)).toEqual(['gallery', 'text', 'video', 'text', 'gallery']);
	});
});

describe('mediaName', () => {
	it('説明が無いときは何枚目か。1つだけなら種類だけ', () => {
		expect(mediaName('image', 2, 3)).toBe('画像 2枚目（全3枚）');
		expect(mediaName('video', 1, 2)).toBe('動画 1本目（全2本）');
		expect(mediaName('image', 1, 1)).toBe('画像');
	});

	it('説明があればそれを使い、複数なら何枚目かを添える', () => {
		expect(mediaName('image', 1, 2, '夕日の川')).toBe('夕日の川（画像 1枚目、全2枚）');
		expect(mediaName('video', 1, 1, '猫が走る')).toBe('猫が走る');
	});
});

describe('emojiLabel', () => {
	it('コロンを外し、_ と - は空白にして「絵文字」を前に付ける', () => {
		expect(emojiLabel('kusa_wa')).toBe('絵文字 kusa wa');
		expect(emojiLabel('ok-hand')).toBe('絵文字 ok hand');
		expect(emojiLabel('草')).toBe('絵文字 草');
		expect(emojiLabel('__')).toBe('絵文字 __');
	});
});

describe('tokenize（画像・動画の投稿）', () => {
	it('kind:20 は imeta の画像を本文の後ろに足す', () => {
		const e = { ...ev('夕焼けきれい', [['imeta', 'url https://example.com/a.jpg', 'm image/jpeg', 'alt 夕焼け']]), kind: 20 };
		expect(tokenize(e)).toEqual([
			{ type: 'text', text: '夕焼けきれい' },
			{ type: 'text', text: '\n' },
			{ type: 'image', url: 'https://example.com/a.jpg', alt: '夕焼け' }
		]);
	});
	it('本文にもある画像は重ねない', () => {
		const e = { ...ev('https://example.com/a.jpg', [['imeta', 'url https://example.com/a.jpg', 'm image/jpeg']]), kind: 20 };
		expect(tokenize(e).filter((t) => t.type === 'image')).toHaveLength(1);
	});
	it('ふつうの投稿の imeta は足さない', () => {
		expect(tokenize(ev('あ', [['imeta', 'url https://example.com/a.jpg', 'm image/jpeg']]))).toEqual([{ type: 'text', text: 'あ' }]);
	});
});

describe('動画のサムネイル', () => {
	it('imeta の image を動画のサムネイル（poster）として持つ。http(s) でないものは持たない', () => {
		const v = 'https://video.example/a.mp4';
		const [tok] = tokenize(ev(v, [['imeta', `url ${v}`, 'm video/mp4', 'image https://video.example/a.jpg']]));
		expect(tok).toEqual({ type: 'video', url: v, poster: 'https://video.example/a.jpg' });
		const [bad] = tokenize(ev(v, [['imeta', `url ${v}`, 'image javascript:alert(1)']]));
		expect(bad).toEqual({ type: 'video', url: v });
	});
});
