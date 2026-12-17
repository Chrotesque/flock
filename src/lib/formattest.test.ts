import { describe, expect, it } from 'vitest';
import {
	brandTests,
	compareFormat,
	confidenceOf,
	freeColour,
	membership,
	nameProblem,
	pickBaseline,
	readFormatTest,
	testByName,
	FORMAT_AGE_MS,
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

	it('takes the nearest videos since the start, then reaches back newest first', () => {
		const test = [rel('t1', 30, 100), rel('t2', 20, 100), rel('t3', 10, 100)];
		const during = [rel('d1', 25, 1), rel('d2', 2, 1)];
		const before = [rel('b1', 40, 1), rel('b2', 60, 1), rel('b3', 35, 1)];
		const { baseline, reachedBack } = pickBaseline(test, [...during, ...before], ['youtube'], NOW, NOW);
		expect(baseline.map((r) => r.key)).toEqual(['b3', 'd1', 'd2']);
		expect(reachedBack).toBe(1);

		const many = [rel('m1', 29, 1), rel('m2', 21, 1), rel('m3', 15, 1), rel('m4', 1, 1)];
		expect(pickBaseline(test, many, ['youtube'], NOW, NOW).baseline.map((r) => r.key)).toEqual(['m1', 'm2', 'm3']);
	});

	it('leaves out other kinds, private, hidden and unread videos, and those after the end', () => {
		const test = [rel('t1', 20, 100)];
		const pool = [
			rel('long', 19, 1, { kind: 'long' }),
			rel('priv', 19, 1, { privacy: 'private' }),
			rel('hid', 19, 1, { hidden: true }),
			rel('late', 2, 1),
			{ ...rel('unread', 30, 1), posts: { youtube: { ...post('youtube', NOW - 30 * DAY, 1), samples: [] } } },
			rel('ok', 25, 1)
		];
		expect(pickBaseline(test, pool, ['youtube'], NOW - 5 * DAY, NOW).baseline.map((r) => r.key)).toEqual(['ok']);
	});

	it('compares at the week, by median, and calls a format better', () => {
		const tests = ['a', 'b', 'c', 'd'].map((k, i) => rel(`t${k}`, 40 - i * 5, 2000, { likes: 100 }));
		const base = ['a', 'b', 'c', 'd'].map((k, i) => rel(`b${k}`, 38 - i * 5, 1000, { likes: 20 }));
		const all = [...tests, ...base];
		const testOf = membership(tests.map((t) => ({ job: t.job, formatTest: 'X' })));
		const c = compareFormat('X', all, testOf, NOW, NOW);
		const views = c.metrics.find((m) => m.metric === 'views')!;
		expect(views.test).toBe(2000);
		expect(views.base).toBe(1000);
		expect(views.verdict).toBe('better');
		expect(c.metrics.find((m) => m.metric === 'engaged')!.test).toBeCloseTo(5);
		expect(c.verdict).toBe('better');
		expect(c.confidence.counted).toBe(4);
	});

	it('waits for a test video younger than a week', () => {
		const test = [rel('t1', 3, 100)];
		const base = [rel('b1', 30, 100)];
		const c = confidenceOf(test, base, ['youtube'], NOW);
		expect(c.level).toBe('early');
		expect(c.nextAt).toBe(test[0].at + FORMAT_AGE_MS);
	});

	it('sums each platform only where both sides have it', () => {
		const tests = [rel('t1', 20, 500, { platforms: ['youtube', 'instagram'] })];
		const base = [rel('b1', 22, 400, { platforms: ['youtube'] })];
		const testOf = membership([{ job: 't1', formatTest: 'X' }]);
		const views = compareFormat('X', [...tests, ...base], testOf, NOW, NOW).metrics[0];
		expect(views.test).toBe(500);
		expect(views.base).toBe(400);
		expect(views.verdict).toBe('better');
	});
});
