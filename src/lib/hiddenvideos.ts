import {
	STAT_PLATFORMS,
	buildUploads,
	joinSubmissions,
	postsOn,
	type Post,
	type ReelRow,
	type Release,
	type StatPlatform,
	type TargetLink,
	type YouTubeRow
} from './releases';
import { NONE_GONE, type GonePosts } from './goneposts';

/**
 * Videos hidden from the Dashboard — a test post, say — with the eye beside
 * a title in Edit mode, kept in `app_settings` / `dashboard_hidden` so every
 * browser hides the same. Marks are by post, under the platform's own id
 * (YouTube's video id, Instagram's media id, Facebook's and TikTok's video
 * id), because a
 * row's posts can be paired by time only: a test reel posted near a real
 * Short shares its row.
 *
 * A hidden post is taken out before the posts are paired into releases, so
 * it never lends its numbers to a real video's row nor takes a real video's
 * place in a pairing. The hidden posts are paired among themselves, so the
 * filter's *Hidden* shows them as rows of their own.
 */

export type HiddenPosts = Record<StatPlatform, Record<string, true>>;

export const NONE_HIDDEN: HiddenPosts = { youtube: {}, instagram: {}, tiktok: {}, facebook: {} };

/** A post as a mark names it. */
export type HiddenPost = Pick<Post, 'platform' | 'id'>;

/** A stored row, read field by field; anything but a `true` under an id is dropped. */
export function readHidden(raw: unknown): HiddenPosts {
	const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
	const out: HiddenPosts = { youtube: {}, instagram: {}, tiktok: {}, facebook: {} };
	for (const p of STAT_PLATFORMS) {
		const side = r[p];
		if (!side || typeof side !== 'object') continue;
		for (const [id, on] of Object.entries(side as Record<string, unknown>)) {
			if (id && on === true) out[p][id] = true;
		}
	}
	return out;
}

export function isHidden(hidden: HiddenPosts, post: HiddenPost): boolean {
	return hidden[post.platform]?.[post.id] === true;
}

/** Hides these posts, or shows them again; showing drops the mark rather than storing false. */
export function setHidden(hidden: HiddenPosts, posts: HiddenPost[], on: boolean): HiddenPosts {
	const out: HiddenPosts = {
		youtube: { ...hidden.youtube },
		instagram: { ...hidden.instagram },
		tiktok: { ...hidden.tiktok },
		facebook: { ...hidden.facebook }
	};
	for (const post of posts) {
		if (on) out[post.platform][post.id] = true;
		else delete out[post.platform][post.id];
	}
	return out;
}

/** How many posts are hidden, over every platform. */
export function hiddenCount(hidden: HiddenPosts): number {
	return STAT_PLATFORMS.reduce((n, p) => n + Object.keys(hidden[p]).length, 0);
}

/**
 * Every release, as `buildReleases` makes them, of the posts not hidden;
 * then those of the hidden posts, paired among themselves and marked
 * `hidden`.
 */
export function releasesWithHidden(
	videos: YouTubeRow[],
	reels: ReelRow[],
	targets: TargetLink[],
	fbReels: ReelRow[],
	hidden: HiddenPosts,
	ttVideos: ReelRow[] = [],
	gone: GonePosts = NONE_GONE
): Release[] {
	const { shown, away } = uploadsWithHidden(videos, reels, targets, fbReels, hidden, ttVideos, gone);
	return [...joinSubmissions(shown, targets), ...joinSubmissions(away, targets).map((r) => markAway(r, gone))];
}

/** A release of posts set aside: hidden, and `gone` once every one of them is. */
export function markAway(r: Release, gone: GonePosts): Release {
	const posts = STAT_PLATFORMS.flatMap((p) => postsOn(r, p).map((post) => ({ p, id: post.id })));
	const allGone = posts.length > 0 && posts.every(({ p, id }) => Boolean(gone[p][id]));
	return { ...r, hidden: true, ...(allGone ? { gone: true } : {}) };
}

/** The same two lists before submissions are joined: what is shown, and what is hidden or gone (paired among itself, not marked). */
export function uploadsWithHidden(
	videos: YouTubeRow[],
	reels: ReelRow[],
	targets: TargetLink[],
	fbReels: ReelRow[],
	hidden: HiddenPosts,
	ttVideos: ReelRow[] = [],
	gone: GonePosts = NONE_GONE
): { shown: Release[]; away: Release[] } {
	// A post gone from its platform (goneposts.ts) is set aside like a hidden
	// one: out of every number, and never paired with a post still up — so a
	// submission whose TikTok video was deleted adds up the ones still there.
	const yt = (row: YouTubeRow) => hidden.youtube[row.video_id] === true || Boolean(gone.youtube[row.video_id]);
	const ig = (row: ReelRow) => hidden.instagram[row.post_id] === true || Boolean(gone.instagram[row.post_id]);
	const fb = (row: ReelRow) => hidden.facebook[row.post_id] === true || Boolean(gone.facebook[row.post_id]);
	const tt = (row: ReelRow) => hidden.tiktok?.[row.post_id] === true || Boolean(gone.tiktok[row.post_id]);
	const shown = buildUploads(
		videos.filter((v) => !yt(v)),
		reels.filter((r) => !ig(r)),
		targets,
		fbReels.filter((r) => !fb(r)),
		ttVideos.filter((r) => !tt(r))
	);
	const hiddenVideos = videos.filter(yt);
	const hiddenReels = reels.filter(ig);
	const hiddenFb = fbReels.filter(fb);
	const hiddenTt = ttVideos.filter(tt);
	if (hiddenVideos.length + hiddenReels.length + hiddenFb.length + hiddenTt.length === 0) return { shown, away: [] };
	return { shown, away: buildUploads(hiddenVideos, hiddenReels, targets, hiddenFb, hiddenTt) };
}
