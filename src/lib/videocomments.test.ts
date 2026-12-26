import { describe, expect, it } from 'vitest';
import type { Post } from './releases';
import { COMMENT_MAX, commentKeys, commentOf, commentsByPost, readComments, withComment } from './videocomments';

const at = (n: number) => `2026-12-26T10:0${n}:00.000Z`;

describe('video comments', () => {
	it('names every post of a video, a submission’s single ones too', () => {
		const post = (platform: string, id: string) => ({ platform, id }) as Post;
		expect(commentKeys({ posts: { youtube: post('youtube', 'a'), instagram: post('instagram', 'b') } })).toEqual(['youtube:a', 'instagram:b']);
		expect(
			commentKeys({ posts: { youtube: post('youtube', 'a') }, parts: { youtube: [post('youtube', 'a'), post('youtube', 'c')] } })
		).toEqual(['youtube:a', 'youtube:c']);
	});

	it('is found by any of its posts, and replaced as a whole', () => {
		let list = withComment([], ['youtube:a', 'tiktok:b'], ' first ', 'Sam', at(1));
		list = withComment(list, ['youtube:z'], 'other', 'Sam', at(2));
		expect(commentOf(commentsByPost(list), ['tiktok:b'])?.text).toBe('first');
		list = withComment(list, ['tiktok:b', 'instagram:c'], 'second', 'Kim', at(3));
		expect(list).toHaveLength(2);
		expect(commentOf(commentsByPost(list), ['instagram:c'])).toMatchObject({ text: 'second', by: 'Kim' });
		expect(commentOf(commentsByPost(list), ['youtube:z'])?.text).toBe('other');
	});

	it('goes with empty text, and is cut at the limit', () => {
		const list = withComment([], ['youtube:a'], 'x'.repeat(COMMENT_MAX + 5), 'Sam', at(1));
		expect(list[0].text).toHaveLength(COMMENT_MAX);
		expect(withComment(list, ['youtube:a'], '  ', 'Sam', at(2))).toEqual([]);
	});

	it('takes the newest of several', () => {
		const list = [...withComment([], ['youtube:a'], 'old', '', at(1)), ...withComment([], ['tiktok:b'], 'new', '', at(2))];
		expect(commentOf(commentsByPost(list), ['youtube:a', 'tiktok:b'])?.text).toBe('new');
		expect(commentOf(commentsByPost(list), [])).toBeNull();
	});

	it('reads a stored row field by field', () => {
		expect(readComments(null)).toEqual([]);
		expect(readComments({ comments: [null, { posts: [], text: 'x' }, { posts: ['youtube:a', 3], text: ' hi ' }, { posts: ['b'], text: '' }] })).toEqual([
			{ posts: ['youtube:a'], text: 'hi', by: '', at: '' }
		]);
	});
});
