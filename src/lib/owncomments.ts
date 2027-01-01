import { PLATFORMS } from './platforms';
import type { Sample, StatPlatform } from './releases';

/**
 * Only other people's comments count in flock: the platforms' counts include
 * the posting account's own replies, and these take them out again. Which
 * ones are its own the worker finds out on YouTube and Instagram
 * (worker/owncomments.mjs) and keeps as times on the row, so the count at any
 * past moment comes out right too. Facebook and TikTok do not say who wrote
 * a comment, so there the count stays the platform's.
 */

const ms = (value: unknown) => Date.parse(String(value ?? '').replace(' ', 'T'));

/** When the account itself commented, oldest first; null when it was never looked into. */
export function ownTimes(value: unknown): number[] | null {
	const times = value && typeof value === 'object' ? (value as { times?: unknown }).times : null;
	if (!Array.isArray(times)) return null;
	return times
		.map(ms)
		.filter(Number.isFinite)
		.sort((a, b) => a - b);
}

/** A row's comment count and samples without the account's own comments. */
export function withoutOwn(
	comments: number | null,
	history: unknown,
	own: unknown
): { comments: number | null; ownComments: number | null; history: Sample[] } {
	const samples = (Array.isArray(history) ? history : []) as Sample[];
	const times = ownTimes(own);
	// A post with no comments at all has none of its own either.
	if (!times) return { comments, ownComments: null, history: samples };
	if (times.length === 0 || comments === null) return { comments, ownComments: comments === null ? null : 0, history: samples };
	return {
		comments: Math.max(0, comments - times.length),
		ownComments: Math.min(comments, times.length),
		history: samples.map((s) => {
			if (typeof s?.[3] !== 'number') return s;
			const at = ms(s[0]);
			const mine = times.filter((t) => t <= at).length;
			return mine === 0 ? s : [s[0], s[1], s[2], Math.max(0, s[3] - mine)];
		})
	};
}

/** What a comment number leaves out, in words; '' when there is nothing to say. */
export function ownWords(post: { platform: string; comments: number | null; ownComments?: number | null }, label: string): string {
	if (post.comments === null) return '';
	if (post.ownComments) return `${label}: ${post.comments + post.ownComments} in all, ${post.ownComments} of them your own and not counted`;
	if (post.ownComments == null && post.comments > 0) {
		return post.platform === 'facebook' || post.platform === 'tiktok'
			? `${label}: does not say who wrote them, so your own may be among these`
			: `${label}: not looked into yet, so your own may be among these`;
	}
	return '';
}

/** Whose comments a sum counts, for the platforms in it. */
export function commentsNote(platforms: readonly StatPlatform[]): string {
	const names = (list: StatPlatform[]) => list.filter((p) => platforms.includes(p)).map((p) => PLATFORMS[p].label);
	const known = names(['youtube', 'instagram']);
	const silent = names(['tiktok', 'facebook']);
	const says = silent.length === 1 ? 'does' : 'do';
	if (known.length === 0) return `${silent.join(' and ')} ${says} not say who wrote a comment, so your own count too.`;
	const out = `Comments are other people's: your own are left out on ${known.join(' and ')}`;
	return silent.length ? `${out}; ${silent.join(' and ')} ${says} not say who wrote one, so there they count.` : `${out}.`;
}
