import { gainedBetween, sumGains, type FollowerState } from './followers';
import {
	countedAs,
	curve,
	judge,
	median,
	overallOf,
	postsOn,
	STAT_PLATFORMS,
	viewsAt,
	type Curve,
	type Judgement,
	type Overall,
	type Post,
	type Release
} from './releases';
import type { DashTarget } from './dashboard';
import type { PlatformId } from './types';

/**
 * The Dashboard: how the last day or two went, what goes out next and what a
 * brand gained in a day, at a glance (components/Glance.svelte). Pure. The
 * whole list, its filter and its sorting are Stats' (Dashboard.svelte); "usual"
 * and the ±20 % are the ones it uses (releases.ts), so both say the same of a
 * video. Everything is worked out brand by brand and never added up across
 * them: two brands are two YouTube channels (YouTube III.E.2).
 */

const HOUR = 3_600_000;
export const DAY_MS = 24 * HOUR;

/** How far back the uploads go, and how far ahead what comes next does. */
export const GLANCE_HOURS = [24, 48] as const;
export type GlanceHours = (typeof GLANCE_HOURS)[number];

export function readHours(raw: unknown): GlanceHours {
	return GLANCE_HOURS.find((h) => h === Number(raw)) ?? 48;
}

/**
 * With fewer views than this usual at a video's age (its first minutes, or a
 * kind hardly anyone watches), a handful either way would swing the verdict,
 * so none is given.
 */
export const MIN_USUAL = 20;

/** `few`: too few views are usual at its age. `unknown`: nothing to compare with. */
export type Standing = 'over' | 'average' | 'under' | 'few' | 'unknown' | 'trial';

export const STANDING_WORDS: Record<Standing, string> = {
	over: 'Over',
	average: 'Average',
	under: 'Under',
	few: 'Too few views',
	unknown: 'No usual yet',
	trial: 'Trial reel'
};

export function standingOf(overall: Overall): Standing {
	if (overall.ratio === null) return 'unknown';
	if (overall.usual < MIN_USUAL) return 'few';
	return overall.verdict === 'ahead' ? 'over' : overall.verdict === 'behind' ? 'under' : 'average';
}

export interface RecentVideo {
	release: Release;
	/** When the newest of its posts went out. */
	at: number;
	/** Its posts, in the platforms' order, each with how it stands. */
	posts: { post: Post; judgement: Judgement }[];
	/** Its views now over every platform; null while none is read. */
	views: number | null;
	overall: Overall;
	standing: Standing;
	curves: Curve[];
}

/** The uploads with a post that went out since `since`, newest first; never a hidden, deleted, private or unlisted one. */
export function recentVideos(uploads: Release[], peers: Map<string, Post[]>, since: number, now: number): RecentVideo[] {
	const out: RecentVideo[] = [];
	for (const release of uploads) {
		if (release.hidden || release.gone || countedAs(release, STAT_PLATFORMS) !== 'public') continue;
		const posts = STAT_PLATFORMS.flatMap((p) => postsOn(release, p)).filter((post) => post.at <= now);
		const at = Math.max(...posts.map((post) => post.at));
		if (posts.length === 0 || at < since) continue;
		const peersOf = (post: Post) => peers.get(`${post.platform}:${release.kind}`) ?? [];
		const judged = posts.map((post) => ({ post, judgement: judge(post, peersOf(post), now) }));
		const overall = overallOf(judged.map((j) => j.judgement));
		const read = posts.filter((post) => post.views !== null);
		out.push({
			release,
			at,
			posts: judged,
			views: read.length ? read.reduce((sum, post) => sum + (post.views ?? 0), 0) : null,
			overall,
			standing: overall.ratio === null && posts.some((post) => post.trial) ? 'trial' : standingOf(overall),
			curves: posts.map((post) => curve(post, peersOf(post), now))
		});
	}
	return out.sort((a, b) => b.at - a.at);
}

/** How many of them are over, average and under; `open` have no verdict. */
export function tally(videos: Pick<RecentVideo, 'standing'>[]): { over: number; average: number; under: number; open: number } {
	const of = (s: Standing) => videos.filter((v) => v.standing === s).length;
	const [over, average, under] = [of('over'), of('average'), of('under')];
	return { over, average, under, open: videos.length - over - average - under };
}

/** When a brand's last public upload before `now` went out; null without one. */
export function lastOut(uploads: Release[], now: number): number | null {
	let last: number | null = null;
	for (const r of uploads) {
		if (r.hidden || r.gone || countedAs(r, STAT_PLATFORMS) !== 'public') continue;
		if (r.at <= now && (last === null || r.at > last)) last = r.at;
	}
	return last;
}

/* ---- a day's gains ---- */

/** The views every public video of a brand gained between two moments, from flock's own reads. */
export function viewsGained(uploads: Release[], from: number, to: number): number {
	let sum = 0;
	for (const r of uploads) {
		if (r.hidden || r.gone || countedAs(r, STAT_PLATFORMS) !== 'public') continue;
		for (const post of STAT_PLATFORMS.flatMap((p) => postsOn(r, p))) {
			const after = viewsAt(post, to);
			if (after === null) continue;
			// Not read yet at the start: counted from its first read.
			const before = viewsAt(post, from) ?? post.samples[0]?.[1] ?? after;
			sum += Math.max(0, after - before);
		}
	}
	return sum;
}

export interface DayGain {
	views: number;
	/** The middle of the same over each of the USUAL_DAYS days before; null while flock has not read that long. */
	usual: number | null;
	/** `views` over `usual`; null without one. */
	ratio: number | null;
	/** null while no count was read. */
	followers: number | null;
}

/** A usual day is the middle of this many: against the day before alone, one early post would decide it. */
export const USUAL_DAYS = 14;

/** What the last 24 hours brought, against a usual day. */
export function dayGain(uploads: Release[], followers: FollowerState[], now: number): DayGain {
	const views = viewsGained(uploads, now - DAY_MS, now);
	const start = now - (USUAL_DAYS + 1) * DAY_MS;
	const readSince = uploads.some((r) => STAT_PLATFORMS.some((p) => postsOn(r, p).some((post) => post.samples[0]?.[0] <= start)));
	const days = Array.from({ length: USUAL_DAYS }, (_, i) => viewsGained(uploads, now - (i + 2) * DAY_MS, now - (i + 1) * DAY_MS));
	const usual = readSince ? median(days) : null;
	return {
		views,
		usual,
		ratio: usual ? views / usual : null,
		followers: sumGains(followers.map((s) => gainedBetween(s, now - DAY_MS, now)))?.gained ?? null
	};
}

/* ---- what goes out next ---- */

export interface NextUp {
	key: string;
	job: string;
	brand: string;
	product: string;
	title: string;
	at: number;
	platforms: PlatformId[];
}

const WAITING = ['pending', 'publishing', 'scheduled'];

/** The posts still to go out up to `until`, soonest first, an upload's posts at the same minute as one. */
export function comingUp(targets: DashTarget[], brands: string[], now: number, until: number): NextUp[] {
	const found = new Map<string, NextUp>();
	for (const t of targets) {
		if (!WAITING.includes(t.status) || (t.brand && !brands.includes(t.brand))) continue;
		const at = Date.parse(String(t.scheduled_at ?? '').replace(' ', 'T'));
		if (!Number.isFinite(at) || at <= now || at > until) continue;
		const key = `${t.job}:${Math.floor(at / 60_000)}`;
		const known = found.get(key);
		if (known) {
			if (!known.platforms.includes(t.platform)) known.platforms.push(t.platform);
			continue;
		}
		found.set(key, {
			key,
			job: t.job,
			brand: t.brand ?? '',
			product: t.product ?? '',
			title: t.jobTitle || t.title,
			at,
			platforms: [t.platform]
		});
	}
	const order = (p: PlatformId) => STAT_PLATFORMS.indexOf(p);
	return [...found.values()]
		.map((n) => ({ ...n, platforms: n.platforms.sort((a, b) => order(a) - order(b)) }))
		.sort((a, b) => a.at - b.at);
}

/* ---- words ---- */

/** "40 min", "5 h", "2 days": a stretch, rounded down. */
export function spanWords(ms: number): string {
	const min = Math.max(0, Math.floor(ms / 60_000));
	if (min < 60) return `${min} min`;
	const hours = Math.floor(min / 60);
	if (hours < 48) return `${hours} h`;
	return `${Math.floor(hours / 24)} days`;
}

/** "Today 18:00", "Tomorrow 09:30", "Yesterday 21:00", else "Fri 18:00". */
export function dayTime(at: number, now: number): string {
	const midnight = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);
	const days = Math.round((midnight(at) - midnight(now)) / DAY_MS);
	const time = new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
	const day =
		days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days === -1 ? 'Yesterday' : new Date(at).toLocaleDateString('en-GB', { weekday: 'short' });
	return `${day} ${time}`;
}
