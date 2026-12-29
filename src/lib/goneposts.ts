import type { PlatformId } from './types';
import { STAT_PLATFORMS, linkKey, youtubeId, type StatPlatform } from './releases';

/**
 * Posts gone from their platform — deleted there, or on TikTok no longer
 * public — as the worker's stats passes find them (worker/gone.mjs):
 * `app_settings` / `gone_posts`. A post counts as gone once two reads in a
 * row missed it (`goneAt`); a post missed once is not. Gone posts are left
 * out of the Dashboard's numbers like hidden ones, and say "Deleted" on the
 * Calendar.
 */

export const GONE_KEY = 'gone_posts';

export interface GoneEntry {
	url: string;
	goneAt: string;
}

/** Platform → post id → when it was found gone. */
export type GonePosts = Record<StatPlatform, Record<string, GoneEntry>>;

export const NONE_GONE: GonePosts = { youtube: {}, instagram: {}, tiktok: {}, facebook: {} };

/** The stored row, read field by field; only posts already called gone. */
export function readGone(raw: unknown): GonePosts {
	const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
	const out: GonePosts = { youtube: {}, instagram: {}, tiktok: {}, facebook: {} };
	for (const p of STAT_PLATFORMS) {
		const side = r[p];
		if (!side || typeof side !== 'object') continue;
		for (const [id, v] of Object.entries(side as Record<string, unknown>)) {
			const e = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
			if (id && typeof e.goneAt === 'string' && e.goneAt) out[p][id] = { url: typeof e.url === 'string' ? e.url : '', goneAt: e.goneAt };
		}
	}
	return out;
}

/** The reels replaced on the Dashboard count as gone too: they were taken down for the one in their place. */
export function withReplacedGone(gone: GonePosts, replaced: Record<string, Record<string, { at: string }>>): GonePosts {
	const out = { ...gone };
	for (const p of STAT_PLATFORMS) {
		const ids = Object.entries(replaced[p] ?? {});
		if (ids.length > 0) out[p] = { ...Object.fromEntries(ids.map(([id, e]) => [id, { url: '', goneAt: e.at || 'replaced' }])), ...gone[p] };
	}
	return out;
}

export function isGone(gone: GonePosts, platform: StatPlatform, id: string): boolean {
	return Boolean(gone[platform]?.[id]);
}

/** How many posts are gone, over every platform. */
export function goneCount(gone: GonePosts): number {
	return STAT_PLATFORMS.reduce((n, p) => n + Object.keys(gone[p]).length, 0);
}

/**
 * Whether the post a flock upload made, by its link, is gone: YouTube's by
 * the video id in it, TikTok's by its video id, Instagram's and Facebook's
 * by the link itself (the gone entry keeps the permalink it was read with).
 */
export function goneByLink(gone: GonePosts, platform: PlatformId, url: string | undefined): GoneEntry | null {
	if (!url) return null;
	if (platform === 'youtube') {
		const id = youtubeId(url);
		return (id && gone.youtube[id]) || null;
	}
	if (platform !== 'instagram' && platform !== 'facebook' && platform !== 'tiktok') return null;
	const key = linkKey(platform, url);
	if (!key) return null;
	for (const [id, entry] of Object.entries(gone[platform])) {
		if (platform === 'tiktok' ? key === `tt:${id}` : linkKey(platform, entry.url) === key) return entry;
	}
	return null;
}
