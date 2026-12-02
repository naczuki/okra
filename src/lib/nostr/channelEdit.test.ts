import { describe, expect, it } from 'vitest';
import {
	applyChannelForm,
	changedChannelFields,
	channelFormOf,
	channelUpdateTags,
	currentChannelJson,
	latestChannelUpdate
} from './channelEdit';
import type { NostrEvent } from './types';

const ID = 'a'.repeat(64);
const ME = 'b'.repeat(64);
const OTHER = 'c'.repeat(64);

function ev(p: Partial<NostrEvent>): NostrEvent {
	return { id: 'f'.repeat(64), pubkey: ME, created_at: 100, kind: 41, tags: [], content: '{}', sig: '', ...p } as NostrEvent;
}

const create = ev({
	id: ID,
	kind: 40,
	content: JSON.stringify({ name: '最初の名前', about: '説明', relays: ['wss://r.example'], extra: 1 })
});

describe('latestChannelUpdate', () => {
	it('作成者の、このチャンネルを指す一番新しい kind:41 を選ぶ', () => {
		const old = ev({ id: '1'.repeat(64), created_at: 200, tags: [['e', ID, '', 'root']] });
		const newer = ev({ id: '2'.repeat(64), created_at: 300, tags: [['e', ID]] });
		const byOther = ev({ id: '3'.repeat(64), pubkey: OTHER, created_at: 400, tags: [['e', ID, '', 'root']] });
		const otherChannel = ev({ id: '4'.repeat(64), created_at: 500, tags: [['e', 'd'.repeat(64), '', 'root']] });
		expect(latestChannelUpdate(create, [old, newer, byOther, otherChannel])?.id).toBe(newer.id);
	});
});

describe('保存する JSON', () => {
	const update = ev({ created_at: 200, content: JSON.stringify({ name: '新しい名前', picture: 'https://p.example/a.png' }), tags: [['e', ID, '', 'root'], ['t', 'okra']] });

	it('kind:40 の上に最新の kind:41 を重ね、変えた項目だけ書く。ほかの項目は残す', () => {
		const json = currentChannelJson(create, update);
		const initial = channelFormOf(json);
		expect(initial).toEqual({ name: '新しい名前', about: '説明', picture: 'https://p.example/a.png' });
		const form = { ...initial, about: '変えた説明\n2行目' };
		const out = applyChannelForm(json, form, changedChannelFields(initial, form));
		expect(out).toEqual({
			name: '新しい名前',
			about: '変えた説明\n2行目',
			picture: 'https://p.example/a.png',
			relays: ['wss://r.example'],
			extra: 1
		});
	});

	it('名前と画像は前後の空白を落とし、空にした画像は空文字で書く', () => {
		const json = currentChannelJson(create, update);
		const initial = channelFormOf(json);
		const form = { ...initial, name: '  名前 ', picture: '' };
		const out = applyChannelForm(json, form, changedChannelFields(initial, form));
		expect(out.name).toBe('名前');
		expect(out.picture).toBe('');
	});

	it('タグはチャンネルを指す e（root）と、前の kind:41 の e 以外のタグ', () => {
		expect(channelUpdateTags(ID, 'wss://r.example', update)).toEqual([
			['e', ID, 'wss://r.example', 'root'],
			['t', 'okra']
		]);
		expect(channelUpdateTags(ID, undefined)).toEqual([['e', ID, '', 'root']]);
	});
});
