import { describe, expect, it } from 'vitest';
import { laterWords } from './format';

describe('laterWords', () => {
	it('says how long after the first post', () => {
		expect(laterWords('2026-12-10', '21:50', '2026-12-10', '22:00')).toBe('10m later');
		expect(laterWords('2026-12-10', '21:50', '2026-12-10', '23:37')).toBe('1h 47m later');
		expect(laterWords('2026-12-10', '21:50', '2026-12-10', '22:50')).toBe('1h later');
		expect(laterWords('2026-12-10', '21:50', '2026-12-12', '23:00')).toBe('2d 1h later');
	});

	it('says nothing for the same minute or earlier', () => {
		expect(laterWords('2026-12-10', '21:50', '2026-12-10', '21:50')).toBe('');
		expect(laterWords('2026-12-10', '21:50', '2026-12-10', '21:00')).toBe('');
	});
});
