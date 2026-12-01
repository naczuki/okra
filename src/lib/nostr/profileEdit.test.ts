// プロフィール編集：入力欄と kind:0 の JSON の行き来
import { describe, expect, it } from 'vitest';
import { applyProfileForm, birthdayError, birthdayOfForm, changedFields, formOf, profileJson } from './profileEdit';

const base = {
	name: 'natsuki',
	displayName: 'なつき(古い)',
	about: 'こんにちは',
	picture: 'https://img.test/a.png',
	lud16: 'natsuki@getalby.example',
	birthday: { month: 3, day: 14 },
	bot: false,
	custom: 'ほかのクライアントの項目'
};

describe('profileJson', () => {
	it('オブジェクトでなければ空', () => {
		expect(profileJson('[1]')).toEqual({});
		expect(profileJson('壊れた')).toEqual({});
		expect(profileJson(undefined)).toEqual({});
		expect(profileJson('{"name":"a"}')).toEqual({ name: 'a' });
	});
});

describe('formOf', () => {
	it('kind:0 から入力欄を作る（displayName も読む）', () => {
		const f = formOf(base);
		expect(f.display_name).toBe('なつき(古い)');
		expect(f.birthMonth).toBe('3');
		expect(f.birthYear).toBe('');
		expect(f.website).toBe('');
	});
});

describe('changedFields / applyProfileForm', () => {
	it('変えた項目だけを最新版に書き、ほかの項目は残す', () => {
		const initial = formOf(base);
		const edited = { ...initial, about: 'よろしく\n二行目', website: ' okra.example ' };
		const changed = changedFields(initial, edited);
		expect(changed).toEqual(['about', 'website']);
		// 編集中にほかのクライアントで picture が変わっていても、そちらを残す
		const latest = { ...base, picture: 'https://img.test/new.png' };
		const out = applyProfileForm(latest, edited, changed);
		expect(out).toEqual({ ...latest, about: 'よろしく\n二行目', website: 'okra.example' });
	});

	it('空にした項目は消し、表示名を変えたら displayName も消す', () => {
		const initial = formOf(base);
		const edited = { ...initial, lud16: '  ', display_name: 'なつき' };
		const out = applyProfileForm(base, edited, changedFields(initial, edited));
		expect(out.lud16).toBeUndefined();
		expect(out.display_name).toBe('なつき');
		expect(out.displayName).toBeUndefined();
		expect(out.custom).toBe('ほかのクライアントの項目');
	});

	it('誕生日：年を足す・全部消す', () => {
		const initial = formOf(base);
		const withYear = { ...initial, birthYear: '2000' };
		expect(changedFields(initial, withYear)).toEqual(['birthday']);
		expect(applyProfileForm(base, withYear, ['birthday']).birthday).toEqual({ year: 2000, month: 3, day: 14 });
		const cleared = { ...initial, birthMonth: '', birthDay: '' };
		expect('birthday' in applyProfileForm(base, cleared, ['birthday'])).toBe(false);
	});

	it('何も変えなければ何も変わらない', () => {
		const f = formOf(base);
		expect(changedFields(f, { ...f })).toEqual([]);
	});
});

describe('birthdayOfForm / birthdayError', () => {
	it('空欄は書かず、範囲外はまちがい', () => {
		expect(birthdayOfForm({ birthYear: '', birthMonth: '12', birthDay: '1' })).toEqual({ month: 12, day: 1 });
		expect(birthdayOfForm({ birthYear: '', birthMonth: '', birthDay: '' })).toBeUndefined();
		expect(birthdayError({ birthYear: '', birthMonth: '13', birthDay: '' })).toContain('月');
		expect(birthdayError({ birthYear: 'abc', birthMonth: '', birthDay: '' })).toContain('年');
		expect(birthdayError({ birthYear: '2000', birthMonth: '2', birthDay: '30' })).toBeUndefined();
	});
});
