import { describe, expect, it, vi } from 'vitest';

vi.mock('./pb', () => ({ PB_URL: 'http://pb.test' }));

import { covers, dayEdge, frontier, joinNewest, lookAt, NOTHING, pbTime, reaches, RowPicker, rowTime, type BrandView } from './newest';

describe('RowPicker', () => {
	const rows = [
		{ id: 'a', title: 'A "quoted" } brace { and \\ slash', data: { deep: [{ x: 1 }, {}] } },
		{ id: 'b', title: 'Grüße 🦉', history: [[1, 2]] },
		{ id: 'c' }
	];
	const body = JSON.stringify({ items: rows, page: 1, perPage: 1000, totalItems: -1 });

	it('gives every row however the body is cut up', () => {
		for (const size of [1, 2, 3, 7, 50, body.length]) {
			const picker = new RowPicker();
			const out: unknown[] = [];
			for (let i = 0; i < body.length; i += size) out.push(...picker.push(body.slice(i, i + size)));
			expect(out).toEqual(rows);
		}
	});

	it('hands a row over as soon as it is complete', () => {
		const picker = new RowPicker();
		expect(picker.push('{"page":1,"items":[{"id":"a"},{"id":')).toEqual([{ id: 'a' }]);
		expect(picker.push('"b"}')).toEqual([{ id: 'b' }]);
		expect(picker.push(']}')).toEqual([]);
	});

	it('gives nothing for an empty list', () => {
		expect(new RowPicker().push('{"items":[],"page":1}')).toEqual([]);
	});
});

describe('moments', () => {
	it('reads and writes them as PocketBase does', () => {
		const at = Date.UTC(2027, 0, 1, 9, 14, 42);
		expect(pbTime(at)).toBe('2027-01-01 09:14:42.000Z');
		expect(rowTime(pbTime(at))).toBe(at);
		expect(rowTime('')).toBeNaN();
	});
});

describe('frontier and dayEdge', () => {
	const at = (d: number, h: number) => new Date(2027, 0, d, h).getTime();

	it('is where the slowest read has come to', () => {
		expect(frontier([{ at: 5, done: false }, { at: 9, done: false }])).toBe(9);
		expect(frontier([{ at: 5, done: false }, { at: 9, done: true }])).toBe(5);
		expect(frontier([{ at: 5, done: false, lead: 10 }, { at: 9, done: false }])).toBe(15);
		expect(frontier([{ at: Infinity, done: false }, { at: 9, done: false }])).toBe(Infinity);
		expect(frontier([{ at: 5, done: true }])).toBe(-Infinity);
	});

	it('shows a day only once a post paired with its first hours is in', () => {
		expect(dayEdge(at(3, 12))).toBe(at(4, 0));
		expect(dayEdge(at(2, 20))).toBe(at(3, 0));
		expect(dayEdge(at(2, 21))).toBe(at(3, 0));
		expect(dayEdge(at(2, 22))).toBe(at(4, 0));
		expect(dayEdge(-Infinity)).toBe(-Infinity);
		expect(dayEdge(Infinity)).toBe(Infinity);
	});
});

describe('what a brand may show', () => {
	const now = 1_000_000_000;
	const view = (over: Partial<BrandView>): BrandView => ({ ...NOTHING, ...over });

	it('greys out old numbers and lights up the days read again', () => {
		const old = view({ whole: true, edge: -Infinity, readAt: now - 3_600_000 });
		expect(lookAt(old, 50, now)).toBe('old');
		expect(lookAt({ ...old, reviving: true, fresh: 40 }, 50, now)).toBe('lit');
		expect(lookAt({ ...old, reviving: true, fresh: 60 }, 50, now)).toBe('old');
		expect(lookAt(view({ whole: true, readAt: now - 1000 }), 50, now)).toBe('');
		expect(lookAt(NOTHING, 50, now)).toBe('');
	});

	it('knows which days are in', () => {
		expect(reaches(NOTHING, 50)).toBe(false);
		expect(reaches(view({ edge: 40 }), 50)).toBe(true);
		expect(reaches(view({ edge: 60 }), 50)).toBe(false);
		expect(reaches(view({ whole: true }), 50)).toBe(true);
		expect(covers(view({ window: [10, 90] }), 20, 80)).toBe(true);
		expect(covers(view({ window: [10, 90] }), 20, 95)).toBe(false);
	});
});

describe('joinNewest', () => {
	const row = (id: string, created: string) => ({ id, created });
	it('puts what was read over what was held, each once', () => {
		const held = [row('b', '2'), row('a', '1')];
		expect(joinNewest([row('c', '3'), row('b', '2')], held, 10).map((r) => r.id)).toEqual(['c', 'b', 'a']);
		expect(joinNewest([row('c', '3')], [row('d', '4'), ...held], 3).map((r) => r.id)).toEqual(['d', 'c', 'b']);
	});
});
