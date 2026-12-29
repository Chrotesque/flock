import { describe, expect, it } from 'vitest';
import { HOUR_MS, UNREAD_SLOW_MS, gainedIn, hourOf, hourRows, laterViews, listedViews, releaseStamp, sharePercent } from './hourviews';

const T = Date.parse('2026-12-28T13:00:00Z');
const at = (h: number) => T + h * HOUR_MS;
const iso = (h: number) => new Date(at(h)).toISOString();
const post = (samples: [number, number][]) => ({ at: T, samples: samples.map(([h, v]): [number, number] => [at(h), v]) });

describe('hourRows', () => {
	it('gives the views gained in each hour, and stops at now', () => {
		const rows = hourRows(post([[0.1, 5], [0.9, 40], [1.5, 60], [2.2, 61]]), at(2.5));
		expect(rows.map((r) => r.views)).toEqual([40, 20, 1]);
		expect(rows.map((r) => r.running)).toEqual([false, false, true]);
	});

	it('does not know an hour before the first read, nor credit it to a later one', () => {
		expect(hourRows(post([[2.5, 100], [3.5, 110]]), at(4)).map((r) => r.views)).toEqual([null, null, null, 10]);
	});

	it('lists 14 hours at most, and none before release', () => {
		expect(hourRows(post([[0.1, 1]]), at(100))).toHaveLength(14);
		expect(hourRows(post([[0.1, 1]]), at(-1))).toEqual([]);
	});
});

describe('gainedIn', () => {
	const p = post([[0.1, 5], [3.5, 50]]);
	it('tells an hour not read from a quiet one', () => {
		const runs = [{ from: iso(-5), to: iso(1.2) }, { from: iso(3), to: iso(9) }];
		expect(gainedIn(p, at(1), at(2), runs)).toBeNull();
		expect(gainedIn(p, at(1), at(2), [{ from: iso(-5), to: iso(9) }])).toBe(0);
		expect(gainedIn(p, at(3), at(4), runs)).toBe(45);
	});
	it('bridges a worker restart, and says nothing of the time before the first run kept', () => {
		expect(gainedIn(p, at(1), at(2), [{ from: iso(-5), to: iso(1.5) }, { from: iso(1.55), to: iso(9) }])).toBe(0);
		expect(gainedIn(p, at(1), at(2), [{ from: iso(20), to: iso(30) }])).toBe(0);
	});
});

it('listedViews sums the listed hours, unread ones included, up to now', () => {
	const p = post([[0.1, 5], [13.5, 50], [20, 80]]);
	expect(listedViews(p, at(40))).toBe(50);
	expect(listedViews(p, at(2))).toBe(5);
	expect(listedViews(post([[20, 80]]), at(40))).toBeNull();
});

describe('laterViews', () => {
	const p = post([[0.1, 5], [13.5, 50], [20, 80], [30, 95]]);
	it('gives the views and hours since the listed ones', () => {
		expect(laterViews(p, at(40))).toEqual({ hours: 26, views: 45, share: 45 / 95 });
		expect(laterViews(p, at(14.2))).toEqual({ hours: 1, views: 0, share: 0 });
	});
	it('is nothing before they are over, and unknown for a post first read later', () => {
		expect(laterViews(p, at(14))).toBeNull();
		expect(laterViews(post([[20, 80], [30, 95]]), at(40))).toEqual({ hours: 26, views: null, share: null });
	});
	it('gives them as a share of all views: 80 in the list and 20 later is 20%', () => {
		expect(sharePercent(laterViews(post([[1, 80], [20, 100]]), at(30))!.share!)).toBe('20%');
		expect(laterViews(post([[1, 0]]), at(30))?.share).toBeNull();
		expect([0, 0.001, 0.996, 1].map(sharePercent)).toEqual(['0%', '<1%', '>99%', '100%']);
	});
});

it('allows a platform read every ten minutes a missed read', () => {
	const p = post([[0.1, 5]]);
	const runs = [{ from: iso(-5), to: iso(1.75) }];
	expect(gainedIn(p, at(1), at(2), runs)).toBeNull();
	expect(gainedIn(p, at(1), at(2), runs, UNREAD_SLOW_MS)).toBe(0);
});

it('releaseStamp gives the day and the time to the second', () => {
	expect(releaseStamp(new Date(2026, 11, 6, 6, 3, 2).getTime())).toBe('06.12.26, 06:03:02');
	expect(releaseStamp(new Date(2026, 11, 26, 18, 30, 22).getTime())).toBe('26.12.26, 18:30:22');
});

it('hourOf counts from 1', () => {
	expect(hourOf(T, at(0))).toBe(1);
	expect(hourOf(T, at(3.05))).toBe(4);
	expect(hourOf(T, at(-1))).toBe(0);
});
