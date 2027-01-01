import { describe, expect, it } from 'vitest';
import { cacheOrder, DEFAULT_GLOW, glowStyle, glowWords, inCacheOrder, moveBrand, readCachedBrands, readGlow } from './loading';

describe('the glow', () => {
	it('reads what is stored and fills in the rest', () => {
		expect(readGlow(null)).toEqual(DEFAULT_GLOW);
		expect(readGlow({ on: false, strength: 400, what: 'font' })).toEqual({ on: false, strength: 100, what: 'font' });
		expect(readGlow({ strength: 'x', what: 'icon' })).toEqual(DEFAULT_GLOW);
	});

	it('runs only what is chosen', () => {
		expect(glowStyle({ on: true, strength: 60, what: 'font' })).toEqual({ strength: '0.6', font: 'glow-font 1.3s ease-out', back: 'none' });
		expect(glowStyle({ on: true, strength: 60, what: 'background' }).font).toBe('none');
		expect(glowStyle({ on: false, strength: 60, what: 'both' })).toEqual({ strength: '0', font: 'none', back: 'none' });
		expect(glowWords({ on: true, strength: 30, what: 'both' })).toBe('font and background at 30 %');
		expect(glowWords({ on: false, strength: 30, what: 'both' })).toBe('off');
	});
});

describe('the brands kept in the background', () => {
	const on = (id: string) => ({ id, on: true });

	it('takes stored rows as they are, without nonsense', () => {
		expect(readCachedBrands([on('owls'), { id: 'moon', on: false }, on('owls'), {}, null])).toEqual([on('owls'), { id: 'moon', on: false }]);
		expect(readCachedBrands('x')).toEqual([]);
	});

	it('adds a new brand last and leaves out a deleted one', () => {
		expect(cacheOrder([on('moon'), on('gone')], ['owls', 'moon'])).toEqual([on('moon'), on('owls')]);
		expect(cacheOrder([], ['owls', 'moon'])).toEqual([on('owls'), on('moon')]);
	});

	it('moves one in front of another, or last', () => {
		const list = [on('a'), on('b'), on('c')];
		expect(moveBrand(list, 'c', 'a').map((b) => b.id)).toEqual(['c', 'a', 'b']);
		expect(moveBrand(list, 'a', null).map((b) => b.id)).toEqual(['b', 'c', 'a']);
		expect(moveBrand(list, 'a', 'a')).toBe(list);
		expect(moveBrand(list, 'x', 'a')).toBe(list);
	});

	it('puts the brands a page wants in that order', () => {
		expect(inCacheOrder(['a', '', 'b'], [on('b'), on('a')])).toEqual(['b', 'a', '']);
	});
});
