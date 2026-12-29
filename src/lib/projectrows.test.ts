import { describe, expect, it } from 'vitest';
import { filterNode, isSimilar, ordinal, projectHold, projectNodes, projectsOf, readPlaces, similarProjects, type ProjectTarget } from './projectrows';
import { buildUploads, judgeAll, type ReelRow, type YouTubeRow } from './releases';
import { NONE_GONE } from './goneposts';

const DAY = 86_400_000;
const T0 = new Date(2026, 11, 24, 12).getTime();
const iso = (ms: number) => new Date(ms).toISOString();
const target = (id: string, job: string, platform: ProjectTarget['platform'], at: number, product: string, submission = '') => ({
	id, job, platform, status: 'published', scheduled_at: iso(at), brand: 'b', product, submission, jobTitle: product,
	remote_url: platform === 'youtube' ? `https://www.youtube.com/watch?v=${id.padEnd(11, 'x')}` : `https://www.instagram.com/reel/${id}/`
});
const video = (id: string, at: number, views: number) =>
	({ id: `r${id}`, video_id: id.padEnd(11, 'x'), title: id, published_at: iso(at), privacy: 'public', live: false, duration: 30, views, likes: 1, comments: 0, history: [], thumb: '' }) as unknown as YouTubeRow;
const reel = (id: string, at: number, views: number) =>
	({ id: `r${id}`, post_id: id, caption: id, permalink: `https://www.instagram.com/reel/${id}/`, published_at: iso(at), views, likes: 0, comments: 0, history: [] }) as unknown as ReelRow;

describe('projectsOf', () => {
	it('joins the same name from Dec 22 on, whatever its case', () => {
		const list = projectsOf([target('a', 'j1', 'youtube', T0, 'Owls Nest'), target('b', 'j2', 'youtube', T0 + DAY, 'owls nest')], {}, 'b');
		expect(list).toHaveLength(1);
		expect(list[0].submissions.map((s) => [s.id, s.n])).toEqual([['j1', 1], ['j2', 2]]);
	});
	it('leaves uploads from before on their own until one is moved', () => {
		const old = target('a', 'j1', 'youtube', T0 - 20 * DAY, 'Owls Nest');
		const now = target('b', 'j2', 'youtube', T0, 'Owls Nest');
		expect(projectsOf([old, now], {}, 'b')).toHaveLength(2);
		expect(projectsOf([{ ...old, submission: 'own' }, now], {}, 'b')).toHaveLength(1);
	});
	it('counts several posts of a submission on a platform', () => {
		const list = projectsOf([target('a', 'j1', 'instagram', T0, 'Owls'), target('b', 'j2', 'instagram', T0 + DAY, 'Owls', 'j1')], {}, 'b');
		expect(list[0].submissions).toHaveLength(1);
		expect(list[0].submissions[0].platforms.instagram).toBe(2);
		expect(list[0].submissions[0].posts).toEqual(['t:a', 't:b']);
	});
});

describe('similar names', () => {
	it('knows typos, beginnings, initials and added numbers', () => {
		for (const [typed, name] of [['dark earht', 'Dark Earth'], ['pap', 'Paper Moon'], ['pm', 'Paper Moon'], ['paper moon 2', 'Paper Moon'], ['pape 3', 'Paper Moon']]) expect(isSimilar(typed, name), typed).toBe(true);
		expect(isSimilar('Owls Nest', 'Paper Moon')).toBe(false);
	});
	it('holds an upload until it is settled', () => {
		const projects = projectsOf([target('a', 'j1', 'youtube', T0, 'Paper Moon')], {}, 'b');
		const hold = (name: string, submission: string | null = null, confirmedNew = '') => projectHold(projects, { name, submission, confirmedNew });
		expect(hold('')).toContain('name');
		expect(hold('paper moon')).toContain('submission');
		expect(hold('paper moon', 'new')).toBe('');
		expect(hold('paper moon', 'j1')).toBe('');
		expect(hold('paper mon')).toContain('Similar');
		expect(hold('paper mon', null, 'papermon')).toBe('');
		expect(hold('Owls Nest')).toBe('');
		expect(similarProjects(projects, 'pm')[0].name).toBe('Paper Moon');
	});
});

describe('projectNodes', () => {
	const targets = [target('one', 'j1', 'youtube', T0, 'Paper Moon'), target('ig1', 'j1', 'instagram', T0, 'Paper Moon'), target('ig2', 'j2', 'instagram', T0 + DAY / 2, 'Paper Moon', 'j1'), target('two', 'j3', 'youtube', T0 + DAY, 'Paper Moon')];
	const videos = [video('one', T0, 100), video('two', T0 + DAY, 50)];
	const reels = [reel('ig1', T0, 10), reel('ig2', T0 + DAY / 2, 5)];
	it('adds submissions up and lists the single posts where there are several', () => {
		const { nodes } = projectNodes(buildUploads(videos, reels, targets), [], targets, {}, NONE_GONE, 'b');
		expect(nodes).toHaveLength(1);
		expect(nodes[0].release.posts.youtube?.views).toBe(150);
		expect(nodes[0].release.posts.instagram?.views).toBe(15);
		expect(nodes[0].submissions.map((s) => s.lines.length)).toEqual([2, 0]);
		const first = filterNode(nodes[0], (r) => r.at < T0 + DAY);
		expect(first?.release.posts.youtube?.views).toBe(100);
	});
	it('keeps a deleted post as a line, out of the numbers', () => {
		const gone = { ...NONE_GONE, instagram: { ig2: { url: '', goneAt: 'x' } } };
		const { nodes, aside } = projectNodes(buildUploads(videos, [reels[0]], targets), buildUploads([], [reels[1]], targets), targets, {}, gone, 'b');
		expect(nodes[0].release.posts.instagram?.views).toBe(10);
		expect(nodes[0].submissions[0].lines.map((l) => l.gone)).toEqual([true, false]);
		expect(aside).toEqual([]);
	});
	it('puts a post moved on its own, and a hand-made one, where they were placed', () => {
		const places = readPlaces({ places: { 't:ig1': { brand: 'b', project: 'Paper Moon', submission: 'j3', at: T0 }, 'p:instagram:hand': { brand: 'b', project: 'Paper Moon', submission: 'j3', at: T0 } } });
		const { nodes } = projectNodes(buildUploads(videos, [...reels, reel('hand', T0 + 9 * DAY, 7)], targets), [], targets, places, NONE_GONE, 'b');
		expect(nodes).toHaveLength(1);
		expect(nodes[0].submissions.map((s) => s.release.posts.instagram?.views).sort()).toEqual([17, 5]);
	});
});

it('judges several posts by their usuals added up', () => {
	const post = (id: string, views: number) => ({ platform: 'youtube' as const, record: id, id, url: '', at: T0, views, likes: 0, comments: 0, followers: null, samples: [[T0, 0], [T0 + 7 * DAY, views], [T0 + 8 * DAY, views]] as [number, number][] });
	const peers = [post('a', 100), post('b', 100), post('c', 100)];
	const j = judgeAll([{ post: post('x', 100), peers }, { post: post('y', 100), peers }], T0 + 8 * DAY);
	expect(j.verdict).toBe('usual');
	expect(j.posts).toBe(2);
});

it('writes ordinals', () => expect([1, 2, 3, 4, 11, 22].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '22nd']));
