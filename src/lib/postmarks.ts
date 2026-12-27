import type { CampaignMarks } from './jestrcampaign';
import { CAMPAIGN_OPTION, JESTR_PLATFORMS } from './jestrcampaign';
import { hasPaidLabel, LABEL_MISSING } from './paidpartnership';
import { youtubeId } from './releases';
import { hasPaidPromotion } from './studio';
import { isTrial, TRIAL_MISSED } from './trialreel';
import type { PlatformId } from './types';

/**
 * What the Calendar's hover card says about an upload beside its texts:
 * whether each post is declared as paid for, whether the reel is a trial,
 * whether the upload is a Jestr campaign and which format it tests.
 */
export interface MarkedPost {
	id: string;
	platform: PlatformId;
	options?: Record<string, unknown> | null;
	error?: string;
	remote_url?: string;
}

/** The only options read here, so the only ones worth keeping between visits. */
export const MARK_OPTIONS = ['paidPromotion', 'paidPartnership', 'discloseContent', 'brandContent', 'trial', CAMPAIGN_OPTION];

export function markOptions(options: Record<string, unknown> | null | undefined): Record<string, unknown> {
	return Object.fromEntries(Object.entries(options ?? {}).filter(([key]) => MARK_OPTIONS.includes(key)));
}

/** What is known beyond the post itself. */
export interface PaidFacts {
	/** YouTube's own word on a video, by its id; undefined while it was not read. */
	youtube: (videoId: string) => boolean | undefined;
	/** The reel's label was marked done on To finish, by the post's id. */
	labelled: (id: string) => boolean;
}

/**
 * Whether a post is declared as paid for: YouTube's paid promotion, as
 * YouTube reports it once the video was read; Instagram's and TikTok's paid
 * partnership label. Null for Facebook, whose reels take no such label.
 */
export function isPaid(post: MarkedPost, facts: PaidFacts): boolean | null {
	const options = post.options ?? {};
	if (post.platform === 'youtube') return facts.youtube(youtubeId(post.remote_url)) ?? hasPaidPromotion(options);
	if (post.platform === 'instagram') {
		return (hasPaidLabel(options) && !(post.error ?? '').includes(LABEL_MISSING)) || facts.labelled(post.id);
	}
	if (post.platform === 'tiktok') return options.discloseContent === true && options.brandContent === true;
	return null;
}

/** A reel going out, or gone out, as a trial. */
export function isTrialPost(post: MarkedPost): boolean {
	return post.platform === 'instagram' && isTrial(post.options ?? {}) && !(post.error ?? '').includes(TRIAL_MISSED);
}

/**
 * Whether the upload is a Jestr campaign: a mark made on the Dashboard on
 * its YouTube video wins over the ticks made at upload, as there
 * (jestrcampaign.ts). Null when no post of it is on a platform Jestr counts.
 */
export function isCampaignUpload(posts: MarkedPost[], marks: CampaignMarks): boolean | null {
	const counted = posts.filter((p) => JESTR_PLATFORMS.includes(p.platform));
	if (counted.length === 0) return null;
	for (const post of counted) {
		if (post.platform !== 'youtube') continue;
		const marked = marks.youtube[youtubeId(post.remote_url)];
		if (marked !== undefined) return marked;
	}
	return counted.some((p) => p.options?.[CAMPAIGN_OPTION] === true);
}
