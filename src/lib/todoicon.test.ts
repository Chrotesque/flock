import { describe, expect, it } from 'vitest';
import { todoWords } from './todoicon';

const none = { failed: 0, attention: 0, best: 0, videos: 0 };

describe('todoWords', () => {
	it('says when nothing is left, and what only waits', () => {
		expect(todoWords('idle', none)).toBe('All done');
		expect(todoWords('idle', { ...none, videos: 2 })).toBe('2 videos waiting');
	});

	it('names what is on the list, failed posts first', () => {
		expect(todoWords('due', { ...none, videos: 1 })).toBe('1 video');
		expect(todoWords('failed', { ...none, failed: 1, videos: 8 })).toBe('1 post failed · 8 videos');
		expect(todoWords('failed', { ...none, failed: 2, attention: 1, videos: 8 })).toBe('2 posts failed · 1 to check · 8 videos');
	});

	it('has words of its own for gold and for the open list', () => {
		expect(todoWords('gold', { ...none, best: 1, videos: 4 })).toBe('New best video');
		expect(todoWords('gold', { ...none, best: 2 })).toBe('2 new best videos');
		expect(todoWords('open', { ...none, failed: 1 })).toBe('Close the list');
	});
});
