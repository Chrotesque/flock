/**
 * Splits a pasted comma-separated list into tags.
 *
 * Case-insensitively de-duplicated, keeping the casing of the first occurrence:
 * YouTube matches tags case-insensitively, so "Arkham" and "arkham" would spend
 * the character budget twice to no effect. `existing` is what the field already
 * holds, so a paste never re-adds what is already there.
 */
export function parseTagList(raw: string, existing: string[] = []): string[] {
	const seen = new Set(existing.map((tag) => tag.toLowerCase()));
	const added: string[] = [];

	for (const piece of raw.split(',')) {
		const tag = piece.trim();
		if (!tag) continue;
		const key = tag.toLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		added.push(tag);
	}
	return added;
}

/**
 * Collapses several tag boxes into the one list a platform actually takes.
 *
 * Order follows `keys`, and de-duplication is case-insensitive across boxes as
 * well as within them — the same tag typed into Standard and into Shorts is one
 * tag to YouTube, and paying for it twice out of 500 characters is the kind of
 * waste that is invisible until an upload is rejected.
 */
export function mergeTagGroups(values: Record<string, unknown>, keys: string[]): string[] {
	const seen = new Set<string>();
	const merged: string[] = [];

	for (const key of keys) {
		const list = values[key];
		if (!Array.isArray(list)) continue;
		for (const entry of list) {
			if (typeof entry !== 'string') continue;
			const tag = entry.trim();
			if (!tag) continue;
			const dedupe = tag.toLowerCase();
			if (seen.has(dedupe)) continue;
			seen.add(dedupe);
			merged.push(tag);
		}
	}
	return merged;
}

/**
 * How many characters a tag list costs against YouTube's 500-character budget.
 *
 * Not simply the sum of the tags: the API counts a tag containing a space as
 * though it were wrapped in quotation marks, and those quotes count — so
 * "Foo Baz" is nine characters where "Foo-Baz" is seven. The commas between
 * entries count too. Getting this wrong means an upload rejected at the last
 * step for a list that looked comfortably short.
 */
export function tagListLength(tags: string[]): number {
	if (tags.length === 0) return 0;
	const body = tags.reduce((total, tag) => total + tag.length + (tag.includes(' ') ? 2 : 0), 0);
	return body + (tags.length - 1);
}

/**
 * The first line of a block of text, trimmed.
 *
 * Used where a caption has to stand in for a title — the caption-only platforms
 * have nothing else to label a row with.
 */
export function firstLine(value: string): string {
	const end = value.indexOf('\n');
	return (end === -1 ? value : value.slice(0, end)).trim();
}

export function formatBytes(bytes: number): string {
	if (!bytes) return '0 B';
	const units = ['B', 'KB', 'MB', 'GB', 'TB'];
	const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
	const value = bytes / 1024 ** exp;
	return `${value.toFixed(value >= 10 || exp === 0 ? 0 : 1)} ${units[exp]}`;
}

/**
 * A count shortened from 1,000 up: 1k, 1.2k, 85.8k, 102k, 1.2m — one decimal
 * below 100 of the unit and none from there, cut rather than rounded so it
 * never claims more than there is (1,999 is 1.9k), the decimal mark the
 * browser's. Under 1,000 the number itself. A negative count keeps its sign.
 */
export function shortCount(n: number, locale?: string): string {
	const abs = Math.abs(n);
	const sign = n < 0 ? '-' : '';
	if (abs < 1000) return sign + new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(Math.trunc(abs));
	// Whole tenths first (an exact division of the count), so 4,600 cannot come out 4.5k.
	const k = abs < 100_000 ? Math.floor(abs / 100) / 10 : Math.floor(abs / 1000);
	if (k < 1000) return `${sign}${new Intl.NumberFormat(locale, { maximumFractionDigits: 1, useGrouping: false }).format(k)}k`;
	const m = abs < 100_000_000 ? Math.floor(abs / 100_000) / 10 : Math.floor(abs / 1_000_000);
	return `${sign}${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(m)}m`;
}

/** An average in the period boxes: one decimal under 10 (1.4 videos a week), past that as shortCount. */
export function averageCount(n: number, locale?: string): string {
	if (Math.abs(n) >= 10) return shortCount(Math.round(n), locale);
	const tenths = Math.round(n * 10) / 10;
	return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(tenths === 0 ? 0 : tenths);
}

export function formatDuration(seconds: number): string {
	if (!Number.isFinite(seconds) || seconds <= 0) return '';
	const total = Math.round(seconds);
	const h = Math.floor(total / 3600);
	const m = Math.floor((total % 3600) / 60);
	const s = total % 60;
	const pad = (n: number) => String(n).padStart(2, '0');
	return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
	'January',
	'February',
	'March',
	'April',
	'May',
	'June',
	'July',
	'August',
	'September',
	'October',
	'November',
	'December'
];

export { DAY_NAMES, MONTH_NAMES };

/** "Wed 3 Sep, 09:00" — the schedule summary format. */
export function formatSchedule(date: string, time: string): string {
	if (!date) return 'Not scheduled';
	const d = new Date(`${date}T${time || '00:00'}`);
	if (Number.isNaN(d.getTime())) return 'Invalid date';
	const month = MONTH_NAMES[d.getMonth()].slice(0, 3);
	return `${DAY_NAMES[d.getDay()]} ${d.getDate()} ${month}, ${time || '00:00'}`;
}

/** Local "YYYY-MM-DD" — never use toISOString for this, it shifts to UTC. */
export function isoDate(date: Date): string {
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** "in 3 days", "tomorrow", "in 4 hours" — the relative hint on the review list. */
export function relativeTo(date: string, time: string, now = new Date()): string {
	if (!date) return '';
	const target = new Date(`${date}T${time || '00:00'}`);
	if (Number.isNaN(target.getTime())) return '';

	const diffMs = target.getTime() - now.getTime();
	const past = diffMs < 0;
	const mins = Math.round(Math.abs(diffMs) / 60000);

	if (mins < 1) return 'now';
	if (mins < 60) return past ? `${mins} min ago` : `in ${mins} min`;

	const hours = Math.round(mins / 60);
	if (hours < 24) return past ? `${hours}h ago` : `in ${hours}h`;

	// Compare calendar days rather than 24h blocks, so "tomorrow at 09:00"
	// does not read as "in 1 day" when it is 22 hours away.
	const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
	const days = Math.round((startOfDay(target) - startOfDay(now)) / 86400000);

	if (days === 0) return 'today';
	if (days === 1) return 'tomorrow';
	if (days === -1) return 'yesterday';
	return days > 0 ? `in ${days} days` : `${Math.abs(days)} days ago`;
}

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Monday-first order, matching the calendar grid, as Date.getDay() numbers. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

export function dayLabel(day: number): string {
	return DAY_LABELS[day] ?? '';
}

/**
 * The first date on or after `from` whose weekday is in `days`.
 * Returns `from` unchanged when `days` is empty, so an enabled-but-empty day
 * set never sends the search into its 14-day bail-out.
 */
export function nextDayMatching(from: Date, days: number[]): Date {
	if (days.length === 0) return new Date(from);
	const walker = new Date(from);
	for (let i = 0; i < 14; i++) {
		if (days.includes(walker.getDay())) return walker;
		walker.setDate(walker.getDate() + 1);
	}
	return new Date(from);
}

/** The Monday on or before `date`, at midnight local time. */
export function startOfWeek(date: Date): Date {
	const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
	// getDay() is Sunday-first; the calendar grid is Monday-first.
	d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
	return d;
}

export function addDays(date: Date, days: number): Date {
	const d = new Date(date);
	d.setDate(d.getDate() + days);
	return d;
}

/** "09:00" -> 9. Anything unparseable reads as midnight. */
export function hourOf(time: string): number {
	const hour = Number.parseInt(time?.split(':')[0] ?? '', 10);
	return Number.isFinite(hour) ? hour : 0;
}

export function minuteOf(time: string): number {
	const minute = Number.parseInt(time?.split(':')[1] ?? '', 10);
	return Number.isFinite(minute) ? minute : 0;
}

export function makeTime(hour: number, minute: number): string {
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${pad(hour)}:${pad(minute)}`;
}

/** Local midnight of the day `date` falls on. */
export function dayStart(date: Date): Date {
	const d = new Date(date);
	d.setHours(0, 0, 0, 0);
	return d;
}

/**
 * "12 – 25 Oct 2026", "28 Oct – 10 Nov 2026", or with both years when the
 * range crosses one — for a run of days that need not be a week.
 */
export function rangeLabel(start: Date, end: Date): string {
	const mon = (d: Date) => MONTH_NAMES[d.getMonth()].slice(0, 3);
	if (start.getFullYear() !== end.getFullYear()) {
		return `${start.getDate()} ${mon(start)} ${start.getFullYear()} – ${end.getDate()} ${mon(end)} ${end.getFullYear()}`;
	}
	if (start.getMonth() !== end.getMonth()) {
		return `${start.getDate()} ${mon(start)} – ${end.getDate()} ${mon(end)} ${end.getFullYear()}`;
	}
	return `${start.getDate()} – ${end.getDate()} ${mon(end)} ${end.getFullYear()}`;
}

/** "Sep 2026", or "Feb – Mar 2026" when the week straddles two months. */
export function weekLabel(start: Date, end: Date): string {
	const a = MONTH_NAMES[start.getMonth()].slice(0, 3);
	const b = MONTH_NAMES[end.getMonth()].slice(0, 3);
	if (start.getFullYear() !== end.getFullYear()) {
		return `${a} ${start.getFullYear()} – ${b} ${end.getFullYear()}`;
	}
	return a === b ? `${a} ${start.getFullYear()}` : `${a} – ${b} ${start.getFullYear()}`;
}

/**
 * How long after a first post another went out, for the Calendar's hover
 * card: "10m later", "1h 47m later", "2d 3h later"; '' for none or earlier.
 */
export function laterWords(fromDate: string, fromTime: string, date: string, time: string): string {
	const at = (d: string, t: string) => {
		const [y, m, day] = d.split('-').map(Number);
		const [h, min] = t.split(':').map(Number);
		return new Date(y, m - 1, day, h, min).getTime();
	};
	const minutes = Math.round((at(date, time) - at(fromDate, fromTime)) / 60_000);
	if (!(minutes > 0)) return '';
	const d = Math.floor(minutes / 1440);
	const h = Math.floor((minutes % 1440) / 60);
	const m = minutes % 60;
	const parts = d > 0 ? [`${d}d`, h ? `${h}h` : ''] : h > 0 ? [`${h}h`, m ? `${m}m` : ''] : [`${m}m`];
	return `${parts.filter(Boolean).join(' ')} later`;
}
