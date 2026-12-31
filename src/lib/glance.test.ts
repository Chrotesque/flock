import { describe, expect, it } from 'vitest';
import { comingUp, dayGain, dayTime, lastOut, readHours, recentVideos, spanWords, standingOf, tally, viewsGained } from './glance';
import { overallOf, peerGroups, type Judgement, type Post, type Release, type StatPlatform } from './releases';
import type { DashTarget } from './dashboard';

const H = 3_600_000;
const NOW = new Date(2026, 10, 20, 12, 0).getTime();

function post(platform: StatPlatform, at: number, views: number, more: Partial<Post> = {}): Post {
	return {
		platform,
		record: `${platform}${at}`,
		id: `${platform}${at}`,
		url: '',
		at,
		views,
		likes: null,
		comments: null,
		followers: null,
		// Reaches `views` after two hours and stays there.
		samples: [
			[at, 0],
			[at + H, Math.round(views / 2)],
			[at + 2 * H, views]
		],
		...more
	};
}

function release(posts: Post[], more: Partial<Release> = {}): Release {
	return {
		key: posts.map((p) => p.id).join(),
		title: 'A video',
		at: Math.min(...posts.map((p) => p.at)),
		kind: 'short',
		privacy: 'public',
		duration: 30,
		thumb: '',
		posts: Object.fromEntries(posts.map((p) => [p.platform, p])),
		links: {},
		job: '',
		matched: '',
		...more
	};
}

/** Five older Shorts with 100 views each: the usual. */
const older = [5, 6, 7, 8, 9].map((d) => release([post('youtube', NOW - d * 24 * H, 100)]));

describe('recentVideos', () => {
	const run = (...uploads: Release[]) => recentVideos([...uploads, ...older], peerGroups([...uploads, ...older]), NOW - 48 * H, NOW);

	it('lists the last days only, newest first, with exact views', () => {
		const a = release([post('youtube', NOW - 30 * H, 180)]);
		const b = release([post('youtube', NOW - 5 * H, 101), post('tiktok', NOW - 5 * H, 7)]);
		const list = run(a, b);
		expect(list.map((v) => v.release)).toEqual([b, a]);
		expect(list[0].views).toBe(108);
	});

	it('says over, average and under at the same 20 % as Stats', () => {
		const list = run(
			release([post('youtube', NOW - 10 * H, 121)]),
			release([post('youtube', NOW - 11 * H, 119)]),
			release([post('youtube', NOW - 12 * H, 79)])
		);
		expect(list.map((v) => v.standing)).toEqual(['over', 'average', 'under']);
		expect(tally(list)).toEqual({ over: 1, average: 1, under: 1, open: 0 });
	});

	it('gives no verdict without a usual, for a trial reel, or where next to nothing is usual', () => {
		expect(run(release([post('tiktok', NOW - 5 * H, 50)]))[0].standing).toBe('unknown');
		expect(run(release([post('instagram', NOW - 5 * H, 50, { trial: true })]))[0].standing).toBe('trial');
		const judged = (views: number, usual: number): Judgement => ({ platform: 'youtube', age: H, views, usual, peers: 5, verdict: null });
		expect(standingOf(overallOf([judged(3, 19)]))).toBe('few');
		expect(standingOf(overallOf([judged(3, 20)]))).toBe('under');
	});

	it('leaves out what nobody can watch or was put aside', () => {
		const at = NOW - 5 * H;
		expect(run(release([post('youtube', at, 5)], { privacy: 'private' }))).toEqual([]);
		expect(run(release([post('youtube', at, 5)], { hidden: true }))).toEqual([]);
		expect(run(release([post('youtube', at, 5)], { gone: true }))).toEqual([]);
		expect(run(release([post('youtube', at, 5)], { privacy: 'private', pulled: true }))).toHaveLength(1);
		expect(run(release([post('youtube', NOW + H, 0)]))).toEqual([]);
	});

	it('goes by the newest post of an upload', () => {
		const list = run(release([post('youtube', NOW - 60 * H, 100), post('instagram', NOW - 3 * H, 9)]));
		expect(list[0].at).toBe(NOW - 3 * H);
	});
});

describe('a day', () => {
	it('counts what each video gained, a new one from nothing', () => {
		const fresh = release([post('youtube', NOW - 5 * H, 80)]);
		const yesterday = release([post('youtube', NOW - 30 * H, 40)]);
		expect(viewsGained([fresh, yesterday, ...older], NOW - 24 * H, NOW)).toBe(80);
		expect(dayGain([fresh, yesterday], [], NOW)).toEqual({ views: 80, usual: null, ratio: null, followers: null });
	});

	it('holds a day against the middle of the 14 before', () => {
		const daily = Array.from({ length: 16 }, (_, d) => release([post('youtube', NOW - (d * 24 + 5) * H, d === 1 ? 900 : 40)]));
		const fresh = release([post('tiktok', NOW - 5 * H, 40)]);
		expect(dayGain([...daily, fresh], [], NOW)).toMatchObject({ views: 80, usual: 40, ratio: 2 });
	});

	it('knows the last upload', () => {
		expect(lastOut(older, NOW)).toBe(NOW - 5 * 24 * H);
		expect(lastOut([], NOW)).toBeNull();
	});
});

describe('comingUp', () => {
	const target = (more: Partial<DashTarget>): DashTarget => ({
		id: 'x',
		job: 'a',
		platform: 'youtube',
		status: 'pending',
		scheduled_at: new Date(NOW + 6 * H).toISOString().replace('T', ' '),
		title: '',
		visibility: '',
		jobTitle: 'Owls',
		jobCreated: '',
		importing: false,
		jobError: '',
		brand: 'b1',
		...more
	});
	const run = (...list: DashTarget[]) => comingUp(list, ['b1'], NOW, NOW + 48 * H);

	it('puts an upload’s posts at one time together, in the platforms’ order', () => {
		const list = run(target({ platform: 'tiktok' }), target({ status: 'scheduled' }));
		expect(list).toHaveLength(1);
		expect(list[0].platforms).toEqual(['youtube', 'tiktok']);
	});

	it('leaves out what is out, off, too far ahead or another brand’s', () => {
		const at = (h: number) => new Date(NOW + h * H).toISOString();
		expect(
			run(
				target({ status: 'published' }),
				target({ status: 'failed' }),
				target({ scheduled_at: at(-1), status: 'scheduled' }),
				target({ scheduled_at: at(49) }),
				target({ brand: 'b2' })
			)
		).toEqual([]);
	});

	it('comes soonest first', () => {
		const list = run(target({ job: 'late', scheduled_at: new Date(NOW + 9 * H).toISOString() }), target({ job: 'soon' }));
		expect(list.map((n) => n.job)).toEqual(['soon', 'late']);
	});
});

describe('words', () => {
	it('names stretches and days', () => {
		expect([5 * 60_000, 5 * H, 47.9 * H, 50 * H].map(spanWords)).toEqual(['5 min', '5 h', '47 h', '2 days']);
		expect(dayTime(NOW + 6 * H, NOW)).toBe('Today 18:00');
		expect(dayTime(NOW + 13 * H, NOW)).toBe('Tomorrow 01:00');
		expect(dayTime(NOW - 13 * H, NOW)).toBe('Yesterday 23:00');
		expect(dayTime(NOW - 48 * H, NOW)).toBe('Wed 12:00');
	});

	it('reads the kept choice', () => {
		expect([readHours('24'), readHours('7'), readHours(null)]).toEqual([24, 48, 48]);
	});
});
