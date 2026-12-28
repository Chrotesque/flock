import { addDays, dayLabel, firstLine, isoDate, makeTime, MONTH_NAMES, startOfWeek } from './format';

/**
 * The phone's Calendar (PhoneCalendar.svelte): a list of days under a strip
 * of weeks or months, where the wide one has a grid of days and hours. Days
 * are local "YYYY-MM-DD" throughout, which sort as text.
 */

export interface AgendaPost {
	id: string;
	date: string;
	time: string;
	past: boolean;
	title: string;
	description: string;
}

/** One upload (or submission) on one day: the list's row. */
export interface AgendaCard<T extends AgendaPost> {
	key: string;
	date: string;
	/** Its first post's time that day. */
	time: string;
	posts: T[];
	/** The day's posts by their time; one entry when they go out together. */
	slots: { time: string; posts: T[] }[];
	/** Nothing of it is still to come that day. */
	past: boolean;
}

/** A day of its own, or a run of days with nothing on them. */
export type AgendaPart<T extends AgendaPost> =
	| { kind: 'day'; date: string; cards: AgendaCard<T>[] }
	| { kind: 'gap'; date: string; until: string };

/** This many empty days in a row share one line. */
const GAP_FROM = 3;

export function parseDay(iso: string): Date {
	const [y, m, d] = iso.split('-').map(Number);
	return new Date(y, m - 1, d);
}

export function shiftDay(iso: string, days: number): string {
	return isoDate(addDays(parseDay(iso), days));
}

/** Every day's cards, each day's in time order; posts keep the order given within a time. */
export function agendaCards<T extends AgendaPost>(posts: T[], groupOf: (post: T) => string): Map<string, AgendaCard<T>[]> {
	const groups = new Map<string, T[]>();
	for (const post of posts) {
		const key = `${post.date} ${groupOf(post)}`;
		const group = groups.get(key);
		if (group) group.push(post);
		else groups.set(key, [post]);
	}
	const days = new Map<string, AgendaCard<T>[]>();
	for (const [key, group] of groups) {
		const slots: AgendaCard<T>['slots'] = [];
		for (const post of [...group].sort((a, b) => a.time.localeCompare(b.time))) {
			const last = slots[slots.length - 1];
			if (last?.time === post.time) last.posts.push(post);
			else slots.push({ time: post.time, posts: [post] });
		}
		const card = { key, date: group[0].date, time: slots[0].time, posts: group, slots, past: group.every((post) => post.past) };
		const day = days.get(card.date);
		if (day) day.push(card);
		else days.set(card.date, [card]);
	}
	for (const cards of days.values()) cards.sort((a, b) => a.time.localeCompare(b.time));
	return days;
}

/** The list from one day to another. Empty days show too — they are the free ones — but a long run shares a line; today never does. */
export function agendaParts<T extends AgendaPost>(
	days: Map<string, AgendaCard<T>[]>,
	from: string,
	to: string,
	today: string
): AgendaPart<T>[] {
	const parts: AgendaPart<T>[] = [];
	let empty: string[] = [];
	const flush = () => {
		if (empty.length >= GAP_FROM) parts.push({ kind: 'gap', date: empty[0], until: empty[empty.length - 1] });
		else for (const date of empty) parts.push({ kind: 'day', date, cards: [] });
		empty = [];
	};
	for (let date = from; date <= to; date = shiftDay(date, 1)) {
		const cards = days.get(date);
		if (!cards && date !== today) {
			empty.push(date);
			continue;
		}
		flush();
		parts.push({ kind: 'day', date, cards: cards ?? [] });
	}
	flush();
	return parts;
}

/** The part a day is in: itself, or the run of empty days around it. */
export function partOf<T extends AgendaPost>(parts: AgendaPart<T>[], date: string): AgendaPart<T> | undefined {
	return parts.find((part) => (part.kind === 'day' ? part.date === date : part.date <= date && date <= part.until));
}

/** A page of the strip: a week's seven days, or a month in six whole weeks. */
export interface StripPage {
	key: string;
	days: string[];
	/** 'YYYY-MM' of a month's page, whose other days are faint; '' for a week. */
	month: string;
}

export function weekPages(from: string, to: string): StripPage[] {
	const pages: StripPage[] = [];
	for (let monday = isoDate(startOfWeek(parseDay(from))); monday <= to; monday = shiftDay(monday, 7)) {
		pages.push({ key: monday, days: Array.from({ length: 7 }, (_, i) => shiftDay(monday, i)), month: '' });
	}
	return pages;
}

export function monthPages(from: string, to: string): StripPage[] {
	const pages: StripPage[] = [];
	const first = parseDay(from);
	for (let n = 0; ; n++) {
		const start = new Date(first.getFullYear(), first.getMonth() + n, 1);
		if (isoDate(start) > to) return pages;
		const monday = isoDate(startOfWeek(start));
		const month = isoDate(start).slice(0, 7);
		pages.push({ key: month, days: Array.from({ length: 42 }, (_, i) => shiftDay(monday, i)), month });
	}
}

/** Which page shows a day: a month's own page, never the one it only trails into. */
export function pageOf(pages: StripPage[], date: string): number {
	return pages.findIndex((page) => (page.month ? page.month === date.slice(0, 7) : page.days.includes(date)));
}

/** Half a year off or more, a day needs its year: "2 Jan" five days ahead does not. */
function yearWord(iso: string, today: string): string {
	const months = (day: string) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7));
	return Math.abs(months(iso) - months(today)) >= 6 ? ` ${iso.slice(0, 4)}` : '';
}

/** "December", or "Dec 2025" when that is far off. A week goes by the day in view, else by its middle. */
export function pageTitle(page: StripPage, active: string, today: string): string {
	const day = page.month ? `${page.month}-01` : page.days.includes(active) ? active : page.days[3];
	const name = MONTH_NAMES[Number(day.slice(5, 7)) - 1];
	const year = yearWord(day, today);
	return year ? name.slice(0, 3) + year : name;
}

/** "Mon 28 Dec", with the year when that is far off. */
export function dayWords(iso: string, today: string): string {
	const d = parseDay(iso);
	return `${dayLabel(d.getDay())} ${d.getDate()} ${MONTH_NAMES[d.getMonth()].slice(0, 3)}${yearWord(iso, today)}`;
}

/** "Today", "Tomorrow", "Yesterday"; '' for any other day. */
export function nearWord(iso: string, today: string): string {
	if (iso === today) return 'Today';
	if (iso === shiftDay(today, 1)) return 'Tomorrow';
	return iso === shiftDay(today, -1) ? 'Yesterday' : '';
}

/** A card's text: the product's name when it has one, over the video's title (a caption's first line without one). */
export function cardWords(posts: AgendaPost[], product: string): { name: string; text: string } {
	const text =
		posts.map((post) => firstLine(post.title)).find(Boolean) ||
		posts.map((post) => firstLine(post.description.trim())).find(Boolean) ||
		'';
	return product ? { name: product, text } : { name: text || '(no title)', text: '' };
}

/* ---- changing posts from the sheet ---- */

export interface Slot {
	id: string;
	date: string;
	time: string;
}

const slotAt = (slot: Pick<Slot, 'date' | 'time'>) => new Date(`${slot.date}T${slot.time || '00:00'}`).getTime();

function slotOf(at: number): Pick<Slot, 'date' | 'time'> {
	const d = new Date(at);
	return { date: isoDate(d), time: makeTime(d.getHours(), d.getMinutes()) };
}

/** The first of the posts to that day and time, the others as far behind it as they were. Empty without a whole day and time. */
export function shiftedTo(posts: Slot[], date: string, time: string): Slot[] {
	const target = slotAt({ date, time });
	if (!date || !time || posts.length === 0 || Number.isNaN(target)) return [];
	const first = Math.min(...posts.map(slotAt));
	return posts.map((post) => ({ id: post.id, ...slotOf(target + slotAt(post) - first) }));
}

/** What the time picker opens on: when the first of them goes out, or the next half hour once that is too near or behind us. */
export function pickerStart(posts: Slot[], now: number): Pick<Slot, 'date' | 'time'> {
	const HALF_HOUR = 1_800_000;
	const first = posts.length > 0 ? Math.min(...posts.map(slotAt)) : NaN;
	if (first - now >= 5 * 60_000) return slotOf(first);
	return slotOf(Math.ceil((now + 15 * 60_000) / HALF_HOUR) * HALF_HOUR);
}
