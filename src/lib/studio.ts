import type { OptionValues, PlatformId } from './types';
import { SHORT_MAX_SECONDS } from './videokind';

/**
 * What YouTube takes from flock, and what is left for Studio.
 *
 * Paid promotion and a Short's cover were Studio-only when tested on 11 Oct
 * 2026: the API took both and viewers saw neither, so 0.11.7 stopped sending
 * them. YouTube reworked both in November 2026, and an unlisted test Short on
 * 26 Dec 2026 showed viewers "Includes paid promotion" (the public page's
 * `paidContentOverlay`) and its custom 9:16 cover without Studio being
 * opened. flock sends both again since 0.28.2: the tick here, the cover in
 * coverimage.ts. Studio is left with what an upload did not carry or YouTube
 * did not take, as the stats row reports it.
 */

/** A video's edit page in YouTube Studio, where both are set. */
export function studioUrl(videoId: string): string {
	return `https://studio.youtube.com/video/${encodeURIComponent(videoId)}/edit`;
}

/** The video id out of a watch or Shorts address; '' when there is none. */
export function videoIdOf(url: string | undefined): string {
	const match = /(?:[?&]v=|\/shorts\/)([\w-]+)/.exec(url ?? '');
	return match ? match[1] : '';
}

/**
 * Whether a video of this many seconds is a Short (up to three minutes),
 * or null when its length is not known — a watch-folder pick has none
 * before upload.
 */
export function isShortLength(seconds: number | null | undefined): boolean | null {
	const s = Number(seconds);
	if (!(s > 0)) return null;
	return s <= SHORT_MAX_SECONDS;
}

export const STUDIO_THUMBNAIL = 'thumbnail';
export const STUDIO_COVER = 'Shorts cover';
export const STUDIO_PAID = 'paid promotion';

/** The YouTube post option saying the video has paid promotion; absent when it was not ticked. */
export const PAID_PROMOTION_OPTION = 'paidPromotion';

export function hasPaidPromotion(options: Record<string, unknown> | null | undefined): boolean {
	return options?.[PAID_PROMOTION_OPTION] === true;
}

/** The draft's overrides with YouTube's paid promotion ticked or not. */
export function withPaidPromotion(
	overrides: Partial<Record<PlatformId, OptionValues>>,
	on: boolean
): Partial<Record<PlatformId, OptionValues>> {
	const youtube = { ...(overrides.youtube ?? {}) };
	if (on) youtube[PAID_PROMOTION_OPTION] = true;
	else delete youtube[PAID_PROMOTION_OPTION];
	return { ...overrides, youtube };
}

/**
 * What is left to set by hand in Studio: a Short's cover (the thumbnail for
 * a longer video) and paid promotion, each until YouTube reports it. One the
 * upload did not carry stays listed, since only the person knows whether the
 * video needs it (the user's call, 12 Oct 2026). A video whose length is not
 * read yet gets the plain thumbnail.
 */
export function studioTasks(
	seconds: number | null | undefined,
	done: { cover?: boolean; paid?: boolean } = {}
): string[] {
	return [
		...(done.cover ? [] : [isShortLength(seconds) ? STUDIO_COVER : STUDIO_THUMBNAIL]),
		...(done.paid ? [] : [STUDIO_PAID])
	];
}
