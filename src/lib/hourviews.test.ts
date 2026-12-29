import { describe, expect, it } from 'vitest';
import { HOUR_MS, UNREAD_SLOW_MS, gainedIn, hourOf, hourRows, releaseStamp } from './hourviews';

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
