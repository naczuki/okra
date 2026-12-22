// カレンダーの予定（NIP-52）。日付だけの予定（kind:31922）と時刻つきの予定（kind:31923）を、引用カードで見せるために読む。
// 時刻は見ている人の端末の時間帯で出す。予定の時間帯（start_tzid）が違えば「現地」の時刻も添える
import type { NostrEvent } from './types';
import { firstTag } from './tags';
import { t } from '../i18n';

export const CALENDAR_DATE_KIND = 31922;
export const CALENDAR_TIME_KIND = 31923;

export function isCalendarKind(kind: number): boolean {
	return kind === CALENDAR_DATE_KIND || kind === CALENDAR_TIME_KIND;
}

/** ある日（暦の上の日付）。weekday は 0＝日曜 */
export interface CalendarDay {
	year: number;
	month: number;
	day: number;
	weekday: number;
}

export interface CalendarInfo {
	title: string;
	allDay: boolean;
	start: CalendarDay;
	/** 終わる日（始まる日と違うときだけ）。日付だけの予定は最後の日（end は含まないので1日前） */
	lastDay?: CalendarDay;
	/** 時刻つきの予定の始まり・終わりの時刻（「19:00」） */
	startTime?: string;
	endTime?: string;
	/** 予定の時間帯での始まり（見ている人と違うときだけ）。「中央ヨーロッパ時間」と「12月23日（水）20:00」 */
	local?: { zone: string; text: string };
	location?: string;
	status?: 'past' | 'ongoing';
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function dayFromYmd(y: number, m: number, d: number): CalendarDay {
	return { year: y, month: m, day: d, weekday: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
}

/** "YYYY-MM-DD" を日に。ありえない日付（2月30日など）は undefined */
function parseDate(s: string | undefined): CalendarDay | undefined {
	const m = s ? DATE_RE.exec(s.trim()) : null;
	if (!m) return undefined;
	const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
	const date = new Date(Date.UTC(y, mo - 1, d));
	if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return undefined;
	return dayFromYmd(y, mo, d);
}

const dayKey = (d: CalendarDay) => d.year * 10000 + d.month * 100 + d.day;

function addDays(d: CalendarDay, n: number): CalendarDay {
	const date = new Date(Date.UTC(d.year, d.month - 1, d.day + n));
	return dayFromYmd(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

/** 使える時間帯か（IANA の名前）。使えなければ undefined */
function validZone(tz: string | undefined): string | undefined {
	if (!tz) return undefined;
	try {
		new Intl.DateTimeFormat('en-US', { timeZone: tz });
		return tz;
	} catch {
		return undefined;
	}
}

/** Date で表せるいちばん先の時刻（秒）。これを超える値を渡すと Intl が例外を投げる */
const MAX_SEC = 8.64e12;

/** start・end（秒）。数字だけで、Date で表せるもの。だめなら undefined */
function parseSec(raw: string | undefined): number | undefined {
	const s = raw?.trim() ?? '';
	const n = /^\d+$/.test(s) ? Number(s) : NaN;
	return n <= MAX_SEC ? n : undefined;
}

/** ある時刻（秒）の、その時間帯での日と「19:00」 */
function at(sec: number, timeZone: string | undefined): { day: CalendarDay; time: string } {
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone,
		year: 'numeric',
		month: 'numeric',
		day: 'numeric',
		hour: 'numeric',
		minute: '2-digit',
		hourCycle: 'h23'
	}).formatToParts(new Date(sec * 1000));
	const n = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
	return {
		day: dayFromYmd(n('year'), n('month'), n('day')),
		time: `${n('hour')}:${String(n('minute')).padStart(2, '0')}`
	};
}

function zoneName(tz: string): string {
	try {
		return (
			new Intl.DateTimeFormat('ja-JP', { timeZone: tz, timeZoneName: 'longGeneric' })
				.formatToParts(new Date())
				.find((p) => p.type === 'timeZoneName')?.value ?? tz
		);
	} catch {
		return tz;
	}
}

const oneLine = (s: string | undefined) => s?.replace(/\s+/g, ' ').trim() || undefined;

/**
 * カレンダーの予定を読む。始まり（start）が読めなければ undefined（ふつうの出し方に任せる）。
 * now は今の時刻（秒）、timeZone は見ている人の時間帯（テスト用。ふだんは端末の時間帯）
 */
export function parseCalendar(event: NostrEvent, now: number, timeZone?: string): CalendarInfo | undefined {
	if (!isCalendarKind(event.kind)) return undefined;
	const title = oneLine(firstTag(event, 'title')?.[1]) ?? oneLine(firstTag(event, 'name')?.[1]) ?? t.common.unnamed;
	const location = oneLine(event.tags.find((x) => x[0] === 'location' && x[1]?.trim())?.[1]);
	const startRaw = firstTag(event, 'start')?.[1];
	const endRaw = firstTag(event, 'end')?.[1];
	const today = at(now, timeZone).day;

	if (event.kind === CALENDAR_DATE_KIND) {
		const start = parseDate(startRaw);
		if (!start) return undefined;
		const end = parseDate(endRaw);
		// end はその日を含まない。start より後のときだけ使う
		const last = end && dayKey(end) > dayKey(start) ? addDays(end, -1) : start;
		const status =
			dayKey(today) > dayKey(last) ? 'past' : dayKey(today) >= dayKey(start) ? 'ongoing' : undefined;
		return {
			title,
			allDay: true,
			start,
			lastDay: dayKey(last) !== dayKey(start) ? last : undefined,
			location,
			status
		};
	}

	const startSec = parseSec(startRaw);
	if (startSec === undefined) return undefined;
	const endRead = parseSec(endRaw);
	const endSec = endRead !== undefined && endRead > startSec ? endRead : undefined;
	const s = at(startSec, timeZone);
	const e = endSec !== undefined ? at(endSec, timeZone) : undefined;
	let status: CalendarInfo['status'];
	if (endSec !== undefined) status = now >= endSec ? 'past' : now >= startSec ? 'ongoing' : undefined;
	// 終わりが無い予定は、始まった日が過ぎたら終了（始まった瞬間に「終了」にはしない）
	else status = dayKey(today) > dayKey(s.day) ? 'past' : undefined;

	let local: CalendarInfo['local'];
	const tz = validZone(firstTag(event, 'start_tzid')?.[1]?.trim());
	if (tz) {
		const l = at(startSec, tz);
		if (dayKey(l.day) !== dayKey(s.day) || l.time !== s.time) {
			local = { zone: zoneName(tz), text: `${formatDay(l.day, today)}${l.time}` };
		}
	}
	return {
		title,
		allDay: false,
		start: s.day,
		lastDay: e && dayKey(e.day) !== dayKey(s.day) ? e.day : undefined,
		startTime: s.time,
		endTime: e?.time,
		local,
		location,
		status
	};
}

/** 「12月26日（土）」。今年でなければ年も付ける */
export function formatDay(d: CalendarDay, today: CalendarDay): string {
	return t.embed.calDay(d.year === today.year ? undefined : d.year, d.month, d.day, t.embed.calWeekdays[d.weekday]);
}

/** 日時をぜんぶ書いたもの（「12月26日（土）19:00〜22:00」「12月29日（火）〜1月3日（日）」） */
export function formatWhen(info: CalendarInfo, today: CalendarDay): string {
	const start = formatDay(info.start, today);
	if (info.allDay) return info.lastDay ? t.embed.calRange(start, formatDay(info.lastDay, today)) : start;
	const from = `${start}${info.startTime}`;
	if (!info.endTime) return from;
	return t.embed.calRange(from, `${info.lastDay ? formatDay(info.lastDay, today) : ''}${info.endTime}`);
}

/**
 * 日めくりの札の横に出す短い日時。札に日付があるので、1日のうちの予定は時刻だけ（「19:00〜22:00」「終日」）。
 * 何日かにまたがる・今年でない予定は日付から書く
 */
export function formatWhenShort(info: CalendarInfo, today: CalendarDay): string {
	if (info.lastDay || info.start.year !== today.year) return formatWhen(info, today);
	if (info.allDay) return t.embed.calAllDay;
	return info.endTime ? t.embed.calRange(info.startTime!, info.endTime) : info.startTime!;
}

/** 今日（見ている人の時間帯） */
export function todayOf(now: number, timeZone?: string): CalendarDay {
	return at(now, timeZone).day;
}
