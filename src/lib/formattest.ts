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
 * way. Not an A/B test — each video has its own audience and timing — so the
 * comparison is made as fair as the numbers allow:
 *
 * - every video at the same age (`FORMAT_AGE_MS`, a week, as vs usual), so a
 *   fresh test video is not set against baseline videos that had weeks; one
 *   younger than that waits, and the confidence meter says how many do;
 * - like for like: the test's kinds only (Shorts against Shorts), public,
 *   never hidden or deleted, each platform against the same platform;
 * - one baseline video per test video: the ones made the usual way since the
 *   test began, the nearest in time when there are more, and when there are
 *   fewer, reaching back before it began, newest first;
 * - medians, so one video that took off does not decide it (followers,
 *   mostly 0 a video, are averaged);
 * - a video belongs to one test at most, and no other test's video is
 *   anyone's baseline.
 *
 * A video joins a test through its upload (`upload_jobs.format_test`).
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
	created_by: string;
	created: string;
}

export const FORMAT_NAME_MAX = 120;
export const FORMAT_DESCRIPTION_MAX = 2000;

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
/** More than a fifth apart is better or worse… */
export const FORMAT_MARGIN = 0.2;
/** …a tenth for the skip rate, which varies less (Ratio View's margin). */
export const SKIP_MARGIN = 0.1;

export type FormatMetric = 'views' | 'likes' | 'followers' | 'skip' | 'engaged';

export const METRIC_LABELS: Record<FormatMetric, string> = {
	views: 'Views',
	likes: 'Likes',
	followers: 'Followers',
	skip: 'Skip rate',
	engaged: 'Engaged'
};

export type FormatVerdict = 'better' | 'worse' | 'equal';

export interface PlatformPart {
	platform: StatPlatform;
	test: number | null;
	base: number | null;
	/** How many videos on each side it is over. */
	testCount: number;
	baseCount: number;
}

export interface MetricResult {
	metric: FormatMetric;
	/** A count's median per video, added up over the platforms both sides have; a rate pooled, %. */
	test: number | null;
	base: number | null;
	/** Test over baseline; null with nothing to set against. */
	ratio: number | null;
	verdict: FormatVerdict | null;
	/** A rate (skip, engaged) is a percentage; a count a number per video. */
	rate: boolean;
	/** Read at the week's age; false for followers and the skip rate, which are only known as they stand now. */
	atAge: boolean;
	/** Lower is better (the skip rate). */
	lowerBetter: boolean;
	parts: PlatformPart[];
}

export type ConfidenceLevel = 'early' | 'low' | 'medium' | 'high';

export interface Confidence {
	level: ConfidenceLevel;
	/** Test videos a week old and read then, of all the test's videos. */
	counted: number;
	total: number;
	/** Baseline videos a week old and read then. */
	baseCounted: number;
	/** When the next test video turns a week old, ms; null when none is waiting. */
	nextAt: number | null;
}

export interface FormatComparison {
	test: Release[];
	baseline: Release[];
	/** Of the baseline, how many came from before the test began. */
	reachedBack: number;
	/** When the test's first video went out, ms; null with none. */
	start: number | null;
	platforms: StatPlatform[];
	kinds: VideoKind[];
	metrics: MetricResult[];
	/** Metrics the format did better and worse on; equal ones are neither. */
	better: number;
	worse: number;
	verdict: FormatVerdict | null;
	confidence: Confidence;
}

/** Counted at all: public, not hidden, not gone. */
function eligible(r: Release): boolean {
	return r.privacy === 'public' && !r.hidden && !r.gone;
}

/** A week old by now, so its numbers at the week are in. */
function matured(r: Release, now: number): boolean {
	return r.at + FORMAT_AGE_MS <= now;
}

/** A matured release with views read at the week on one of the platforms. */
function readable(r: Release, platforms: StatPlatform[]): boolean {
	return platforms.some((p) => {
		const post = r.posts[p];
		return post ? viewsAt(post, post.at + FORMAT_AGE_MS) !== null : false;
	});
}

/**
 * The videos made the usual way to set against the test's: as many as it
 * has, from the ones since it began (nearest a test video first), then
 * reaching back before it began, newest first. Only the test's kinds, on one
 * of its platforms, in no test, and — once a week old — read at the week.
 */
export function pickBaseline(
	test: Release[],
	candidates: Release[],
	platforms: StatPlatform[],
	until: number,
	now: number
): { baseline: Release[]; reachedBack: number } {
	if (!test.length) return { baseline: [], reachedBack: 0 };
	const start = Math.min(...test.map((r) => r.at));
	const kinds = new Set(test.map((r) => r.kind));
	const pool = candidates.filter(
		(r) =>
			eligible(r) &&
			kinds.has(r.kind) &&
			platforms.some((p) => r.posts[p]) &&
			r.at <= until &&
			(!matured(r, now) || readable(r, platforms))
	);
	const nearest = (r: Release) => Math.min(...test.map((t) => Math.abs(t.at - r.at)));
	const during = pool.filter((r) => r.at >= start).sort((a, b) => nearest(a) - nearest(b) || b.at - a.at);
	const before = pool.filter((r) => r.at < start).sort((a, b) => b.at - a.at);
	const n = test.length;
	const byTime = (list: Release[]) => [...list].sort((a, b) => a.at - b.at);
	if (during.length >= n) return { baseline: byTime(during.slice(0, n)), reachedBack: 0 };
	const back = before.slice(0, n - during.length);
	return { baseline: byTime([...during, ...back]), reachedBack: back.length };
}

function verdictOf(ratio: number | null, margin: number, lowerBetter: boolean): FormatVerdict | null {
	if (ratio === null || !Number.isFinite(ratio)) return null;
	if (ratio > 1 + margin) return lowerBetter ? 'worse' : 'better';
	if (ratio < 1 - margin) return lowerBetter ? 'better' : 'worse';
	return 'equal';
}

/** Each matured release's post on a platform, with its value; nulls left out. */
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

/** A count: each platform's median per video, added up over the platforms both sides have one for. */
function countMetric(
	metric: FormatMetric,
	test: Release[],
	base: Release[],
	platforms: StatPlatform[],
	read: (post: Post) => number | null,
	atAge: boolean,
	middle: (values: number[]) => number | null = median
): MetricResult {
	const parts: PlatformPart[] = [];
	let t = 0;
	let b = 0;
	let any = false;
	for (const p of platforms) {
		const tv = values(test, p, read);
		const bv = values(base, p, read);
		const tm = middle(tv);
		const bm = middle(bv);
		parts.push({ platform: p, test: tm, base: bm, testCount: tv.length, baseCount: bv.length });
		if (tm !== null && bm !== null) {
			t += tm;
			b += bm;
			any = true;
		}
	}
	const ratio = any && b > 0 ? t / b : any && t === 0 ? 1 : null;
	return {
		metric,
		test: any ? t : null,
		base: any ? b : null,
		ratio,
		verdict: verdictOf(ratio, FORMAT_MARGIN, false),
		rate: false,
		atAge,
		lowerBetter: false,
		parts
	};
}

/** Likes and comments per view at the week, pooled over the side's posts on these platforms, %. */
function engagedOf(releases: Release[], platforms: StatPlatform[]): { rate: number | null; count: number } {
	let engaged = 0;
	let views = 0;
	let count = 0;
	for (const r of releases) {
		for (const p of platforms) {
			const post = r.posts[p];
			if (!post) continue;
			const at = post.at + FORMAT_AGE_MS;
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
		return { platform: p, test: tp.rate, base: bp.rate, testCount: tp.count, baseCount: bp.count };
	});
	const ratio = t.rate !== null && b.rate !== null && b.rate > 0 ? t.rate / b.rate : t.rate === 0 && b.rate === 0 ? 1 : null;
	return {
		metric,
		test: t.rate,
		base: b.rate,
		ratio,
		verdict: verdictOf(ratio, opts.margin, opts.lowerBetter),
		rate: true,
		atAge: opts.atAge,
		lowerBetter: opts.lowerBetter,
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

/** How far the comparison can be trusted yet, from how many videos on each side are a week old. */
export function confidenceOf(test: Release[], baseline: Release[], platforms: StatPlatform[], now: number): Confidence {
	const counted = test.filter((r) => matured(r, now) && readable(r, platforms)).length;
	const baseCounted = baseline.filter((r) => matured(r, now) && readable(r, platforms)).length;
	const waiting = test.filter((r) => !matured(r, now)).map((r) => r.at + FORMAT_AGE_MS);
	const nextAt = waiting.length ? Math.min(...waiting) : null;
	const n = Math.min(counted, baseCounted);
	const share = test.length ? counted / test.length : 0;
	const level: ConfidenceLevel = n === 0 ? 'early' : n < 3 ? 'low' : n < 8 || share < 0.8 ? 'medium' : 'high';
	return { level, counted, total: test.length, baseCounted, nextAt };
}

/**
 * A test's videos against the brand's others. `releases` are the brand's
 * releases as the Dashboard builds them (hidden and gone ones marked),
 * `testOf` which test each is in (membership), `until` the end of the test
 * (its completion, else now).
 */
export function compareFormat(
	testId: string,
	releases: Release[],
	testOf: (release: Release) => string,
	until: number,
	now: number
): FormatComparison {
	const test = releases.filter((r) => testOf(r) === testId && eligible(r)).sort((a, b) => a.at - b.at);
	const platforms = STAT_PLATFORMS.filter((p) => test.some((r) => r.posts[p]));
	const kinds = [...new Set(test.map((r) => r.kind))];
	const candidates = releases.filter((r) => !testOf(r));
	const { baseline, reachedBack } = pickBaseline(test, candidates, platforms, until, now);

	const ripe = (list: Release[]) => list.filter((r) => matured(r, now));
	const t = ripe(test);
	const b = ripe(baseline);
	const atWeek = (read: (post: Post, at: number) => number | null) => (post: Post) => read(post, post.at + FORMAT_AGE_MS);

	const metrics: MetricResult[] = [
		countMetric('views', t, b, platforms, atWeek((post, at) => viewsAt(post, at)), true),
		countMetric('likes', t, b, platforms, atWeek((post, at) => counterAt(post, 'likes', at)), true),
		// Followers per video are few and mostly 0, where a median says nothing: an average.
		countMetric('followers', t, b, platforms, (post) => post.followers, false, mean),
		rateMetric('skip', t, b, platforms, skipOf, { atAge: false, lowerBetter: true, margin: SKIP_MARGIN }),
		rateMetric('engaged', t, b, platforms, engagedOf, { atAge: true, lowerBetter: false, margin: FORMAT_MARGIN })
	];
	const better = metrics.filter((m) => m.verdict === 'better').length;
	const worse = metrics.filter((m) => m.verdict === 'worse').length;
	const judged = metrics.some((m) => m.verdict !== null);
	return {
		test,
		baseline,
		reachedBack,
		start: test.length ? test[0].at : null,
		platforms,
		kinds,
		metrics,
		better,
		worse,
		verdict: !judged ? null : better > worse ? 'better' : worse > better ? 'worse' : 'equal',
		confidence: confidenceOf(test, baseline, platforms, now)
	};
}

/** The confidence meter's words. */
export function confidenceWords(c: Confidence, formatDate: (ms: number) => string): string {
	if (c.total === 0) return 'No video in this test yet.';
	const of = `${c.counted} of ${c.total} test ${c.total === 1 ? 'video is' : 'videos are'} a week old`;
	const next = c.nextAt !== null ? ` · next on ${formatDate(c.nextAt)}` : '';
	if (c.level === 'early') return `Too early to tell: no test video is a week old yet${next}.`;
	const base = c.baseCounted < c.counted ? ` · only ${c.baseCounted} to compare with` : '';
	return `${of}${base}${next}.`;
}

export const CONFIDENCE_LABELS: Record<ConfidenceLevel, string> = {
	early: 'Too early',
	low: 'Low',
	medium: 'Medium',
	high: 'High'
};
