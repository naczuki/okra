// プロフィール（kind:0）の編集：画面の入力欄と kind:0 の JSON の行き来（状態を持たない関数）。
// 保存するときは最新の kind:0 を読み直し、この画面で変えた項目だけをその上に書く
// （ほかのクライアントで変えた項目や、この画面に無い項目を消さないため）
import type { Birthday } from './types';
import { t } from '../i18n';

/** 画面の入力欄。誕生日は数字の文字列のまま持つ（空なら書かない） */
export interface ProfileForm {
	banner: string;
	picture: string;
	display_name: string;
	name: string;
	about: string;
	website: string;
	nip05: string;
	lud16: string;
	birthYear: string;
	birthMonth: string;
	birthDay: string;
}

/** 文字の項目（入力欄の名前と kind:0 の名前が同じもの） */
export const TEXT_FIELDS = ['banner', 'picture', 'display_name', 'name', 'about', 'website', 'nip05', 'lud16'] as const;
type TextField = (typeof TEXT_FIELDS)[number];

/** kind:0 の content を読む（読めない・オブジェクトでないときは空） */
export function profileJson(content: string | undefined): Record<string, unknown> {
	if (!content) return {};
	try {
		const v = JSON.parse(content) as unknown;
		return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
	} catch {
		return {};
	}
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? String(v) : '');

/** kind:0 の JSON から入力欄を作る（表示名は古い displayName も読む） */
export function formOf(json: Record<string, unknown>): ProfileForm {
	const b = json.birthday && typeof json.birthday === 'object' ? (json.birthday as Record<string, unknown>) : {};
	return {
		banner: str(json.banner),
		picture: str(json.picture),
		display_name: str(json.display_name) || str(json.displayName),
		name: str(json.name),
		about: str(json.about),
		website: str(json.website),
		nip05: str(json.nip05),
		lud16: str(json.lud16),
		birthYear: num(b.year),
		birthMonth: num(b.month),
		birthDay: num(b.day)
	};
}

/** 入力欄の誕生日を NIP-24 の形にする（空・数でないものは書かない。何も無ければ undefined） */
export function birthdayOfForm(f: Pick<ProfileForm, 'birthYear' | 'birthMonth' | 'birthDay'>): Birthday | undefined {
	const int = (s: string, min: number, max: number) => {
		const t = s.trim();
		if (!/^\d+$/.test(t)) return undefined;
		const n = Number(t);
		return n >= min && n <= max ? n : undefined;
	};
	const out: Birthday = {};
	const year = int(f.birthYear, 1, 9999);
	const month = int(f.birthMonth, 1, 12);
	const day = int(f.birthDay, 1, 31);
	if (year !== undefined) out.year = year;
	if (month !== undefined) out.month = month;
	if (day !== undefined) out.day = day;
	return Object.keys(out).length > 0 ? out : undefined;
}

/** 誕生日の入力のまちがい（無ければ undefined）。空欄は「書かない」なのでまちがいではない */
export function birthdayError(f: Pick<ProfileForm, 'birthYear' | 'birthMonth' | 'birthDay'>): string | undefined {
	const bad = (s: string, min: number, max: number) => {
		const t = s.trim();
		if (!t) return false;
		return !/^\d+$/.test(t) || Number(t) < min || Number(t) > max;
	};
	if (bad(f.birthYear, 1, 9999)) return t.errors.badYear;
	if (bad(f.birthMonth, 1, 12)) return t.errors.badMonth;
	if (bad(f.birthDay, 1, 31)) return t.errors.badDay;
	return undefined;
}

/** 変えた項目（文字の項目の名前と、誕生日なら 'birthday'） */
export type ChangedField = TextField | 'birthday';

/** 開いたときの入力と今の入力を比べて、変えた項目を返す */
export function changedFields(initial: ProfileForm, current: ProfileForm): ChangedField[] {
	const out: ChangedField[] = TEXT_FIELDS.filter((k) => initial[k] !== current[k]);
	if (JSON.stringify(birthdayOfForm(initial)) !== JSON.stringify(birthdayOfForm(current))) out.push('birthday');
	return out;
}

/**
 * 最新の kind:0 の JSON に、変えた項目だけを書いた JSON を返す。
 * 空にした項目は消す。表示名を変えたら古い displayName も消す（読むクライアントで食い違わないように）
 */
export function applyProfileForm(
	latest: Record<string, unknown>,
	form: ProfileForm,
	changed: ChangedField[]
): Record<string, unknown> {
	const out: Record<string, unknown> = { ...latest };
	for (const key of changed) {
		if (key === 'birthday') {
			const b = birthdayOfForm(form);
			if (b) out.birthday = b;
			else delete out.birthday;
			continue;
		}
		const value = key === 'about' ? form[key] : form[key].trim();
		if (value.trim()) out[key] = value;
		else delete out[key];
		if (key === 'display_name') delete out.displayName;
	}
	return out;
}
