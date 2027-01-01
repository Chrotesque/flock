import { describe, expect, it } from 'vitest';
import { comingUp, dayGain, dayTime, lastOut, oneProject, outSince, projectRows, projectsAhead, readHours, spanWords, standingOf, viewsGained, whenWords } from './glance';
import { overallOf, peerGroups, type Judgement, type Post, type Release, type StatPlatform } from './releases';
import type { ProjectNode } from './projectrows';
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

const sub = (release: Release, n = 1) => ({ id: release.key, n, release, lines: [], live: true, uploads: [release] });
const project = (name: string, ...list: Release[]): ProjectNode => ({
	key: name,
	name,
	named: true,
	submissions: list.map((r, i) => sub(r, i + 1)),
	release: list[0]
});

describe('projectRows', () => {
	const run = (...nodes: ProjectNode[]) =>
		projectRows(nodes, peerGroups([...nodes.flatMap((n) => n.submissions.map((s) => s.release)), ...older]), NOW - 48 * H, NOW);
	const single = (...list: Release[]) => run(...list.map((r, i) => project(`p${i}`, r)));

	it('gives a project the exact views of what went out lately, and names the rest beside it', () => {
		const old = release([post('youtube', NOW - 90 * H, 1000)]);
		const a = release([post('youtube', NOW - 30 * H, 180), post('tiktok', NOW - 30 * H, 7)]);
		const b = release([post('youtube', NOW - 5 * H, 101)]);
		const [row] = run(project('Paper Moon', old, a, b));
		expect(row.recent.map((s) => s.n)).toEqual([3, 2]);
		expect(row.earlier.map((s) => s.n)).toEqual([1]);
		expect([row.views, row.allViews]).toEqual([288, 1288]);
		expect(row.platforms.map((p) => [p.platform, p.views, p.posts])).toEqual([
			['youtube', 281, 2],
			['tiktok', 7, 1]
		]);
		// 281 on YouTube where 200 are usual for two.
		expect(row.overall).toMatchObject({ views: 281, usual: 200, left: ['tiktok'] });
		expect(row.standing).toBe('over');
	});

	it('keeps one with nothing out lately, counted whole', () => {
		const [row] = run(project('Paper Moon', release([post('youtube', NOW - 90 * H, 60)]), release([post('youtube', NOW - 80 * H, 40)])));
		expect(row.recent).toEqual([]);
		expect([48, 81, 90].map((h) => outSince(row.node, NOW - h * H, NOW))).toEqual([false, true, true]);
		expect([row.views, row.allViews, row.standing]).toEqual([100, 100, 'under']);
	});

	it('puts projects known to be one together', () => {
		const at = (h: number) => release([post('youtube', NOW - h * H, 100)]);
		const one = oneProject([project('paper moon', at(90), at(70)), project('Paper Moon', at(80), at(5))]);
		expect(one.name).toBe('Paper Moon');
		expect(one.submissions.map((s) => [s.n, (NOW - s.release.at) / H])).toEqual([[1, 90], [2, 80], [3, 70], [4, 5]]);
		expect(run(one)[0]).toMatchObject({ views: 100, allViews: 400 });
	});

	it('puts the newest project on top', () => {
		const at = (h: number) => release([post('youtube', NOW - h * H, 100)]);
		expect(run(project('a', at(20)), project('b', at(60), at(3)), project('c', at(9))).map((r) => r.key)).toEqual(['b', 'c', 'a']);
	});

	it('says over, average and under at the same 20 % as Stats', () => {
		const list = single(
			release([post('youtube', NOW - 10 * H, 121)]),
			release([post('youtube', NOW - 11 * H, 119)]),
			release([post('youtube', NOW - 12 * H, 79)])
		);
		expect(list.map((v) => v.standing)).toEqual(['over', 'average', 'under']);
		expect(list.map((row) => row.standing).sort()).toEqual(['average', 'over', 'under']);
	});

	it('gives no verdict without a usual, for a trial reel, or where next to nothing is usual', () => {
		expect(single(release([post('tiktok', NOW - 5 * H, 50)]))[0].standing).toBe('unknown');
		expect(single(release([post('instagram', NOW - 5 * H, 50, { trial: true })]))[0].standing).toBe('trial');
		const judged = (views: number, usual: number): Judgement => ({ platform: 'youtube', age: H, views, usual, peers: 5, verdict: null });
		expect(standingOf(overallOf([judged(3, 19)]))).toBe('few');
		expect(standingOf(overallOf([judged(3, 20)]))).toBe('under');
	});

	it('leaves out what nobody can watch or was put aside', () => {
		const at = NOW - 5 * H;
		expect(single(release([post('youtube', at, 5)], { privacy: 'private' }))).toEqual([]);
		expect(single(release([post('youtube', at, 5)], { hidden: true }))).toEqual([]);
		expect(single(release([post('youtube', at, 5)], { gone: true }))).toEqual([]);
		expect(single(release([post('youtube', at, 5)], { privacy: 'private', pulled: true }))).toHaveLength(1);
		expect(single(release([post('youtube', NOW + H, 0)]))).toEqual([]);
		const gone = project('p', release([post('youtube', at, 5)]), release([post('youtube', at, 9)]));
		gone.submissions[1].live = false;
		expect(run(gone)[0].views).toBe(5);
	});

	it('goes by the newest post of a submission', () => {
		const list = single(release([post('youtube', NOW - 60 * H, 100), post('instagram', NOW - 3 * H, 9)]));
		expect(list[0].at).toBe(NOW - 3 * H);
		expect(list[0].recent).toHaveLength(1);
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

	it('is a line per project, with how many posts go to each platform', () => {
		const at = (h: number) => new Date(NOW + h * H).toISOString();
		const list = run(
			target({ job: 'b', product: 'Owl', scheduled_at: at(9), platform: 'instagram' }),
			target({ job: 'b', product: 'Owl', scheduled_at: at(9) }),
			target({ job: 'c', product: 'Moon', scheduled_at: at(7) }),
			target({ job: 'a', product: 'Owl', scheduled_at: at(6) })
		);
		const ahead = projectsAhead(list, (n) => n.product);
		expect(ahead.map((p) => [p.key, p.uploads.map((n) => n.job)])).toEqual([
			['Owl', ['a', 'b']],
			['Moon', ['c']]
		]);
		expect(ahead[0].platforms).toEqual([
			{ platform: 'youtube', posts: 2 },
			{ platform: 'instagram', posts: 1 }
		]);
	});
});

describe('words', () => {
	it('names stretches and days', () => {
		expect([5 * 60_000, 5 * H, 47.9 * H, 50 * H].map(spanWords)).toEqual(['5 min', '5h', '47h', '2 days']);
		expect(dayTime(NOW + 6 * H, NOW)).toBe('today 18:00');
		expect(dayTime(NOW + 13 * H, NOW)).toBe('tomorrow 01:00');
		expect(dayTime(NOW - 13 * H, NOW)).toBe('yesterday 23:00');
		expect(dayTime(NOW - 48 * H, NOW)).toBe('Wed 12:00');
		expect(dayTime(NOW - 7 * 24 * H, NOW)).toBe('13 Nov');
	});

	it('says how long first, then when', () => {
		expect(whenWords(NOW - 4 * H, NOW)).toBe('4h ago, today 08:00');
		expect(whenWords(NOW + 20 * H, NOW)).toBe('in 20h, tomorrow 08:00');
	});

	it('reads the kept choice', () => {
		expect([readHours('24'), readHours('7'), readHours(null)]).toEqual([24, 48, 48]);
	});
});
