import { describe, expect, it, vi } from 'vitest';
import { CACHE_SHAPE, isOld, OLD_AFTER_MS, pack, unpack } from './pagecache';

// pb.ts reads its address from SvelteKit's environment, which vitest has not.
vi.mock('./pb', () => ({ PB_URL: 'http://a' }));

describe('unpack', () => {
	it('gives back what was packed for the same server', () => {
		expect(unpack(pack([1], 5, 'http://a'), 'http://a')).toMatchObject({ at: 5, value: [1] });
	});

	it('refuses another server, another shape and anything unreadable', () => {
		expect(unpack(pack([1], 5, 'http://a'), 'http://b')).toBeNull();
		expect(unpack({ ...pack([1], 5, 'http://a'), shape: CACHE_SHAPE + 1 }, 'http://a')).toBeNull();
		expect(unpack(pack(null, 5, 'http://a'), 'http://a')).toBeNull();
		expect(unpack('x', 'http://a')).toBeNull();
		expect(unpack(undefined, 'http://a')).toBeNull();
	});
});

describe('isOld', () => {
	it('is not before anything was read, nor just after', () => {
		expect(isOld(0, 1e12)).toBe(false);
		expect(isOld(1e12, 1e12 + OLD_AFTER_MS)).toBe(false);
		expect(isOld(1e12, 1e12 + OLD_AFTER_MS + 1)).toBe(true);
	});
});
