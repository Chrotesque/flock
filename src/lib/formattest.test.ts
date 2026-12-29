import { describe, expect, it } from 'vitest';
import {
	ageWords,
	bestOn,
	brandTests,
	compareStyles,
	conclusionProblem,
	freeColour,
	membership,
	leaderOf,
	nameProblem,
	rankStyles,
	readFormatTest,
	standings,
	testByName,
	videoValue,
	COMPARE_AGES,
	FORMAT_AGE_MS,
	STANDARD,
	type FormatTest
} from './formattest';
import type { Post, Release, StatPlatform } from './releases';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 17, 12);

/** A post read from release on: `views` and `likes` at the week, `skip` as it stands. */
function post(platform: StatPlatform, at: number, views: number, likes = 0, extra: Partial<Post> = {}): Post {
	return {
		platform,
		record: `${platform}-${at}`,
		id: `${platform}-${at}`,
		url: '',
		at,
		views: views * 2,
		likes: likes * 2,
		comments: 0,
		followers: null,
		samples: [
			[at + 60_000, 0],
			[at + FORMAT_AGE_MS - 1000, views],
			[at + FORMAT_AGE_MS + DAY, views * 2]
		],
		counts: [
			[at + FORMAT_AGE_MS - 1000, likes, 0],
			[at + FORMAT_AGE_MS + DAY, likes * 2, 0]
		],
		...extra
	};
}

function rel(key: string, daysAgo: number, views: number, opts: Partial<Release> & { likes?: number; platforms?: StatPlatform[] } = {}): Release {
	const at = NOW - daysAgo * DAY;
	const platforms = opts.platforms ?? ['youtube'];
	return {
		key,
		title: key,
		at,
		kind: 'short',
		privacy: 'public',
		duration: 30,
		thumb: '',
		posts: Object.fromEntries(platforms.map((p) => [p, post(p, at, views, opts.likes ?? 0)])),
		links: {},
		job: opts.job ?? key,
		matched: '',
		...opts
	};
}

describe('format tests', () => {
	it('reads a row field by field', () => {
		const t = readFormatTest({ id: 'a', brand: 'b', name: 'Hook', colour: 'nope', status: 'x' });
		expect(t.colour).toBe('blue');
		expect(t.status).toBe('active');
		expect(t.completed_at).toBe('');
	});

	it('refuses an empty or taken name, case aside, within the brand', () => {
		const tests = [readFormatTest({ id: '1', brand: 'b', name: 'Voice over' })];
		expect(nameProblem(' ', tests, 'b')).not.toBe('');
		expect(nameProblem('voice OVER', tests, 'b')).not.toBe('');
		expect(nameProblem('voice over', tests, 'other')).toBe('');
		expect(nameProblem('Voice over', tests, 'b', '1')).toBe('');
	});

	it('lists running tests first and finds one by name', () => {
		const tests: FormatTest[] = [
			readFormatTest({ id: '1', brand: 'b', name: 'Old', status: 'completed', completed_at: '2026-11-01', created: '2026-10-01' }),
			readFormatTest({ id: '2', brand: 'b', name: 'New  hook', created: '2026-12-01' }),
			readFormatTest({ id: '3', brand: 'c', name: 'Other', created: '2026-12-02' })
		];
		expect(brandTests(tests, 'b').map((t) => t.id)).toEqual(['2', '1']);
		expect(testByName(tests, 'b', 'new hook')?.id).toBe('2');
		expect(testByName(tests, 'b', 'old')).toBeNull();
		expect(freeColour(tests)).toBe('red');
	});

	it('puts a submission in the test any of its uploads is in', () => {
		const testOf = membership([
			{ job: 'j1', formatTest: 't' },
			{ job: 'j2', submission: 's', formatTest: 'u' },
			{ job: 'j3', submission: 's' }
		]);
		expect(testOf({ job: 'j1' })).toBe('t');
		expect(testOf({ job: 'j3', submission: 's' })).toBe('u');
		expect(testOf({ job: 'x' })).toBe('');
	});

	it('takes a conclusion only with words in it', () => {
		expect(conclusionProblem('  \n ')).not.toBe('');
		expect(conclusionProblem('Shorter hooks keep people.')).toBe('');
		expect(readFormatTest({ id: 'a' }).conclusion).toBe('');
	});

	const inTest = (id: string, list: Release[]) => list.map((t) => ({ job: t.job, formatTest: id }));
	const at = (now: number, ageDays = 7) => ({ until: now, now, ageDays });

	it('takes every usual video since the first test began, and reaches back only when short', () => {
		const test = [rel('t1', 30, 100), rel('t2', 20, 100), rel('t3', 10, 100)];
		const testOf = membership(inTest('X', test));
		const before = [rel('b1', 40, 1), rel('b2', 60, 1), rel('b3', 35, 1)];
		const few = standings(['X'], [...test, rel('d1', 25, 1), rel('d2', 2, 1), ...before], testOf, at(NOW));
		expect(few.standard.videos.map((r) => r.key)).toEqual(['b3', 'd1', 'd2']);
		expect(few.reachedBack).toBe(1);
		expect(few.standard.counted.map((r) => r.key)).toEqual(['b3', 'd1']);

		const many = [rel('m1', 29, 1), rel('m2', 21, 1), rel('m3', 15, 1), rel('m4', 1, 1)];
		const s = standings(['X'], [...test, ...many, ...before], testOf, at(NOW));
		expect(s.standard.videos).toHaveLength(4);
		expect(s.reachedBack).toBe(0);
	});

	it('leaves out other kinds, private and hidden videos, and those after the end', () => {
		const test = [rel('t1', 20, 100)];
		const pool = [
			rel('long', 19, 1, { kind: 'long' }),
			rel('priv', 19, 1, { privacy: 'private' }),
			rel('hid', 19, 1, { hidden: true }),
			rel('late', 2, 1),
			{ ...rel('unread', 30, 1), posts: { youtube: { ...post('youtube', NOW - 30 * DAY, 1), samples: [] } } },
			rel('ok', 25, 1)
		];
		const s = standings(['X'], [...test, ...pool], membership(inTest('X', test)), { until: NOW - 5 * DAY, now: NOW });
		expect(s.standard.videos.map((r) => r.key)).toEqual(['ok']);
	});

	it('counts what is out, old enough and still scheduled for each style', () => {
		const test = [rel('t1', 20, 1), rel('t2', 3, 1), rel('t3', -2, 1, { privacy: 'private' })];
		const usual = [rel('u1', 15, 1), rel('u2', -1, 1, { privacy: 'private' })];
		const s = standings(['X', 'empty'], [...test, ...usual], membership(inTest('X', test)), at(NOW));
		const [x, empty] = s.tests;
		expect([x.videos.length, x.counted.length, x.waiting, x.coming]).toEqual([2, 1, 1, 1]);
		expect(x.nextAt).toBe(test[1].at + FORMAT_AGE_MS);
		expect(s.standard.coming).toBe(1);
		expect(empty.videos).toHaveLength(0);
		expect(compareStyles(s, 'empty').verdict).toBeNull();
	});

	it('compares at the week, by median, and calls a format better', () => {
		const tests = ['a', 'b', 'c', 'd'].map((k, i) => rel(`t${k}`, 40 - i * 5, 2000, { likes: 100 }));
		const base = ['a', 'b', 'c', 'd'].map((k, i) => rel(`b${k}`, 38 - i * 5, 1000, { likes: 20 }));
		const s = standings(['X'], [...tests, ...base], membership(inTest('X', tests)), at(NOW));
		const c = compareStyles(s, 'X');
		expect(c.metrics.views).toMatchObject({ test: 2000, base: 1000, ratio: 2, verdict: 'better' });
		expect(c.metrics.engaged.test).toBeCloseTo(5);
		expect(c.verdict).toBe('better');
		expect(c.confidence).toMatchObject({ level: 'medium', counted: 4 });
		expect(compareStyles(s, STANDARD).metrics.views).toMatchObject({ test: 1000, ratio: 1, verdict: 'equal' });
		expect(videoValue(tests[0], 'views', ['youtube'], 7)).toEqual({ value: 2000, missing: [] });
	});

	it('ranks tests against Standard and sets them against each other', () => {
		const a = [rel('a1', 20, 1500), rel('a2', 18, 1500), rel('a3', 16, 1500)];
		const b = [rel('b1', 19, 600), rel('b2', 17, 600), rel('b3', 15, 600)];
		const young = [rel('y1', 1, 9000)];
		const usual = [rel('u1', 14, 1000), rel('u2', 13, 1000), rel('u3', 12, 1000)];
		const testOf = membership([...inTest('A', a), ...inTest('B', b), ...inTest('Y', young)]);
		const s = standings(['Y', 'B', 'A'], [...a, ...b, ...young, ...usual], testOf, at(NOW));
		const results = [STANDARD, 'Y', 'B', 'A'].map((id) => compareStyles(s, id));
		expect(rankStyles(results, 'views').map((r) => r.id)).toEqual(['A', STANDARD, 'B', 'Y']);
		expect(leaderOf(results, 'views')).toMatchObject({ kind: 'test', id: 'A', ratio: 1.5 });
		expect(bestOn(results, 'views')).toBe('A');
		expect(bestOn(results.filter((r) => r.id !== 'A'), 'views')).toBe(STANDARD);
		expect(bestOn(results, 'followers')).toBeNull();
		expect(compareStyles(s, 'B', 'A').metrics.views).toMatchObject({ ratio: 0.4, verdict: 'worse' });
		const only = (id: string) => leaderOf([compareStyles(s, STANDARD), compareStyles(s, id)], 'views').kind;
		expect(only('B')).toBe('standard');
		expect(only('Y')).toBe('early');
	});

	it('names every age it offers', () => {
		expect(COMPARE_AGES.map(ageWords)).toEqual(['a day old', '3 days old', 'a week old', 'two weeks old', 'a month old']);
	});

	it('counts a young video at a younger age', () => {
		const early = (key: string, daysAgo: number, views: number) => {
			const r = rel(key, daysAgo, views);
			r.posts.youtube!.samples = [[r.at + 60_000, views]];
			return r;
		};
		const test = [early('t1', 2, 300)];
		const all = [...test, early('u1', 1.5, 100)];
		const testOf = membership(inTest('X', test));
		expect(compareStyles(standings(['X'], all, testOf, at(NOW)), 'X').confidence.level).toBe('early');
		expect(compareStyles(standings(['X'], all, testOf, at(NOW, 1)), 'X').metrics.views.ratio).toBe(3);
	});

	it('takes the middle of whole videos, leaving out one that lacks a platform', () => {
		const both: StatPlatform[] = ['youtube', 'tiktok'];
		const mixed = (key: string, daysAgo: number, yt: number, tt: number) => {
			const r = rel(key, daysAgo, yt, { platforms: both });
			r.posts.tiktok = post('tiktok', r.at, tt);
			return r;
		};
		const tests = [mixed('t1', 20, 300, 600), mixed('t2', 19, 1200, 300), mixed('t3', 18, 1000, 500), rel('lone', 17, 9000)];
		const base = [mixed('b1', 16, 500, 500)];
		const s = standings(['X'], [...tests, ...base], membership(inTest('X', tests)), at(NOW));
		// 900, 1500 and 1500: a video's own total, not the platforms' medians added up (1,600).
		expect(compareStyles(s, 'X').metrics.views).toMatchObject({ test: 1500, base: 1000 });
		expect(videoValue(tests[3], 'views', both, 7)).toEqual({ value: 9000, missing: ['tiktok'] });
	});

	it('sums each platform only where both sides have it', () => {
		const tests = [rel('t1', 20, 500, { platforms: ['youtube', 'instagram'] })];
		const base = [rel('b1', 22, 400, { platforms: ['youtube'] })];
		const s = standings(['X'], [...tests, ...base], membership(inTest('X', tests)), at(NOW));
		expect(compareStyles(s, 'X').metrics.views).toMatchObject({ test: 500, base: 400, verdict: 'better' });
	});
});
