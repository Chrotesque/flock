import { describe, expect, it } from 'vitest';
import { commentsNote, ownWords, withoutOwn } from './owncomments';
import { counterAt, toCounts, type Sample } from './releases';

const history: Sample[] = [
	['2026-12-25T10:00:00Z', 10, 1, 1],
	['2026-12-25T12:00:00Z', 20, 2, 2],
	['2026-12-26T12:00:00Z', 30, 3, 4]
];
const own = { for: 4, times: ['2026-12-26T09:00:00.000Z', '2026-12-25T11:00:00.000Z'] };

describe('withoutOwn', () => {
	it('takes the own comments out of the count and of every sample after them', () => {
		const out = withoutOwn(4, history, own);
		expect(out.comments).toBe(2);
		expect(out.ownComments).toBe(2);
		expect(out.history.map((s) => s[3])).toEqual([1, 1, 2]);
		expect(out.history.map((s) => s[1])).toEqual([10, 20, 30]);
		expect(counterAt({ at: 0, counts: toCounts(out.history) }, 'comments', Date.parse('2026-12-25T13:00:00Z'))).toBe(1);
	});

	it('leaves a post alone that was never looked into, and never goes below 0', () => {
		expect(withoutOwn(4, history, null)).toEqual({ comments: 4, ownComments: null, history });
		expect(withoutOwn(4, history, { times: [] })).toEqual({ comments: 4, ownComments: 0, history });
		expect(withoutOwn(1, [], own)).toEqual({ comments: 0, ownComments: 1, history: [] });
		expect(withoutOwn(null, undefined, own).comments).toBeNull();
	});
});

describe('the words', () => {
	it('say what is left out, or that nobody can tell', () => {
		expect(ownWords({ platform: 'youtube', comments: 2, ownComments: 2 }, 'YouTube')).toBe('YouTube: 4 in all, 2 of them your own and not counted');
		expect(ownWords({ platform: 'tiktok', comments: 1, ownComments: null }, 'TikTok')).toContain('does not say who wrote them');
		expect(ownWords({ platform: 'youtube', comments: 3, ownComments: 0 }, 'YouTube')).toBe('');
		expect(ownWords({ platform: 'tiktok', comments: 0, ownComments: null }, 'TikTok')).toBe('');
	});

	it('name only the platforms in view', () => {
		expect(commentsNote(['youtube'])).toBe("Comments are other people's: your own are left out on YouTube.");
		expect(commentsNote(['tiktok'])).toBe('TikTok does not say who wrote a comment, so your own count too.');
	});
});
