import { describe, expect, it } from 'vitest';
import {
	STUDIO_COVER,
	STUDIO_PAID,
	STUDIO_THUMBNAIL,
	hasPaidPromotion,
	isShortLength,
	studioTasks,
	studioUrl,
	videoIdOf,
	withPaidPromotion
} from './studio';

describe('studioUrl and videoIdOf', () => {
	it('opens the video’s edit page', () => {
		expect(studioUrl('LTk4d1CwGQE')).toBe('https://studio.youtube.com/video/LTk4d1CwGQE/edit');
	});

	it('reads the id out of watch and Shorts addresses', () => {
		expect(videoIdOf('https://www.youtube.com/watch?v=LTk4d1CwGQE')).toBe('LTk4d1CwGQE');
		expect(videoIdOf('https://www.youtube.com/shorts/es-6eL_S3BE')).toBe('es-6eL_S3BE');
		expect(videoIdOf('https://www.instagram.com/reel/DeU7dOYiULb/')).toBe('');
		expect(videoIdOf(undefined)).toBe('');
	});
});

describe('isShortLength', () => {
	it('is a Short up to three minutes, unknown without a length', () => {
		expect(isShortLength(30)).toBe(true);
		expect(isShortLength(180)).toBe(true);
		expect(isShortLength(181)).toBe(false);
		expect(isShortLength(0)).toBeNull();
		expect(isShortLength(undefined)).toBeNull();
	});
});

describe('studioTasks', () => {
	it('leaves the cover and paid promotion while YouTube reports neither', () => {
		expect(studioTasks(30)).toEqual([STUDIO_COVER, STUDIO_PAID]);
		expect(studioTasks(600)).toEqual([STUDIO_THUMBNAIL, STUDIO_PAID]);
		expect(studioTasks(undefined)).toEqual([STUDIO_THUMBNAIL, STUDIO_PAID]);
	});

	it('leaves only what YouTube does not report', () => {
		expect(studioTasks(30, { paid: true })).toEqual([STUDIO_COVER]);
		expect(studioTasks(30, { cover: true })).toEqual([STUDIO_PAID]);
		expect(studioTasks(30, { cover: true, paid: true })).toEqual([]);
	});
});

describe('the paid promotion tick', () => {
	it('is on the YouTube post while ticked and gone once unticked', () => {
		const on = withPaidPromotion({ youtube: { category: 'Gaming' } }, true);
		expect(on.youtube).toEqual({ category: 'Gaming', paidPromotion: true });
		expect(hasPaidPromotion(on.youtube)).toBe(true);
		expect(withPaidPromotion(on, false).youtube).toEqual({ category: 'Gaming' });
		expect(hasPaidPromotion(undefined)).toBe(false);
	});
});
