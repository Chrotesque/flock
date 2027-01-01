import { describe, expect, it } from 'vitest';
import { coverHistory, lookKeys, marksThatHeld } from './coverhistory';

const MIN = 60_000;
const keys = (list: { key: string }[]) => list.map((c) => c.key);

describe('coverHistory', () => {
	it('has the upload cover on until something replaced it', () => {
		const h = coverHistory([{ key: 'a', at: [] }, { key: 'up', at: [0] }]);
		expect(h.active?.key).toBe('up');
		expect(keys(h.unused)).toEqual(['a']);
		expect(h.before).toEqual([]);
	});

	it('sorts what was on by when it was replaced', () => {
		const h = coverHistory([
			{ key: 'a', at: [100 * MIN] },
			{ key: 'b', at: [200 * MIN] },
			{ key: 'c', at: [] },
			{ key: 'up', at: [0] }
		]);
		expect(h.active).toMatchObject({ key: 'b', since: 200 * MIN, until: null });
		expect(keys(h.before)).toEqual(['a', 'up']);
		expect(h.before.map((c) => c.until)).toEqual([200 * MIN, 100 * MIN]);
		expect(keys(h.unused)).toEqual(['c']);
	});

	it('takes a picture kept twice for one, and one put back for the one on', () => {
		const h = coverHistory([
			{ key: 'a', at: [100 * MIN], id: 'later' },
			{ key: 'up', at: [0], id: 'upload' },
			{ key: 'a', at: [101 * MIN], id: 'asked' },
			{ key: 'up', at: [300 * MIN], id: 'asked again' }
		]);
		expect(h.active?.pictures.map((p) => p.id)).toEqual(['upload', 'asked again']);
		expect(keys(h.before)).toEqual(['a']);
		expect(h.before[0]).toMatchObject({ since: 101 * MIN, until: 300 * MIN });
	});

	it('knows no active cover when the last change has no picture', () => {
		const pictures = [{ key: 'a', at: [100 * MIN] }, { key: 'up', at: [0] }];
		expect(coverHistory(pictures, [100 * MIN + 500]).active?.key).toBe('a');
		const h = coverHistory(pictures, [200 * MIN]);
		expect(h.active).toBeNull();
		expect(keys(h.before)).toEqual(['a', 'up']);
	});
});

it('drops the marks of changes that are not done', () => {
	expect(marksThatHeld([100 * MIN, 500 * MIN], [500 * MIN - 300])).toEqual([100 * MIN]);
});

it('tells pictures apart by their look', () => {
	const look = (...rgb: number[]) => [...rgb, 255, ...rgb, 255];
	const keys = lookKeys([
		{ id: 'later', look: look(200, 100, 0) },
		{ id: 'other', look: look(160, 60, 40) },
		{ id: 'saved anew', look: look(201, 99, 1) },
		{ id: 'unread', look: null },
		{ id: 'unread too', look: null }
	]);
	expect([...keys.values()]).toEqual(['later', 'other', 'later', 'unread', 'unread too']);
});
