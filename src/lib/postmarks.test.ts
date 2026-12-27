import { describe, expect, it } from 'vitest';
import { isCampaignUpload, isPaid, isTrialPost, markOptions, type MarkedPost } from './postmarks';
import { NO_MARKS } from './jestrcampaign';

const none = { youtube: () => undefined, labelled: () => false };
const post = (platform: MarkedPost['platform'], options = {}, more = {}): MarkedPost => ({ id: platform, platform, options, ...more });
const VIDEO = 'https://youtu.be/abcdefghijk';

describe('isPaid', () => {
	it('takes YouTube at its word once the video is read, else what was ticked', () => {
		expect(isPaid(post('youtube', { paidPromotion: true }), none)).toBe(true);
		expect(isPaid(post('youtube'), none)).toBe(false);
		const read = (value: boolean) => ({ ...none, youtube: (id: string) => (id === 'abcdefghijk' ? value : undefined) });
		expect(isPaid(post('youtube', {}, { remote_url: VIDEO }), read(true))).toBe(true);
		expect(isPaid(post('youtube', { paidPromotion: true }, { remote_url: VIDEO }), read(false))).toBe(false);
	});

	it('counts an Instagram label flock sent or somebody added, not a refused one', () => {
		expect(isPaid(post('instagram', { paidPartnership: true }), none)).toBe(true);
		expect(isPaid(post('instagram', { paidPartnership: true }, { error: 'Paid partnership label refused: no' }), none)).toBe(false);
		expect(isPaid(post('instagram'), { ...none, labelled: (id) => id === 'instagram' })).toBe(true);
	});

	it('is branded content on TikTok, not the own brand, and nothing on Facebook', () => {
		expect(isPaid(post('tiktok', { discloseContent: true, brandContent: true }), none)).toBe(true);
		expect(isPaid(post('tiktok', { discloseContent: true, brandOrganic: true }), none)).toBe(false);
		expect(isPaid(post('tiktok', { brandContent: true }), none)).toBe(false);
		expect(isPaid(post('facebook'), none)).toBeNull();
	});
});

describe('isTrialPost', () => {
	it('is a reel sent as a trial that Instagram kept one', () => {
		expect(isTrialPost(post('instagram', { trial: 'MANUAL' }))).toBe(true);
		expect(isTrialPost(post('instagram'))).toBe(false);
		expect(isTrialPost(post('instagram', { trial: 'MANUAL' }, { error: 'Not a trial reel: shared' }))).toBe(false);
	});
});

describe('isCampaignUpload', () => {
	it('goes by the ticks, and by the Dashboard over them', () => {
		const posts = [post('youtube', { jestrCampaign: true }, { remote_url: VIDEO }), post('instagram')];
		expect(isCampaignUpload(posts, NO_MARKS)).toBe(true);
		expect(isCampaignUpload(posts, { ...NO_MARKS, youtube: { abcdefghijk: false } })).toBe(false);
		expect(isCampaignUpload([post('tiktok')], NO_MARKS)).toBe(false);
	});

	it('says nothing of an upload Jestr does not count', () => {
		expect(isCampaignUpload([post('facebook')], NO_MARKS)).toBeNull();
	});
});

it('keeps only the options it reads', () => {
	expect(markOptions({ trial: 'MANUAL', tags: 'a, b' })).toEqual({ trial: 'MANUAL' });
	expect(markOptions(undefined)).toEqual({});
});
