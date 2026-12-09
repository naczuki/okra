import { afterEach, describe, expect, it } from 'vitest';
import { hashtagQueryAt, removeHashtagText, restoreHashtagText, insertHashtagText, normalizeHashtag, searchHashtags, withPinnedHashtags } from './compose';
import { clearHashtagsSeen, noteHashtagsSeen, trendingHashtags } from './hashtagTrend';
import type { NostrEvent } from './types';

describe('hashtagQueryAt', () => {
	it('行頭・空白のあとの # だけ拾う', () => {
		expect(hashtagQueryAt('#', 1)).toEqual({ start: 0, query: '' });
		expect(hashtagQueryAt('見てる #大河', 7)).toEqual({ start: 4, query: '大河' });
		expect(hashtagQueryAt('見てる　＃大河', 7)).toEqual({ start: 4, query: '大河' });
		expect(hashtagQueryAt('a#b', 3)).toBeNull();
		expect(hashtagQueryAt('https://x.com/#a', 16)).toBeNull();
		expect(hashtagQueryAt('#a b', 4)).toBeNull();
	});
});

describe('insertHashtagText', () => {
	it('#tag と空白を入れて、カーソルを空白のあとへ', () => {
		expect(insertHashtagText('見てる #大', 4, 6, '大河ドラマ')).toEqual({ text: '見てる #大河ドラマ ', caret: 11 });
		expect(insertHashtagText('#大 です', 0, 2, '大河')).toEqual({ text: '#大河 です', caret: 4 });
	});
});

describe('searchHashtags', () => {
	it('前方一致を先に、大文字小文字は区別せず、打ったものと同じものは出さない', () => {
		const list = [{ tag: 'NHK' }, { tag: '大河' }, { tag: 'nhk総合' }, { tag: 'あnhk' }];
		expect(searchHashtags(list, 'nh').map((c) => c.tag)).toEqual(['NHK', 'nhk総合', 'あnhk']);
		expect(searchHashtags(list, 'nhk').map((c) => c.tag)).toEqual(['nhk総合', 'あnhk']);
		expect(searchHashtags(list, '').length).toBe(4);
	});
});

describe('withPinnedHashtags', () => {
	it('本文の最後に改行して付ける。本文にあるものは付けない', () => {
		expect(withPinnedHashtags('家康つよい', ['大河ドラマ'])).toBe('家康つよい\n#大河ドラマ');
		expect(withPinnedHashtags('家康 #大河ドラマ\n', ['大河ドラマ', 'NHK'])).toBe('家康 #大河ドラマ\n#NHK');
		expect(withPinnedHashtags('#nhk です', ['NHK'])).toBe('#nhk です');
		expect(withPinnedHashtags('', ['a', 'b'])).toBe('#a #b');
		expect(withPinnedHashtags('x', [])).toBe('x');
	});
});

describe('normalizeHashtag', () => {
	it('# と前後の空白を取り、中に空白や # があれば使えない', () => {
		expect(normalizeHashtag(' #大河 ')).toBe('大河');
		expect(normalizeHashtag('＃ＮＨＫ')).toBe('NHK');
		expect(normalizeHashtag('a b')).toBeNull();
		expect(normalizeHashtag('#')).toBeNull();
	});
});

describe('trendingHashtags', () => {
	afterEach(() => clearHashtagsSeen());
	const ev = (id: string, at: number, ...tags: string[]): NostrEvent =>
		({ id, pubkey: 'p', kind: 1, created_at: at, content: '', sig: '', tags: tags.map((t) => ['t', t]) }) as NostrEvent;

	it('直近1時間に多い順（同じ投稿は1回）', () => {
		const now = 10_000;
		noteHashtagsSeen(ev('1', now - 10, '紅白', 'NHK'));
		noteHashtagsSeen(ev('2', now - 20, '紅白'));
		noteHashtagsSeen(ev('2', now - 20, '紅白'));
		noteHashtagsSeen(ev('3', now - 4000, '古い'));
		expect(trendingHashtags(now)).toEqual([
			{ tag: '紅白', count: 2 },
			{ tag: 'nhk', count: 1 }
		]);
	});
});

describe('removeHashtagText', () => {
	it('#tag と前の空白を消す。行頭なら後ろの空白、タグだけの行は行ごと', () => {
		expect(removeHashtagText('はじまった #NHK です', 'nhk')).toBe('はじまった です');
		expect(removeHashtagText('#大河 見てる', '大河')).toBe('見てる');
		expect(removeHashtagText('見てる\n#大河', '大河')).toBe('見てる');
		expect(removeHashtagText('#大河ドラマ #大河', '大河')).toBe('#大河ドラマ');
		expect(removeHashtagText('a\n\nb', 'x')).toBe('a\n\nb');
	});
});

describe('restoreHashtagText', () => {
	it('本文の最後に戻す。最後の行がタグだけなら同じ行に', () => {
		expect(restoreHashtagText('はじまった', '大河')).toBe('はじまった\n#大河 ');
		expect(restoreHashtagText('はじまった\n#NHK ', '大河')).toBe('はじまった\n#NHK #大河 ');
		expect(restoreHashtagText('', '大河')).toBe('#大河 ');
		expect(restoreHashtagText('見てる #大河', '大河')).toBe('見てる #大河');
	});
});
