import {
	counterAt,
	COMPARE_AT_MS,
	median,
	pooledSkipRate,
	SKIP_PLATFORMS,
	STAT_PLATFORMS,
	viewsAt,
	type Post,
	type Release,
	type StatPlatform
} from './releases';
import type { VideoKind } from './videokind';

/**
 * Format tests: videos made differently on purpose (another hook, another
 * length, a voice-over…), compared with the brand's videos made the usual
 * way — "Standard" — and with each other. Not A/B tests: each video has its
 * own audience and timing, so the comparison is made as fair as the numbers
 * allow:
 *
 * - every video at the same age (a week unless a younger one is asked for,
 *   COMPARE_AGES), so a fresh video is not set against one that had weeks;
 *   one younger than that waits, and the confidence says how many count;
 * - like for like: the tests' kinds only (Shorts against Shorts), public,
 *   never hidden or deleted, each platform against the same platform;
 * - one Standard for every running test, so they can be ranked: every video
 *   made the usual way since the first of them began, and when that is fewer
 *   than the biggest test has, reaching back before it, newest first. A
 *   completed test keeps the Standard of its own time;
 * - medians, so one video that took off does not decide it (followers,
 *   mostly 0 a video, are averaged);
 * - a video belongs to one test at most, and no test's video is Standard.
 *
 * A video joins a test through its upload (`upload_jobs.format_test`).
 * Completing a test takes a conclusion: what was learned, in words.
 */

export type FormatTestStatus = 'active' | 'completed';

export interface FormatTest {
	id: string;
	brand: string;
	name: string;
	description: string;
	colour: string;
	status: FormatTestStatus;
	/** When it was completed, PocketBase's date form; '' while running. */
	completed_at: string;
	/** What was learned, written when it was completed; kept when it is reopened. */
	conclusion: string;
	created_by: string;
	created: string;
}

export const FORMAT_NAME_MAX = 120;
export const FORMAT_DESCRIPTION_MAX = 2000;
export const FORMAT_CONCLUSION_MAX = 5000;

/** The colours a test can have: basic, and each tints its rows at 8 %. */
export const FORMAT_COLOURS = [
	{ id: 'red', name: 'Red', hex: '#e5484d' },
	{ id: 'orange', name: 'Orange', hex: '#f08c3a' },
	{ id: 'yellow', name: 'Yellow', hex: '#e8c547' },
	{ id: 'green', name: 'Green', hex: '#4cc38a' },
	{ id: 'teal', name: 'Teal', hex: '#2bb5a8' },
	{ id: 'blue', name: 'Blue', hex: '#3b82f6' },
	{ id: 'purple', name: 'Purple', hex: '#9b6cf0' },
	{ id: 'pink', name: 'Pink', hex: '#e85d9f' }
] as const;

export type FormatColour = (typeof FORMAT_COLOURS)[number]['id'];

/** A test's colour as a hex value; an unknown id reads as blue. */
export function colourHex(id: string): string {
	return FORMAT_COLOURS.find((c) => c.id === id)?.hex ?? '#3b82f6';
}

/** The first colour none of these tests has, so a new test starts on a free one. */
export function freeColour(tests: Pick<FormatTest, 'colour' | 'status'>[]): FormatColour {
	const taken = new Set(tests.filter((t) => t.status === 'active').map((t) => t.colour));
	return (FORMAT_COLOURS.find((c) => !taken.has(c.id)) ?? FORMAT_COLOURS[0]).id;
}

/** A row as PocketBase gives it, read field by field. */
export function readFormatTest(raw: Record<string, unknown>): FormatTest {
	const str = (k: string) => (typeof raw[k] === 'string' ? (raw[k] as string) : '');
	return {
		id: str('id'),
		brand: str('brand'),
		name: str('name'),
		description: str('description'),
		colour: FORMAT_COLOURS.some((c) => c.id === raw.colour) ? str('colour') : 'blue',
		status: raw.status === 'completed' ? 'completed' : 'active',
		completed_at: str('completed_at'),
		conclusion: str('conclusion'),
		created_by: str('created_by'),
		created: str('created')
	};
}

/** Why a name cannot be taken, or '' when it can: none, too long, or another test of the brand has it. */
export function nameProblem(name: string, tests: FormatTest[], brand: string, self = ''): string {
	const clean = name.trim();
	if (!clean) return 'Give the format test a name.';
	if (clean.length > FORMAT_NAME_MAX) return `A name is at most ${FORMAT_NAME_MAX} characters.`;
	const key = clean.toLowerCase();
	if (tests.some((t) => t.id !== self && t.brand === brand && t.name.trim().toLowerCase() === key))
		return `This brand has a format test called "${clean}" already.`;
	return '';
}

/** Why a conclusion cannot be taken, or '' when it can: a test is only completed with one. */
export function conclusionProblem(text: string): string {
	const clean = text.trim();
	if (!clean) return 'Write down what you learned first: a test is only completed with a conclusion.';
	if (clean.length > FORMAT_CONCLUSION_MAX) return `A conclusion is at most ${FORMAT_CONCLUSION_MAX} characters.`;
	return '';
}

/** A brand's tests: running ones first, then completed ones, newest first within each. */
export function brandTests(tests: FormatTest[], brand: string): FormatTest[] {
	return tests
		.filter((t) => t.brand === brand)
		.sort(
			(a, b) =>
				Number(a.status === 'completed') - Number(b.status === 'completed') ||
				String(b.completed_at || b.created).localeCompare(String(a.completed_at || a.created))
		);
}

/** The test a flock block names, by name, case and spaces aside; null when none of the brand's running ones. */
export function testByName(tests: FormatTest[], brand: string, name: string): FormatTest | null {
	const key = name.trim().toLowerCase().replace(/\s+/g, ' ');
	if (!key) return null;
	return (
		tests.find((t) => t.brand === brand && t.status === 'active' && t.name.trim().toLowerCase().replace(/\s+/g, ' ') === key) ??
		null
	);
}

/* ---- which videos are in a test ---- */

/** What membership needs of flock's posts: each upload's test and submission. */
export interface TestLink {
	job: string;
	formatTest?: string;
	submission?: string;
	/** The upload's product (the game), as typed; '' for none. */
	product?: string;
}

/** Which test each release is in, by upload — a submission is in a test if any of its uploads is. */
export function membership(links: TestLink[]): (release: Pick<Release, 'job' | 'submission'>) => string {
	const byJob = new Map<string, string>();
	const bySubmission = new Map<string, string>();
	for (const l of links) {
		if (!l.formatTest) continue;
		byJob.set(l.job, l.formatTest);
		if (l.submission) bySubmission.set(l.submission, l.formatTest);
	}
	return (release) =>
		(release.job ? byJob.get(release.job) : undefined) ??
		(release.submission ? bySubmission.get(release.submission) : undefined) ??
		'';
}

/* ---- the comparison ---- */

/** Every video is compared at this age: a week, as vs usual judges at. */
export const FORMAT_AGE_MS = COMPARE_AT_MS;
/** The ages the overview offers, in days: the week, two for an early look and two for the long run. */
export const COMPARE_AGES = [1, 3, 7, 14, 30] as const;
export type CompareAge = (typeof COMPARE_AGES)[number];
const DAY_MS = 86_400_000;

/** Standard's id among the styles: the videos in no test. */
export const STANDARD = '';
/** More than a fifth apart is better or worse… */
export const FORMAT_MARGIN = 0.2;
/** …a tenth for the skip rate, which varies less (Ratio View's margin). */
export const SKIP_MARGIN = 0.1;

export type FormatMetric = 'views' | 'likes' | 'followers' | 'skip' | 'engaged';

/** Every metric, in the order they are shown. */
export const FORMAT_METRICS: FormatMetric[] = ['views', 'likes', 'followers', 'skip', 'engaged'];

export const METRIC_LABELS: Record<FormatMetric, string> = {
	views: 'Views',
	likes: 'Likes',
	followers: 'Followers',
	skip: 'Skipped',
	engaged: 'Engaged'
};

export type FormatVerdict = 'better' | 'worse' | 'equal';

export interface PlatformPart {
	platform: StatPlatform;
	test: number | null;
	base: number | null;
	ratio: number | null;
	verdict: FormatVerdict | null;
	/** How many videos on each side it is over. */
	testCount: number;
	baseCount: number;
}

export interface MetricResult {
	metric: FormatMetric;
	/** A count's middle video, each added up over `platforms`; a rate pooled, %. */
	test: number | null;
	base: number | null;
	/** Test over baseline; null with nothing to set against. */
	ratio: number | null;
	verdict: FormatVerdict | null;
	/** A rate (skip, engaged) is a percentage; a count a number per video. */
	rate: boolean;
	/** Read at the age compared at; false for followers and the skip rate, which are only known as they stand now. */
	atAge: boolean;
	/** Lower is better (the skip rate). */
	lowerBetter: boolean;
	/** What a video's total is over: the platforms both sides have. */
	platforms: StatPlatform[];
	parts: PlatformPart[];
}

export type ConfidenceLevel = 'early' | 'low' | 'medium' | 'high';

export interface Confidence {
	level: ConfidenceLevel;
	/** Videos old enough and read then, of all the style's videos out. */
	counted: number;
	total: number;
	/** The same of the side it is set against. */
	baseCounted: number;
}

/** One way of making videos: Standard, or a format test. */
export interface Style {
	/** The test's id, STANDARD for the usual way. */
	id: string;
	/** Its videos that are out, oldest first. */
	videos: Release[];
	/** Of those, the ones old enough and read at that age: what every number is over. */
	counted: Release[];
	/** Not old enough yet. */
	waiting: number;
	/** When the next one is, ms; null when none waits. */
	nextAt: number | null;
	/** Uploaded and scheduled, not out yet. */
	coming: number;
	/** When its first video went out, ms; null with none. */
	start: number | null;
	kinds: VideoKind[];
}

/** One style set against another. */
export interface StyleResult {
	id: string;
	metrics: Record<FormatMetric, MetricResult>;
	/** Metrics it did better and worse on; equal ones are neither. */
	better: number;
	worse: number;
	verdict: FormatVerdict | null;
	confidence: Confidence;
}

export interface Standings {
	ageDays: number;
	standard: Style;
	/** Of Standard's videos, how many came from before the first test began. */
	reachedBack: number;
	tests: Style[];
	/** When the first test's first video went out, ms; null with none. */
	from: number | null;
	platforms: StatPlatform[];
	kinds: VideoKind[];
}

/** Counted at all: public, not hidden, not gone. */
function eligible(r: Release): boolean {
	return r.privacy === 'public' && !r.hidden && !r.gone;
}

/** Uploaded and waiting for its slot. */
function toCome(r: Release, now: number): boolean {
	return r.privacy === 'private' && r.at > now && !r.hidden && !r.gone;
}

/** Old enough by now, so its numbers at that age are in. */
function matured(r: Release, now: number, age: number): boolean {
	return r.at + age <= now;
}

/** Views read at the age on one of the platforms. */
function readable(r: Release, platforms: StatPlatform[], age: number): boolean {
	return platforms.some((p) => {
		const post = r.posts[p];
		return post ? viewsAt(post, post.at + age) !== null : false;
	});
}

function styleOf(id: string, videos: Release[], coming: number, platforms: StatPlatform[], now: number, age: number): Style {
	const sorted = [...videos].sort((a, b) => a.at - b.at);
	const waiting = sorted.filter((r) => !matured(r, now, age));
	return {
		id,
		videos: sorted,
		counted: sorted.filter((r) => matured(r, now, age) && readable(r, platforms, age)),
		waiting: waiting.length,
		nextAt: waiting.length ? waiting[0].at + age : null,
		coming,
		start: sorted.length ? sorted[0].at : null,
		kinds: [...new Set(sorted.map((r) => r.kind))]
	};
}

/**
 * The videos made the usual way to set tests against: every one since `from`
 * (up to `until`), and with fewer than `want` of them, reaching back before
 * it, newest first — those only where flock read them at the age.
 */
export function pickStandard(
	candidates: Release[],
	o: { from: number; until: number; want: number; kinds: VideoKind[]; platforms: StatPlatform[]; now: number; age: number }
): { videos: Release[]; reachedBack: number } {
	const pool = candidates.filter(
		(r) => eligible(r) && o.kinds.includes(r.kind) && o.platforms.some((p) => r.posts[p]) && r.at <= o.until
	);
	const during = pool.filter((r) => r.at >= o.from);
	const back = pool
		.filter((r) => r.at < o.from && matured(r, o.now, o.age) && readable(r, o.platforms, o.age))
		.sort((a, b) => b.at - a.at)
		.slice(0, Math.max(0, o.want - during.length));
	return { videos: [...during, ...back].sort((a, b) => a.at - b.at), reachedBack: back.length };
}

/** One number over another; null with nothing to set against, 1 for nothing against nothing. */
function ratioOf(test: number | null, base: number | null): number | null {
	if (test === null || base === null) return null;
	return base > 0 ? test / base : test === 0 ? 1 : null;
}

function verdictOf(ratio: number | null, margin: number, lowerBetter: boolean): FormatVerdict | null {
	if (ratio === null || !Number.isFinite(ratio)) return null;
	if (ratio > 1 + margin) return lowerBetter ? 'worse' : 'better';
	if (ratio < 1 - margin) return lowerBetter ? 'better' : 'worse';
	return 'equal';
}

/** Each release's post on a platform, with its value; nulls left out. */
function values(releases: Release[], platform: StatPlatform, read: (post: Post) => number | null): number[] {
	const out: number[] = [];
	for (const r of releases) {
		const post = r.posts[platform];
		if (!post) continue;
		const v = read(post);
		if (v !== null && Number.isFinite(v)) out.push(v);
	}
	return out;
}

export function mean(values: number[]): number | null {
	return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

/** The platforms both sides have a number for on at least half their videos: what a video's total is over. */
function sharedPlatforms(test: Release[], base: Release[], platforms: StatPlatform[], read: (post: Post) => number | null): StatPlatform[] {
	const enough = (side: Release[], p: StatPlatform) => {
		const n = values(side, p, read).length;
		return n > 0 && n * 2 >= side.length;
	};
	return platforms.filter((p) => enough(test, p) && enough(base, p));
}

/** Each video's number added up over these platforms; one missing on any of them is left out. */
function totals(releases: Release[], platforms: StatPlatform[], read: (post: Post) => number | null): number[] {
	return releases.flatMap((r) => {
		const found = platforms.flatMap((p) => values([r], p, read));
		return platforms.length && found.length === platforms.length ? [found.reduce((a, b) => a + b, 0)] : [];
	});
}

/**
 * A count per video, over the platforms both sides have: the middle (median,
 * or the average) of the videos' totals, so it is a number a video could have
 * had. Each platform's own beside it.
 */
function countMetric(
	metric: FormatMetric,
	test: Release[],
	base: Release[],
	platforms: StatPlatform[],
	read: (post: Post) => number | null,
	atAge: boolean,
	middle: (values: number[]) => number | null = median
): MetricResult {
	const parts = platforms.map((p): PlatformPart => {
		const tv = values(test, p, read);
		const bv = values(base, p, read);
		const t = middle(tv);
		const b = middle(bv);
		const ratio = ratioOf(t, b);
		return { platform: p, test: t, base: b, ratio, verdict: verdictOf(ratio, FORMAT_MARGIN, false), testCount: tv.length, baseCount: bv.length };
	});
	const over = sharedPlatforms(test, base, platforms, read);
	const t = middle(totals(test, over, read));
	const b = middle(totals(base, over, read));
	const ratio = ratioOf(t, b);
	return {
		metric,
		test: t,
		base: b,
		ratio,
		verdict: verdictOf(ratio, FORMAT_MARGIN, false),
		rate: false,
		atAge,
		lowerBetter: false,
		platforms: over,
		parts
	};
}

/** Likes and comments per view at the age, pooled over the side's posts on these platforms, %. */
function engagedOf(releases: Release[], platforms: StatPlatform[], age: number): { rate: number | null; count: number } {
	let engaged = 0;
	let views = 0;
	let count = 0;
	for (const r of releases) {
		for (const p of platforms) {
			const post = r.posts[p];
			if (!post) continue;
			const at = post.at + age;
			const v = viewsAt(post, at);
			const likes = counterAt(post, 'likes', at);
			const comments = counterAt(post, 'comments', at);
			if (v === null || v <= 0 || (likes === null && comments === null)) continue;
			engaged += (likes ?? 0) + (comments ?? 0);
			views += v;
			count += 1;
		}
	}
	return { rate: views > 0 ? (engaged / views) * 100 : null, count };
}

function rateMetric(
	metric: FormatMetric,
	test: Release[],
	base: Release[],
	platforms: StatPlatform[],
	of: (releases: Release[], platforms: StatPlatform[]) => { rate: number | null; count: number },
	opts: { atAge: boolean; lowerBetter: boolean; margin: number }
): MetricResult {
	const t = of(test, platforms);
	const b = of(base, platforms);
	const parts = platforms.map((p) => {
		const tp = of(test, [p]);
		const bp = of(base, [p]);
		const r = ratioOf(tp.rate, bp.rate);
		return {
			platform: p,
			test: tp.rate,
			base: bp.rate,
			ratio: r,
			verdict: verdictOf(r, opts.margin, opts.lowerBetter),
			testCount: tp.count,
			baseCount: bp.count
		};
	});
	const ratio = ratioOf(t.rate, b.rate);
	return {
		metric,
		test: t.rate,
		base: b.rate,
		ratio,
		verdict: verdictOf(ratio, opts.margin, opts.lowerBetter),
		rate: true,
		atAge: opts.atAge,
		lowerBetter: opts.lowerBetter,
		platforms,
		parts
	};
}

/** The skip rate as it stands, pooled by views over the side's posts on the platforms that give one. */
function skipOf(releases: Release[], platforms: StatPlatform[]): { rate: number | null; count: number } {
	const posts = releases.flatMap((r) =>
		SKIP_PLATFORMS.filter((p) => platforms.includes(p)).flatMap((p) => (r.posts[p] ? [r.posts[p]!] : []))
	);
	const counted = posts.filter((p) => p.skipRate != null && p.views != null && p.views > 0);
	return { rate: pooledSkipRate(posts), count: counted.length };
}

/** How far a comparison can be trusted yet, from how many videos on each side count. */
export function confidenceOf(style: Style, base: Style): Confidence {
	const counted = style.counted.length;
	const total = style.videos.length;
	const baseCounted = base.counted.length;
	const n = Math.min(counted, baseCounted);
	const share = total ? counted / total : 0;
	const level: ConfidenceLevel = n === 0 ? 'early' : n < 3 ? 'low' : n < 8 || share < 0.8 ? 'medium' : 'high';
	return { level, counted, total, baseCounted };
}

/**
 * Every style there is to compare: these tests and the one Standard for all
 * of them. `releases` are the brand's as the Dashboard builds them (hidden
 * and gone ones marked), `testOf` which test each is in (membership), `until`
 * the end of the comparison (a completed test's completion, else now).
 */
export function standings(
	testIds: string[],
	releases: Release[],
	testOf: (release: Release) => string,
	{ until, now, ageDays = 7 }: { until: number; now: number; ageDays?: number }
): Standings {
	const age = ageDays * DAY_MS;
	const videosOf = new Map(testIds.map((id) => [id, [] as Release[]]));
	const comingOf = new Map<string, number>();
	const others: Release[] = [];
	for (const r of releases) {
		const id = testOf(r);
		if (!id) others.push(r);
		if (toCome(r, now)) comingOf.set(id, (comingOf.get(id) ?? 0) + 1);
		else if (id && eligible(r)) videosOf.get(id)?.push(r);
	}
	const inTests = [...videosOf.values()].flat();
	const platforms = STAT_PLATFORMS.filter((p) => inTests.some((r) => r.posts[p]));
	const kinds = [...new Set(inTests.map((r) => r.kind))];
	const from = inTests.length ? Math.min(...inTests.map((r) => r.at)) : null;
	const want = Math.max(0, ...[...videosOf.values()].map((v) => v.length));
	const picked =
		from === null
			? { videos: [], reachedBack: 0 }
			: pickStandard(others, { from, until, want, kinds, platforms, now, age });
	// Standard's scheduled videos only count for a comparison still running.
	const coming = from !== null && until >= now ? (comingOf.get(STANDARD) ?? 0) : 0;
	return {
		ageDays,
		standard: styleOf(STANDARD, picked.videos, coming, platforms, now, age),
		reachedBack: picked.reachedBack,
		tests: testIds.map((id) => styleOf(id, videosOf.get(id) ?? [], comingOf.get(id) ?? 0, platforms, now, age)),
		from,
		platforms,
		kinds
	};
}

/** One style of the standings against another, on every metric. Against Standard, only Standard's videos of the style's own kinds count. */
export function compareStyles(s: Standings, id: string, against: string = STANDARD): StyleResult {
	const find = (x: string) => (x === STANDARD ? s.standard : s.tests.find((t) => t.id === x)) ?? s.standard;
	const style = find(id);
	let base = find(against);
	if (against === STANDARD && id !== STANDARD && style.kinds.length) {
		base = {
			...base,
			videos: base.videos.filter((r) => style.kinds.includes(r.kind)),
			counted: base.counted.filter((r) => style.kinds.includes(r.kind))
		};
	}
	const t = style.counted;
	const b = base.counted;
	const { platforms } = s;
	const age = s.ageDays * DAY_MS;
	const engaged = (releases: Release[], on: StatPlatform[]) => engagedOf(releases, on, age);
	const metrics: Record<FormatMetric, MetricResult> = {
		views: countMetric('views', t, b, platforms, (post) => viewsAt(post, post.at + age), true),
		likes: countMetric('likes', t, b, platforms, (post) => counterAt(post, 'likes', post.at + age), true),
		// Followers per video are few and mostly 0, where a median says nothing: an average.
		followers: countMetric('followers', t, b, platforms, (post) => post.followers, false, mean),
		skip: rateMetric('skip', t, b, platforms, skipOf, { atAge: false, lowerBetter: true, margin: SKIP_MARGIN }),
		engaged: rateMetric('engaged', t, b, platforms, engaged, { atAge: true, lowerBetter: false, margin: FORMAT_MARGIN })
	};
	const all = Object.values(metrics);
	const better = all.filter((m) => m.verdict === 'better').length;
	const worse = all.filter((m) => m.verdict === 'worse').length;
	return {
		id,
		metrics,
		better,
		worse,
		verdict: all.every((m) => m.verdict === null) ? null : better > worse ? 'better' : worse > better ? 'worse' : 'equal',
		confidence: confidenceOf(style, base)
	};
}

/** Higher is better whatever the metric: a skip rate's ratio turned round. Null with no ratio. */
function goodness(m: MetricResult): number | null {
	if (m.ratio === null) return null;
	return m.lowerBetter ? -m.ratio : m.ratio;
}

/**
 * Styles best first on a metric, by how each does against Standard (whose own
 * ratio is 1) — so results must be against Standard. Ones with nothing to
 * tell yet come last, in the order given.
 */
export function rankStyles(results: StyleResult[], metric: FormatMetric): StyleResult[] {
	return [...results].sort((a, b) => {
		const x = goodness(a.metrics[metric]);
		const y = goodness(b.metrics[metric]);
		if (x === null || y === null) return Number(x === null) - Number(y === null);
		return y - x;
	});
}

/**
 * The style clearly best on a metric, from results against Standard: past the
 * metric's margin ahead of the next one, and on three counted videos or more.
 * Null when none stands out.
 */
export function bestOn(results: StyleResult[], metric: FormatMetric): string | null {
	const [top, next] = rankStyles(results, metric).filter((r) => r.metrics[metric].ratio !== null);
	if (!top || !next || top.confidence.level === 'early' || top.confidence.level === 'low') return null;
	const m = top.metrics[metric];
	const margin = metric === 'skip' ? SKIP_MARGIN : FORMAT_MARGIN;
	return verdictOf(ratioOf(m.ratio, next.metrics[metric].ratio), margin, m.lowerBetter) === 'better' ? top.id : null;
}

export interface Leader {
	/** early: no test video counts yet; none: too close to Standard; standard: Standard is ahead of every test; test: a test leads. */
	kind: 'early' | 'none' | 'standard' | 'test';
	/** The best test on the metric, '' when none can be told. */
	id: string;
	ratio: number | null;
	confidence: Confidence | null;
}

/** Who leads on a metric, from results against Standard: a test only when it beats Standard past the metric's margin. */
export function leaderOf(results: StyleResult[], metric: FormatMetric): Leader {
	const best = rankStyles(
		results.filter((r) => r.id !== STANDARD),
		metric
	)[0];
	const m = best?.metrics[metric];
	if (!best || !m || m.ratio === null) return { kind: 'early', id: '', ratio: null, confidence: null };
	const kind = m.verdict === 'better' ? 'test' : m.verdict === 'worse' ? 'standard' : 'none';
	return { kind, id: best.id, ratio: m.ratio, confidence: best.confidence };
}

/** One video's own number on a metric, over these platforms, and the ones it lacks; null when it was read on none. */
export function videoValue(
	r: Release,
	metric: FormatMetric,
	platforms: StatPlatform[],
	ageDays: number
): { value: number; missing: StatPlatform[] } | null {
	const age = ageDays * DAY_MS;
	if (metric === 'skip' || metric === 'engaged') {
		const { rate } = metric === 'skip' ? skipOf([r], platforms) : engagedOf([r], platforms, age);
		return rate === null ? null : { value: rate, missing: [] };
	}
	const read = (post: Post) =>
		metric === 'followers'
			? post.followers
			: metric === 'views'
				? viewsAt(post, post.at + age)
				: counterAt(post, 'likes', post.at + age);
	const missing = platforms.filter((p) => !values([r], p, read).length);
	const found = platforms.flatMap((p) => values([r], p, read));
	return found.length ? { value: found.reduce((a, b) => a + b, 0), missing } : null;
}

/** An age in words: "a week old", "3 days old". */
export function ageWords(days: number): string {
	const named: Record<number, string> = { 1: 'a day old', 7: 'a week old', 14: 'two weeks old', 30: 'a month old' };
	return named[days] ?? `${days} days old`;
}

export const CONFIDENCE_LABELS: Record<ConfidenceLevel, string> = {
	early: 'Too early',
	low: 'Low',
	medium: 'Medium',
	high: 'High'
};
