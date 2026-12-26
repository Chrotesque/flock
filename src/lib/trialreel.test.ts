import { describe, expect, it } from 'vitest';
import { keptOnReset } from './boxoptions';
import { isTrial, readStorageUsage, resolveTrial, sizeWords, withTrial } from './trialreel';

const defaults = { shareToFeed: true, coverFrame: 1, collaborators: ['a'], audioName: '', trialReels: true, trialShare: 'SS_PERFORMANCE' };

describe('resolveTrial', () => {
	it('leaves a normal reel alone but for the brand settings', () => {
		expect(resolveTrial(defaults)).toEqual({ shareToFeed: true, coverFrame: 1, collaborators: ['a'], audioName: '' });
	});
	it('makes a ticked reel a trial shared as the brand says', () => {
		expect(resolveTrial({ ...defaults, trial: true })).toEqual({ coverFrame: 1, audioName: '', trial: 'SS_PERFORMANCE' });
	});
	it('keeps the choice of a trial being edited, and reads nonsense as by hand', () => {
		expect(resolveTrial({ ...defaults, trial: 'MANUAL' }).trial).toBe('MANUAL');
		expect(resolveTrial({ ...defaults, trialShare: 'x', trial: true }).trial).toBe('MANUAL');
	});
});

describe('the tick', () => {
	it('is set and taken off without touching the rest, and survives a reset', () => {
		const on = withTrial({ instagram: { coverFrame: 2 }, youtube: { a: 1 } }, true);
		expect(on).toEqual({ instagram: { coverFrame: 2, trial: true }, youtube: { a: 1 } });
		expect(isTrial(on.instagram)).toBe(true);
		expect(keptOnReset(on.instagram)).toEqual({ trial: true });
		expect(withTrial(on, false).instagram).toEqual({ coverFrame: 2 });
		expect(isTrial(undefined)).toBe(false);
	});
});

describe('the storage', () => {
	const now = Date.parse('2026-12-26T12:00:00Z');
	const row = { ready: true, held: 1.2e8, limitBytes: 8e9, requests: 40, limitRequests: 10000, month: '2026-12', checkedAt: '2026-12-26T11:00:00Z', error: '' };
	it('is read field by field', () => {
		const { month: _month, ...fields } = row;
		expect(readStorageUsage(row, now)).toEqual(fields);
		expect(readStorageUsage(null, now)).toMatchObject({ ready: false, held: 0, checkedAt: '', error: '' });
	});
	it('starts the requests again with the month', () => {
		expect(readStorageUsage(row, Date.parse('2027-01-01T00:00:00Z')).requests).toBe(0);
	});
	it('is said in MB or GB', () => {
		expect([0, 3e7, 1.2e8, 8e9].map(sizeWords)).toEqual(['0 GB', '30 MB', '0.1 GB', '8 GB']);
	});
});
