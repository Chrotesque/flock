import { describe, expect, it } from 'vitest';
import {
	addDismissed,
	attentionItems,
	canRetry,
	DISMISSED_CAP,
	hasFailure,
	readDismissed,
	retryWhen,
	systemProblems,
	targetProblems
} from './attention';
import type { DashTarget } from './dashboard';
import type { Account, StatsStatus } from './types';
import type { WorkerDot } from './workerstatus';

const H = 3_600_000;
const iso = (ms: number) => new Date(ms).toISOString();
const NOW = new Date(2026, 9, 14, 15, 0); // Wed 14 Oct 2026, 15:00 local
const now = NOW.getTime();

const target = (over: Partial<DashTarget>): DashTarget => ({
	id: 't',
	job: 'j',
	platform: 'tiktok',
	status: 'pending',
	scheduled_at: iso(now + H),
	title: 'Clip',
	visibility: '',
	jobTitle: 'Clip',
	jobCreated: iso(now - 2 * H),
	importing: false,
	jobError: '',
	...over
});
const label = (p: string) => p;

const account = (over: Partial<Account>): Account => ({
	id: 'r',
	platform: 'tiktok',
	account_id: 'a1',
	handle: 'owlsnest',
	name: 'Owls Nest',
	details: null,
	error: '',
	fetched_at: '',
	...over
});

const up: WorkerDot = { role: 'nas', state: 'up', title: '' };

describe('targetProblems', () => {
	it('flags failures, posts never sent, long uploads, waiting imports and private slots', () => {
		const problems = targetProblems(
			[
				target({ id: 'f', status: 'failed', scheduled_at: iso(now - 2 * H), error: 'audience not offered' }),
				target({ id: 'old', status: 'failed', scheduled_at: iso(now - 9 * 24 * H) }),
				target({ id: 'late', status: 'pending', scheduled_at: iso(now - 30 * 60_000) }),
				target({ id: 'soon', status: 'pending', scheduled_at: iso(now + H) }),
				target({ id: 'yt', platform: 'youtube', status: 'pending', jobCreated: iso(now - 20 * 60_000), scheduled_at: iso(now + 5 * H) }),
				target({ id: 'stuck', status: 'publishing', scheduled_at: iso(now - 2 * H) }),
				target({ id: 'imp', job: 'k', status: 'pending', importing: true, jobCreated: iso(now - 15 * 60_000) }),
				target({ id: 'imp2', job: 'k', platform: 'instagram', status: 'pending', importing: true, jobCreated: iso(now - 15 * 60_000) }),
				target({ id: 'priv', platform: 'youtube', status: 'published', visibility: 'Private', jobCreated: iso(now - 9 * H), scheduled_at: iso(now - H) }),
				target({ id: 'privnow', platform: 'youtube', status: 'published', visibility: 'Private', jobCreated: iso(now - H), scheduled_at: iso(now - H - 30_000) })
			],
			NOW,
			label
		);
		const texts = problems.map((p) => p.text);
		expect(texts).toContain('tiktok: "Clip" failed');
		expect(texts.filter((t) => t.endsWith('failed'))).toHaveLength(1);
		expect(texts.filter((t) => t.endsWith('was never sent'))).toHaveLength(2);
		expect(texts).toContain('tiktok: "Clip" has been uploading for 2 h');
		expect(texts.filter((t) => t.includes('not on the NAS yet'))).toHaveLength(1);
		expect(texts.filter((t) => t.includes('private, with a slot'))).toHaveLength(1);
		expect(problems.findIndex((p) => p.level === 'warn')).toBeGreaterThan(problems.findLastIndex((p) => p.level === 'error'));
	});

	it('keys each post item, a failure by its row as it stands', () => {
		const [first] = targetProblems(
			[target({ id: 'f', status: 'failed', scheduled_at: iso(now - H), updated: '2026-10-14 12:00:00.000Z', brand: 'b1' })],
			NOW,
			label
		);
		expect(first).toMatchObject({ kind: 'failed', key: 'failed:f:2026-10-14 12:00:00.000Z', platform: 'tiktok', brand: 'b1', job: 'j' });
		const [again] = targetProblems(
			[target({ id: 'f', status: 'failed', scheduled_at: iso(now - H), updated: '2026-10-14 13:00:00.000Z' })],
			NOW,
			label
		);
		expect(again.key).not.toBe(first.key);
	});
});

describe('targetProblems: a missing cover', () => {
	const note =
		'Cover not set: could not put it on the Page (Cannot reach https://graph.facebook.com (ETIMEDOUT)) (gave up after 8 tries over 5 min). Instagram shows the frame at the cover time.';

	it('warns of a reel that went out, or is held, without its cover', () => {
		const problems = targetProblems(
			[
				target({ id: 'ig', platform: 'instagram', status: 'published', scheduled_at: iso(now - H), error: note }),
				target({ id: 'fb', platform: 'facebook', status: 'scheduled', scheduled_at: iso(now + 5 * H), error: `Other note. ${note}` })
			],
			NOW,
			label
		);
		expect(problems.map((p) => [p.kind, p.level, p.key, p.text])).toEqual([
			['cover', 'warn', 'cover:fb', 'facebook: "Clip" is held without its cover'],
			['cover', 'warn', 'cover:ig', 'instagram: "Clip" went out without its cover']
		]);
		expect(problems[1].detail).toBe(note.slice('Cover not set: '.length));
	});

	it('leaves a cover that worked, a failed post and a week-old one alone', () => {
		const problems = targetProblems(
			[
				target({ id: 'ok', platform: 'instagram', status: 'published', scheduled_at: iso(now - H), error: '' }),
				target({ id: 'old', platform: 'instagram', status: 'published', scheduled_at: iso(now - 8 * 24 * H), error: note })
			],
			NOW,
			label
		);
		expect(problems).toEqual([]);
		expect(hasFailure(targetProblems([target({ platform: 'instagram', status: 'published', error: note })], NOW, label))).toBe(false);
	});
});

describe('targetProblems after a change', () => {
	it('counts the grace from the last change, so a post just retried is not flagged at once', () => {
		const retried = target({ id: 'r', status: 'pending', scheduled_at: iso(now - 3 * H), updated: iso(now - 60_000) });
		expect(targetProblems([retried], NOW, label)).toEqual([]);
		const forgotten = { ...retried, updated: iso(now - 20 * 60_000) };
		expect(targetProblems([forgotten], NOW, label).map((p) => p.kind)).toEqual(['unsent']);
		const claimed = target({ id: 'c', status: 'publishing', scheduled_at: iso(now - 5 * H), updated: iso(now - 30 * 60_000) });
		expect(targetProblems([claimed], NOW, label)).toEqual([]);
	});

	it('offers a retry for a failure the platform has no link for', () => {
		const [plain] = targetProblems([target({ id: 'f', status: 'failed', scheduled_at: iso(now - H) })], NOW, label);
		expect(plain.retry).toEqual({ target: 'f', slot: iso(now - H) });
		const [linked] = targetProblems(
			[target({ id: 'f', status: 'failed', scheduled_at: iso(now - H), remote_url: 'https://example.com/p' })],
			NOW,
			label
		);
		expect(linked.retry).toBeUndefined();
	});
});

describe('canRetry and retryWhen', () => {
	it('retries only a failed post without a link', () => {
		expect(canRetry({ status: 'failed' })).toBe(true);
		expect(canRetry({ status: 'failed', remote_url: 'https://example.com/p' })).toBe(false);
		expect(canRetry({ status: 'pending' })).toBe(false);
		expect(canRetry({ status: 'published', remote_url: '' })).toBe(false);
	});

	it('sends it at its slot while that is ahead, else at once', () => {
		expect(retryWhen(iso(now + H), NOW)?.getTime()).toBe(now + H);
		expect(retryWhen('2026-10-14 16:00:00.000Z', new Date('2026-10-14T15:00:00Z'))?.toISOString()).toBe(
			'2026-10-14T16:00:00.000Z'
		);
		expect(retryWhen(iso(now - H), NOW)).toBeNull();
		expect(retryWhen('', NOW)).toBeNull();
	});
});

describe('systemProblems', () => {
	const quiet = { dots: [up], accounts: [], targets: [], status: null, now: NOW };

	it('says nothing when all is well', () => {
		expect(systemProblems(quiet)).toEqual([]);
	});

	it('flags a publishing worker down, not the PC one', () => {
		const items = systemProblems({
			...quiet,
			dots: [
				{ role: 'nas', state: 'down', title: '' },
				{ role: 'local', state: 'down', title: '' }
			]
		});
		expect(items.map((i) => i.text)).toEqual(['The NAS worker is not running']);
		expect(items[0]).toMatchObject({ kind: 'system', key: '', level: 'error' });
	});

	it("flags a TikTok account's trouble only while posts wait for it", () => {
		const troubled = account({ error: 'spam_risk_too_many_posts\nmore' });
		expect(systemProblems({ ...quiet, accounts: [troubled] })).toEqual([]);
		const items = systemProblems({ ...quiet, accounts: [troubled], targets: [target({ account: 'a1' })] });
		expect(items.map((i) => [i.text, i.detail])).toEqual([['TikTok says @owlsnest cannot post right now', 'spam_risk_too_many_posts']]);
		// A post naming no account goes out as the platform's only one…
		expect(systemProblems({ ...quiet, accounts: [troubled], targets: [target({ account: '' })] })).toHaveLength(1);
		// …and as no one in particular once there are several.
		const other = account({ id: 'r2', account_id: 'a2', handle: 'papermoon' });
		expect(systemProblems({ ...quiet, accounts: [troubled, other], targets: [target({ account: '' })] })).toEqual([]);
		expect(systemProblems({ ...quiet, accounts: [troubled, other], targets: [target({ account: 'a2' })] })).toEqual([]);
	});

	it("flags Instagram's used-up allowance with posts due within a day", () => {
		const full = account({ platform: 'instagram', details: { quotaUsed: 100, quotaTotal: 100 } });
		const post = (hours: number) => target({ platform: 'instagram', account: 'a1', scheduled_at: iso(now + hours * H) });
		expect(systemProblems({ ...quiet, accounts: [full], targets: [post(30)] })).toEqual([]);
		const [item] = systemProblems({ ...quiet, accounts: [full], targets: [post(2), post(30)] });
		expect(item.text).toBe("@owlsnest's 100 Instagram posts in 24 h are used up");
		expect(item.detail).toMatch(/^1 post is due within a day/);
	});

	it("flags YouTube's stats not being read, per channel, and the quota nearly gone", () => {
		const status: StatsStatus = {
			polledAt: '',
			unitsToday: 5500,
			budget: 6000,
			intervalSeconds: 30,
			videos: 50,
			error: '',
			channels: {
				UC1: { title: 'Owls Nest', polledAt: '', videos: 50, error: 'quotaExceeded' },
				UC2: { title: '', polledAt: '', videos: 50, error: '' }
			}
		};
		const texts = systemProblems({ ...quiet, status }).map((i) => i.text);
		expect(texts).toEqual(['YouTube stats are not being read for Owls Nest', 'YouTube quota nearly used up']);
	});
});

describe('attentionItems', () => {
	it('leaves out what was dismissed, never a system item, errors first', () => {
		const items = attentionItems({
			dots: [{ role: 'all', state: 'down', title: '' }],
			accounts: [],
			targets: [
				target({ id: 'f', status: 'failed', scheduled_at: iso(now - H), updated: 'u1' }),
				target({ id: 'stuck', status: 'publishing', scheduled_at: iso(now - 2 * H) })
			],
			status: null,
			now: NOW,
			label,
			dismissed: ['failed:f:u1', '']
		});
		expect(items.map((i) => i.kind)).toEqual(['system', 'stuck']);
	});
});

describe('hasFailure', () => {
	it('is a failed post or one that missed its slot, nothing milder', () => {
		const items = targetProblems(
			[
				target({ id: 'stuck', status: 'publishing', scheduled_at: iso(now - 2 * H) }),
				target({ id: 'late', status: 'pending', scheduled_at: iso(now - H) })
			],
			NOW,
			label
		);
		expect(hasFailure(items)).toBe(true);
		expect(hasFailure(items.filter((i) => i.kind !== 'unsent'))).toBe(false);
		expect(hasFailure([])).toBe(false);
	});
});

describe('dismissed keys', () => {
	it('reads whatever is stored as a list of keys', () => {
		expect(readDismissed(null)).toEqual([]);
		expect(readDismissed({ dismissed: 'x' })).toEqual([]);
		expect(readDismissed({ dismissed: ['a', 3, '', 'b'] })).toEqual(['a', 'b']);
	});

	it('adds each key once, newest last, and keeps the newest when full', () => {
		expect(addDismissed(['a', 'b'], 'a', 'c', '')).toEqual(['b', 'a', 'c']);
		const full = Array.from({ length: DISMISSED_CAP }, (_, i) => `k${i}`);
		const next = addDismissed(full, 'new');
		expect(next).toHaveLength(DISMISSED_CAP);
		expect(next[0]).toBe('k1');
		expect(next.at(-1)).toBe('new');
	});
});

describe('an Instagram reel the worker is still uploading ahead (worker/igprep.mjs)', () => {
	const prep = { state: 'trying', since: iso(now - 3 * H), tries: 7, lastError: 'Instagram refused the upload (400)' };
	it('is late, not lost, once its slot has passed — a warning, never red', () => {
		const items = targetProblems(
			[target({ id: 'r', platform: 'instagram', scheduled_at: iso(now - 20 * 60_000), updated: iso(now - 30 * 60_000), prep })],
			NOW,
			label
		);
		expect(items.map((i) => [i.kind, i.level, i.key])).toEqual([['retrying', 'warn', 'retrying:r']]);
		expect(items[0].text).toBe('instagram: "Clip" is late — Instagram keeps refusing the upload');
		expect(items[0].detail).toMatch(/^Tried 7 times since \d\d:\d\d; flock keeps trying until \d\d:\d\d .* Last answer: Instagram refused/);
		expect(hasFailure(items)).toBe(false);
	});
	it('says nothing before its slot', () => {
		expect(targetProblems([target({ platform: 'instagram', scheduled_at: iso(now + H), prep })], NOW, label)).toEqual([]);
	});
	it('is never sent like any other once it is prepared and still not taken up', () => {
		const ready = { ...prep, state: 'ready' };
		const items = targetProblems(
			[target({ platform: 'instagram', scheduled_at: iso(now - 20 * 60_000), updated: iso(now - 30 * 60_000), prep: ready })],
			NOW,
			label
		);
		expect(items.map((i) => i.kind)).toEqual(['unsent']);
	});
});

describe('targetProblems: a trial reel that is none', () => {
	it('warns, and keeps the cover note apart', () => {
		const problems = targetProblems(
			[target({ id: 't', platform: 'instagram', status: 'published', scheduled_at: iso(now - H), error: 'Cover not set: no Page. Not a trial reel: Instagram published it as a normal reel.' })],
			NOW,
			label
		);
		expect(problems.map((p) => [p.key, p.detail])).toEqual(
			expect.arrayContaining([
				['cover:t', 'no Page.'],
				['trial:t', 'Instagram published it as a normal reel.']
			])
		);
	});
});
