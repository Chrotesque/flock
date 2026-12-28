import { viewsAt, type Post } from './releases';

/**
 * The views a video gained on YouTube in each of its first hours, for an
 * opened row of the Dashboard (VideoHistory.svelte). YouTube's alone: they are
 * there to see what a rename did, and only YouTube's titles are renamed.
 */

export const HOUR_MS = 60 * 60_000;
/** Hours listed at most. */
export const HOURS_SHOWN = 14;
/** An hour flock was not reading for longer than this is not known. */
export const UNREAD_MS = 10 * 60_000;

/** One stretch the stats were read without a break (stats_status `runs`). */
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
export function gainedIn(post: Pick<Post, 'at' | 'samples'>, from: number, to: number, runs: ReadRun[] = []): number | null {
	const before = viewsAt(post, from <= post.at ? post.at - 1 : from);
	const after = viewsAt(post, to);
	if (before === null || after === null) return null;
	// First read long after it went out: those views are not this hour's.
	const first = post.samples[0]?.[0] ?? Infinity;
	if (from <= post.at && first > to) return null;
	if (unread(runs, from, to) > UNREAD_MS) return null;
	return after - before;
}

/** A post's first hours, up to now; [] before it is out. */
export function hourRows(post: Pick<Post, 'at' | 'samples'>, now: number, runs: ReadRun[] = [], hours = HOURS_SHOWN): HourRow[] {
	const out: HourRow[] = [];
	for (let i = 0; i < hours; i++) {
		const from = post.at + i * HOUR_MS;
		if (from >= now) break;
		const to = Math.min(from + HOUR_MS, now);
		out.push({ hour: i + 1, views: gainedIn(post, from, to, runs), running: to === now });
	}
	return out;
}

/** The hour after release a moment falls in, 1 for the first; 0 before it. */
export function hourOf(releasedAt: number, at: number): number {
	return at < releasedAt ? 0 : Math.floor((at - releasedAt) / HOUR_MS) + 1;
}
