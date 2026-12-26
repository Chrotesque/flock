import { STAT_PLATFORMS, type Post, type Release } from './releases';

/**
 * Comments on the Dashboard's videos: free text of one's own, written from a
 * row's right-click menu in Edit mode and never sent to a platform. Kept in
 * `app_settings` / `video_comments`, shared by every profile. A comment names
 * every post of its video (`youtube:<id>`, `instagram:<id>`…), so it stays
 * with the row whichever of them is hidden, deleted or filtered away.
 */
export interface VideoComment {
	posts: string[];
	text: string;
	/** The profile that wrote it last. */
	by: string;
	at: string;
}

/** Enough for a few paragraphs; every comment shares one row of 200 KB. */
export const COMMENT_MAX = 1000;

export const postKey = (post: Pick<Post, 'platform' | 'id'>): string => `${post.platform}:${post.id}`;

/** Every post of a video, a submission's single ones included. */
export function commentKeys(r: Pick<Release, 'posts' | 'parts'>): string[] {
	return STAT_PLATFORMS.flatMap((p) => r.parts?.[p] ?? (r.posts[p] ? [r.posts[p]!] : [])).map(postKey);
}

/** The stored row, read field by field; an entry with no text or no posts is dropped. */
export function readComments(raw: unknown): VideoComment[] {
	const list = raw && typeof raw === 'object' ? (raw as { comments?: unknown }).comments : null;
	if (!Array.isArray(list)) return [];
	return list.flatMap((one) => {
		if (!one || typeof one !== 'object') return [];
		const c = one as Record<string, unknown>;
		const posts = Array.isArray(c.posts) ? c.posts.filter((p): p is string => typeof p === 'string' && p !== '') : [];
		const text = typeof c.text === 'string' ? c.text.trim() : '';
		if (posts.length === 0 || !text) return [];
		return [{ posts, text, by: typeof c.by === 'string' ? c.by : '', at: typeof c.at === 'string' ? c.at : '' }];
	});
}

/** Each post's comment; the newest where two name the same post. */
export function commentsByPost(list: VideoComment[]): Map<string, VideoComment> {
	const out = new Map<string, VideoComment>();
	for (const c of list) {
		for (const key of c.posts) {
			const had = out.get(key);
			if (!had || had.at < c.at) out.set(key, c);
		}
	}
	return out;
}

/** The comment of a video with these posts, the newest of any they have. */
export function commentOf(byPost: Map<string, VideoComment>, keys: string[]): VideoComment | null {
	let best: VideoComment | null = null;
	for (const key of keys) {
		const c = byPost.get(key);
		if (c && (!best || best.at < c.at)) best = c;
	}
	return best;
}

/** Puts a comment on a video in place of what it had; empty text takes it off. */
export function withComment(list: VideoComment[], keys: string[], text: string, by: string, at: string): VideoComment[] {
	const mine = new Set(keys);
	const rest = list.filter((c) => !c.posts.some((p) => mine.has(p)));
	const clean = text.trim().slice(0, COMMENT_MAX);
	return clean && keys.length > 0 ? [...rest, { posts: [...keys], text: clean, by, at }] : rest;
}
