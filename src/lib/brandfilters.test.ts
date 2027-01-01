import { describe, expect, it } from 'vitest';
import { ownReel, ownVideo, reelFilter, uploadFilter, videoFilter, type BrandAccounts } from './brandfilters';

const owls: BrandAccounts = {
	youtube: { account_id: 'UCowls' },
	instagram: { account_id: '11' },
	facebook: null,
	tiktok: { account_id: 'open-1', handle: '@OwlsNest' }
};
const none: BrandAccounts = { youtube: null, instagram: null, facebook: null, tiktok: null };

describe('a brand’s rows', () => {
	it('are all of them with a single brand', () => {
		expect(videoFilter(none, false)).toBe('');
		expect(reelFilter(none, false)).toContain("platform = 'facebook'");
		expect(uploadFilter('b1', false)).toBe('');
		expect(ownVideo({ channelId: 'x' }, none, false)).toBe(true);
	});

	it('are those on its accounts with several', () => {
		expect(videoFilter(owls, true)).toBe("data.snippet.channelId = 'UCowls'");
		expect(videoFilter(none, true)).toBeNull();
		expect(reelFilter(none, true)).toBeNull();
		const filter = reelFilter(owls, true)!;
		expect(filter).toContain("account = '11'");
		expect(filter).not.toContain('facebook');
		expect(filter).toContain("handle ~ 'OwlsNest'");
		expect(uploadFilter("b'1", true)).toBe("job.brand = 'b\\'1'");
	});

	it('are told apart once held, TikTok’s by the handle too', () => {
		expect(ownReel({ platform: 'instagram', account: '11' }, owls, true)).toBe(true);
		expect(ownReel({ platform: 'instagram', account: '12' }, owls, true)).toBe(false);
		expect(ownReel({ platform: 'facebook', account: '11' }, owls, true)).toBe(false);
		expect(ownReel({ platform: 'tiktok', account: 'open-2', handle: 'owlsnest' }, owls, true)).toBe(true);
		expect(ownReel({ platform: 'tiktok', account: 'open-2', handle: 'papermoon' }, owls, true)).toBe(false);
	});
});
