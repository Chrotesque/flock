import { viewsAt, type Post } from './releases';

/**
 * The views a video gained on each platform in each of its first hours, for an
 * opened row of the Dashboard (VideoHistory.svelte).
 */

export const HOUR_MS = 60 * 60_000;
/** Hours listed at most. */
export const HOURS_SHOWN = 14;
/** An hour flock was not reading for longer than this is not known. */
export const UNREAD_MS = 10 * 60_000;
/** The same where a platform is read every ten minutes (all but YouTube): one read may be missed. */
export const UNREAD_SLOW_MS = 20 * 60_000;

/** One stretch the stats were read without a break (`runs` in the stats status rows). */
export interface ReadRun {
	from: string;
	to: string;
}

export interface HourRow {
	/** 1 for the first hour after release. */
	hour: number;
	/** Views gained in it; null when not known. */
	views: number | null;
	/** Not over yet, so its number is not final. */
	running: boolean;
}

/**
 * How much of a stretch no run covers, in ms. Runs are kept for a while only:
 * before the first one nothing is known about it, which reads as 0 here.
 */
function unread(runs: ReadRun[], from: number, to: number): number {
	const spans = runs.map((r) => [Date.parse(r.from), Date.parse(r.to)]).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b));
	if (spans.length === 0) return 0;
	const start = Math.max(from, Math.min(...spans.map(([a]) => a)));
	if (start >= to) return 0;
	const read = spans.reduce((sum, [a, b]) => sum + Math.max(0, Math.min(b, to) - Math.max(a, start)), 0);
	return to - start - read;
}

/**
 * Views gained in the hour starting `from`, up to `to`. A sample is written
 * only when a counter moved, so a quiet hour and one flock was off look the
 * same in them; `runs` tell the two apart.
 */
export function gainedIn(post: Pick<Post, 'at' | 'samples'>, from: number, to: number, runs: ReadRun[] = [], unreadMs = UNREAD_MS): number | null {
	const before = viewsAt(post, from <= post.at ? post.at - 1 : from);
	const after = viewsAt(post, to);
	if (before === null || after === null) return null;
	// First read long after it went out: those views are not this hour's.
	const first = post.samples[0]?.[0] ?? Infinity;
	if (from <= post.at && first > to) return null;
	if (unread(runs, from, to) > unreadMs) return null;
	return after - before;
}

/** A post's first hours, up to now; [] before it is out. */
export function hourRows(post: Pick<Post, 'at' | 'samples'>, now: number, runs: ReadRun[] = [], unreadMs = UNREAD_MS, hours = HOURS_SHOWN): HourRow[] {
	const out: HourRow[] = [];
	for (let i = 0; i < hours; i++) {
		const from = post.at + i * HOUR_MS;
		if (from >= now) break;
		const to = Math.min(from + HOUR_MS, now);
		out.push({ hour: i + 1, views: gainedIn(post, from, to, runs, unreadMs), running: to === now });
	}
	return out;
}

/** The views a post had once its listed hours were over, or has by now; null when flock was not reading it yet. */
export function listedViews(post: Pick<Post, 'at' | 'samples'>, now: number, hours = HOURS_SHOWN): number | null {
	return viewsAt(post, Math.min(now, post.at + hours * HOUR_MS));
}

/** What came after the hours listed. */
export interface LaterViews {
	/** Hours since them, the one still running counted as in the list. */
	hours: number;
	/** Views gained in them; null when flock first read the post later still. */
	views: number | null;
	/** Their part of all the post's views, 0 to 1; null when not known or it has none. */
	share: number | null;
}

/** The views gained since a post's listed hours were over; null while they are not. */
export function laterViews(post: Pick<Post, 'at' | 'samples'>, now: number, hours = HOURS_SHOWN): LaterViews | null {
	const from = post.at + hours * HOUR_MS;
	if (now <= from) return null;
	const before = viewsAt(post, from);
	const after = viewsAt(post, now);
	const views = before === null || after === null ? null : after - before;
	return { hours: Math.ceil((now - from) / HOUR_MS), views, share: views === null || !after ? null : Math.max(0, views / after) };
}

/** A share in whole percent, a small one never as none nor a near-whole one as all: "20%", "<1%", ">99%". */
export function sharePercent(share: number): string {
	if (share > 0 && share < 0.01) return '<1%';
	if (share > 0.99 && share < 1) return '>99%';
	return `${Math.round(share * 100)}%`;
}

/** The hour after release a moment falls in, 1 for the first; 0 before it. */
export function hourOf(releasedAt: number, at: number): number {
	return at < releasedAt ? 0 : Math.floor((at - releasedAt) / HOUR_MS) + 1;
}

/** When a post went out, to the second: 26.12.26, 06:30:22. The local clock, always 24 hours. */
export function releaseStamp(at: number): string {
	const d = new Date(at);
	const two = (n: number) => String(n).padStart(2, '0');
	return `${two(d.getDate())}.${two(d.getMonth() + 1)}.${two(d.getFullYear() % 100)}, ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
}
