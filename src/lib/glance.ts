import { gainedBetween, sumGains, type FollowerState } from './followers';
import {
	countedAs,
	curve,
	judge,
	judgeAll,
	median,
	overallOf,
	postsOn,
	STAT_PLATFORMS,
	viewsAt,
	type Curve,
	type Judgement,
	type Overall,
	type Post,
	type Release,
	type StatPlatform
} from './releases';
import type { ProjectNode, SubmissionNode } from './projectrows';
import type { DashTarget } from './dashboard';
import type { PlatformId } from './types';

/**
 * The Dashboard: how the projects of the last day or two go, what goes out next
 * and what a brand gained in a day, at a glance (components/Glance.svelte). Pure. The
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

/** One submission of a project, as its own line under it. */
export interface SubmissionRow {
	/** 1 for the project's first. */
	n: number;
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

export interface PlatformViews {
	platform: StatPlatform;
	views: number | null;
	/** How many posts that is. */
	posts: number;
	judgement: Judgement;
}

/**
 * A project at a glance. Its numbers are those of what went out lately; a
 * submission from before is named beside them, never mixed in, or an old
 * success would hide how today goes. With nothing out lately they are all of it.
 */
export interface ProjectRow {
	key: string;
	node: ProjectNode;
	at: number;
	/** What went out lately and what did before, each newest first. */
	recent: SubmissionRow[];
	earlier: SubmissionRow[];
	platforms: PlatformViews[];
	views: number | null;
	/** With the earlier ones too. */
	allViews: number | null;
	overall: Overall;
	standing: Standing;
}

type PeersOf = (post: Post, release: Release) => Post[];

const addViews = (list: (number | null)[]): number | null =>
	list.some((v) => v !== null) ? list.reduce<number>((sum, v) => sum + (v ?? 0), 0) : null;

const standingWith = (overall: Overall, posts: Post[]): Standing =>
	overall.ratio === null && posts.some((post) => post.trial) ? 'trial' : standingOf(overall);

/** Null for one nobody can watch, or not out yet. */
function submissionRow(sub: Pick<SubmissionNode, 'n' | 'release'>, peersOf: PeersOf, now: number): SubmissionRow | null {
	const { release } = sub;
	if (release.hidden || release.gone || countedAs(release, STAT_PLATFORMS) !== 'public') return null;
	const posts = STAT_PLATFORMS.flatMap((p) => postsOn(release, p)).filter((post) => post.at <= now);
	if (posts.length === 0) return null;
	const judged = posts.map((post) => ({ post, judgement: judge(post, peersOf(post, release), now) }));
	const overall = overallOf(judged.map((j) => j.judgement));
	return {
		n: sub.n,
		release,
		at: Math.max(...posts.map((post) => post.at)),
		posts: judged,
		views: addViews(posts.map((post) => post.views)),
		overall,
		standing: standingWith(overall, posts),
		curves: posts.map((post) => curve(post, peersOf(post, release), now))
	};
}

/** Whether a submission has a post up that is out. */
export const isOut = (sub: SubmissionNode, now: number): boolean =>
	sub.live && !sub.release.hidden && STAT_PLATFORMS.some((p) => postsOn(sub.release, p).some((post) => post.at <= now));

/** Whether any of a project's posts went out since then. */
export function outSince(node: ProjectNode, since: number, now: number): boolean {
	return node.submissions.some(
		(s) => s.live && STAT_PLATFORMS.some((p) => postsOn(s.release, p).some((post) => post.at >= since && post.at <= now))
	);
}

/** Several projects known to be one: under the newest one's name, their submissions counted through by when they went out. */
export function oneProject(nodes: ProjectNode[]): ProjectNode {
	if (nodes.length === 1) return nodes[0];
	const at = (node: ProjectNode) => Math.max(...node.submissions.map((s) => s.release.at));
	const [first] = [...nodes].sort((a, b) => at(b) - at(a));
	const submissions = nodes
		.flatMap((node) => node.submissions)
		.sort((a, b) => a.release.at - b.release.at)
		.map((s, i) => ({ ...s, n: i + 1 }));
	return { ...first, submissions };
}

/** A brand's projects with something out, the one with the newest submission first; `since` parts lately from before. */
export function projectRows(nodes: ProjectNode[], peers: Map<string, Post[]>, since: number, now: number): ProjectRow[] {
	const peersOf: PeersOf = (post, release) => peers.get(`${post.platform}:${release.kind}`) ?? [];
	return nodes
		.flatMap((node): ProjectRow[] => {
			const subs = node.submissions
				.flatMap((sub) => (sub.live ? (submissionRow(sub, peersOf, now) ?? []) : []))
				.sort((a, b) => b.at - a.at);
			if (subs.length === 0) return [];
			const recent = subs.filter((s) => s.at >= since);
			const earlier = subs.filter((s) => s.at < since);
			const counted = recent.length ? recent : earlier;
			const posts = counted.flatMap((s) => s.posts.map(({ post }) => ({ post, peers: peersOf(post, s.release) })));
			const platforms = STAT_PLATFORMS.flatMap((platform): PlatformViews[] => {
				const on = posts.filter(({ post }) => post.platform === platform);
				return on.length
					? [{ platform, views: addViews(on.map(({ post }) => post.views)), posts: on.length, judgement: judgeAll(on, now) }]
					: [];
			});
			const overall = overallOf(platforms.map((p) => p.judgement));
			return [
				{
					key: node.key,
					node,
					at: subs[0].at,
					recent,
					earlier,
					platforms,
					views: addViews(counted.map((s) => s.views)),
					allViews: addViews(subs.map((s) => s.views)),
					overall,
					standing: standingWith(
						overall,
						posts.map(({ post }) => post)
					)
				}
			];
		})
		.sort((a, b) => b.at - a.at);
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

/** A project with something still to go out. */
export interface ProjectAhead {
	key: string;
	/** When its next upload goes out. */
	at: number;
	/** Soonest first. */
	uploads: NextUp[];
	/** Where they go, in the platforms' order, and how many posts that is. */
	platforms: { platform: PlatformId; posts: number }[];
}

/** What is still to go out, a line per project (`keyOf` says which an upload belongs to), the next one first. */
export function projectsAhead(list: NextUp[], keyOf: (n: NextUp) => string): ProjectAhead[] {
	const found = new Map<string, NextUp[]>();
	for (const n of list) found.set(keyOf(n), [...(found.get(keyOf(n)) ?? []), n]);
	return [...found]
		.map(([key, some]) => {
			const uploads = [...some].sort((a, b) => a.at - b.at);
			const platforms = STAT_PLATFORMS.flatMap((platform) => {
				const posts = uploads.filter((n) => n.platforms.includes(platform)).length;
				return posts ? [{ platform, posts }] : [];
			});
			return { key, at: uploads[0].at, uploads, platforms };
		})
		.sort((a, b) => a.at - b.at);
}

/* ---- words ---- */

/** "40 min", "5h", "2 days": a stretch, rounded down. */
export function spanWords(ms: number): string {
	const min = Math.max(0, Math.floor(ms / 60_000));
	if (min < 60) return `${min} min`;
	const hours = Math.floor(min / 60);
	if (hours < 48) return `${hours}h`;
	return `${Math.floor(hours / 24)} days`;
}

/** "today 18:00", "tomorrow 09:30", "yesterday 21:00", "Fri 18:00", and from a week away "18 Dec". */
export function dayTime(at: number, now: number): string {
	const midnight = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);
	const days = Math.round((midnight(at) - midnight(now)) / DAY_MS);
	if (Math.abs(days) > 6) return new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
	const time = new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
	const day =
		days === 0 ? 'today' : days === 1 ? 'tomorrow' : days === -1 ? 'yesterday' : new Date(at).toLocaleDateString('en-GB', { weekday: 'short' });
	return `${day} ${time}`;
}

/** "4h ago, today 16:00" and "in 20h, tomorrow 18:00". */
export function whenWords(at: number, now: number): string {
	return `${at > now ? `in ${spanWords(at - now)}` : `${spanWords(now - at)} ago`}, ${dayTime(at, now)}`;
}
