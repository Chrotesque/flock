import { describe, expect, it } from 'vitest';
import {
	brandKey,
	brandNameProblem,
	brandSettingKey,
	nextBrandName,
	orderBrands,
	rowsToAdopt, pickedBrands, pickedWords, readBrandPicks, toggledBrands } from './brands';
import type { Brand } from './types';

const brand = (id: string, name: string, sort_order = 0): Brand => ({ id, name, sort_order, accounts: {} });

describe('brandNameProblem', () => {
	const brands = [brand('a', 'Acme'), brand('b', 'North Star')];

	it('accepts a new name', () => {
		expect(brandNameProblem('Studio', brands)).toBe('');
	});

	it('refuses an empty name', () => {
		expect(brandNameProblem('   ', brands)).not.toBe('');
	});

	it('refuses a name another brand has, ignoring case and outer spaces', () => {
		expect(brandNameProblem('  acme ', brands)).not.toBe('');
	});

	it('lets a brand keep its own name', () => {
		expect(brandNameProblem('ACME', brands, 'a')).toBe('');
	});

	it('refuses an overlong name', () => {
		expect(brandNameProblem('x'.repeat(121), brands)).not.toBe('');
	});
});

describe('nextBrandName', () => {
	it('takes the stem when it is free', () => {
		expect(nextBrandName([brand('a', 'Acme')])).toBe('New brand');
	});

	it('numbers past the ones taken', () => {
		expect(nextBrandName([brand('a', 'new brand'), brand('b', 'New brand 2')])).toBe('New brand 3');
	});
});

describe('orderBrands', () => {
	it('sorts by order, then name', () => {
		const sorted = orderBrands([brand('a', 'B', 1), brand('b', 'Z', 0), brand('c', 'A', 1)]);
		expect(sorted.map((b) => b.id)).toEqual(['b', 'c', 'a']);
	});
});

describe('keys', () => {
	it('lowercases and trims for comparison', () => {
		expect(brandKey('  North STAR ')).toBe('north star');
	});

	it('suffixes per-brand settings with the brand id', () => {
		expect(brandSettingKey('templates', 'abc')).toBe('templates:abc');
	});
});

describe('rowsToAdopt', () => {
	const platforms = ['youtube', 'instagram', 'tiktok', 'facebook'] as const;

	it('adopts every brandless row for a brand that has none', () => {
		const rows = [
			{ id: '1', brand: '', platform: 'youtube' },
			{ id: '2', brand: '', platform: 'tiktok' }
		];
		expect(rowsToAdopt(rows, 'B', platforms).map((r) => r.id)).toEqual(['1', '2']);
	});

	it('skips platforms the brand already has a row for', () => {
		const rows = [
			{ id: '1', brand: 'B', platform: 'youtube' },
			{ id: '2', brand: '', platform: 'youtube' },
			{ id: '3', brand: '', platform: 'instagram' }
		];
		expect(rowsToAdopt(rows, 'B', platforms).map((r) => r.id)).toEqual(['3']);
	});

	it('adopts only one brandless row per platform, and none for unknown platforms', () => {
		const rows = [
			{ id: '1', brand: '', platform: 'youtube' },
			{ id: '2', brand: '', platform: 'youtube' },
			{ id: '3', brand: '', platform: 'myspace' }
		];
		expect(rowsToAdopt(rows, 'B', platforms).map((r) => r.id)).toEqual(['1']);
	});

	it('leaves rows of other brands alone', () => {
		const rows = [{ id: '1', brand: 'other', platform: 'youtube' }];
		expect(rowsToAdopt(rows, 'B', platforms)).toEqual([]);
	});
});

describe("a page's brands", () => {
	const ids = ['a', 'b', 'c'];

	it('reads stored choices and drops what is not one', () => {
		expect(
			readBrandPicks({ x: { one: 'a', many: ['a', 'a', 3, ''] }, y: { many: 'all' }, z: { many: [] }, w: 'a', v: { one: 4 } })
		).toEqual({ x: { one: 'a', many: ['a'] }, y: { many: 'all' } });
		expect(readBrandPicks(null)).toEqual({});
		expect(readBrandPicks(['a'])).toEqual({});
	});

	it('keeps the app order, drops deleted brands and falls back to the one', () => {
		expect(pickedBrands(['c', 'a', 'gone'], ids, 'b')).toEqual(['a', 'c']);
		expect(pickedBrands(['gone'], ids, 'b')).toEqual(['b']);
		expect(pickedBrands(undefined, ids, 'b')).toEqual(['b']);
		expect(pickedBrands('all', ids, 'b')).toEqual(ids);
	});

	it('ticks and unticks, never leaving none', () => {
		expect(toggledBrands(['a'], ids, 'b')).toEqual(['a', 'b']);
		expect(toggledBrands(['a', 'b'], ids, 'a')).toEqual(['b']);
		expect(toggledBrands(['a'], ids, 'a')).toEqual(['a']);
		expect(toggledBrands(['a', 'b'], ids, 'c')).toBe('all');
	});

	it('names what is in view', () => {
		expect(pickedWords(['One'], 3)).toBe('One');
		expect(pickedWords(['One', 'Two'], 3)).toBe('One + Two');
		expect(pickedWords(['One', 'Two'], 2)).toBe('All brands');
		expect(pickedWords(['One'], 1)).toBe('One');
	});
});
