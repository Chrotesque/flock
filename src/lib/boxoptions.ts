import { CAMPAIGN_OPTION } from './jestrcampaign';
import { COVER_AT_OPTION } from './coverimage';
import { POST_MODE_OPTION } from './tiktok';
import { PAID_PARTNERSHIP_OPTION } from './paidpartnership';
import { TRIAL_OPTION } from './trialreel';
import { PAID_PROMOTION_OPTION } from './studio';

/**
 * Keys the Details step's own boxes write on a post's options — the Jestr
 * campaign tick, TikTok's cover placement, whether TikTok gets a draft,
 * YouTube's paid promotion tick and
 * Instagram's trial reel and Paid partnership ticks —
 * not option fields, so a reset
 * of the options keeps them.
 */
export const BOX_OPTIONS = [CAMPAIGN_OPTION, COVER_AT_OPTION, POST_MODE_OPTION, TRIAL_OPTION, PAID_PARTNERSHIP_OPTION, PAID_PROMOTION_OPTION];

/** What survives a reset of a post's options: the Details boxes' choices. */
export function keptOnReset(options: Record<string, unknown> | undefined): Record<string, boolean | string> {
	const out: Record<string, boolean | string> = {};
	for (const key of BOX_OPTIONS) {
		const value = options?.[key];
		if (value === true || (typeof value === 'string' && value !== '')) out[key] = value;
	}
	return out;
}
