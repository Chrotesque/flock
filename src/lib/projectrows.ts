import {
	STAT_PLATFORMS,
	linkKey,
	mergeReleases,
	type Post,
	type Release,
	type StatPlatform
} from './releases';
import type { GonePosts } from './goneposts';
import type { PlatformId } from './types';

/**
 * Projects and submissions. A project is what the videos are about — one
 * brand's game, by name (`upload_jobs.product`) — and holds submissions; a
 * submission holds posts, one or several per platform (`upload_jobs.submission`,
 * its first upload's id or one made up for it). Not projects.ts, which is the
 * folders files arrive in.
 *
 * Uploads from before `PROJECTS_SINCE` were named freely ("mound 1", "mound 2"),
 * so each is a project of its own whatever it is called, until it is moved
 * into one. A post moved on its own, or posted by hand, has its place in
 * `app_settings` / `project_places`.
 */

/** From this day on (local time) the same name means the same project. */
export const PROJECTS_SINCE = new Date(2026, 11, 22).getTime();

export const PLACES_KEY = 'project_places';

/** Where a single post was put. */
export interface Place {
	brand: string;
	project: string;
	submission: string;
	/** When the post went out, ms: a submission of hand posts alone has no upload to say so. */
	at: number;
}

/** By `t:<upload_targets id>`, or `p:<platform>:<post id>` for a post no upload made. */
export type Places = Record<string, Place>;

export const targetKey = (id: string) => `t:${id}`;
export const handKey = (post: Pick<Post, 'platform' | 'id'>) => `p:${post.platform}:${post.id}`;

/** The stored row, read field by field. */
export function readPlaces(raw: unknown): Places {
	const list = raw && typeof raw === 'object' ? (raw as { places?: unknown }).places : null;
	if (!list || typeof list !== 'object') return {};
	const out: Places = {};
	for (const [key, v] of Object.entries(list as Record<string, unknown>)) {
		const p = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
		if (!/^[tp]:/.test(key) || typeof p.submission !== 'string' || !p.submission) continue;
		out[key] = {
			brand: typeof p.brand === 'string' ? p.brand : '',
			project: typeof p.project === 'string' ? p.project : '',
			submission: p.submission,
			at: typeof p.at === 'number' ? p.at : 0
		};
	}
	return out;
}

/** A name as names are compared: case, accents, spaces and punctuation aside. */
export function looseName(name: string): string {
	return name
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/&/g, 'and')
		.replace(/[^\p{L}\p{N}]/gu, '');
}

/* ---- the projects flock's posts make ---- */

/** A post as projects are built from: its own fields and its upload's. */
export interface ProjectTarget {
	id: string;
	job: string;
	platform: PlatformId;
	status: string;
	scheduled_at: string;
	brand?: string;
	product?: string;
	submission?: string;
	title?: string;
}

export interface SubmissionInfo {
	id: string;
	/** 1 for the project's first. */
	n: number;
	at: number;
	/** How many posts it has on each platform. */
	platforms: Partial<Record<PlatformId, number>>;
	/** Each post's key, as `Places` writes it, oldest first. */
	posts: string[];
}

export interface ProjectInfo {
	key: string;
	name: string;
	brand: string;
	submissions: SubmissionInfo[];
	/** Found by its name; false for an upload from before, or one with no name, which stands alone. */
	named: boolean;
}

interface Group {
	id: string;
	brand: string;
	name: string;
	/** When the member that named it went out. */
	nameAt: number;
	at: number;
	/** An upload that goes by its name, or none from before: see `goesByName`. */
	strong: boolean;
	old: boolean;
	platforms: Partial<Record<PlatformId, number>>;
	posts: { key: string; at: number }[];
}

/** Whether a submission is found by its name: not one of an upload from before that a single post was merely put into. */
const goesByName = (g: { strong: boolean; old: boolean }) => g.strong || !g.old;

const byName = (t: ProjectTarget, start: Map<string, number>) =>
	Boolean(t.submission) || (start.get(t.job) ?? 0) >= PROJECTS_SINCE;

/** Each submission of the brand with its name, by id. */
function submissionsOf(targets: ProjectTarget[], places: Places, brand: string): Map<string, Group> {
	const start = new Map<string, number>();
	for (const t of targets) {
		const at = Date.parse(t.scheduled_at);
		if (Number.isFinite(at)) start.set(t.job, Math.min(start.get(t.job) ?? Infinity, at));
	}
	const out = new Map<string, Group>();
	const add = (id: string, name: string, at: number, how: 'name' | 'alone' | 'placed', platform: PlatformId, key: string) => {
		const group = out.get(id) ?? { id, brand, name: '', nameAt: Infinity, at: Infinity, strong: false, old: false, platforms: {}, posts: [] };
		if (name.trim() && at < group.nameAt) {
			group.name = name.trim();
			group.nameAt = at;
		}
		group.at = Math.min(group.at, at);
		group.strong ||= how === 'name';
		group.old ||= how === 'alone';
		group.platforms[platform] = (group.platforms[platform] ?? 0) + 1;
		group.posts.push({ key, at });
		out.set(id, group);
	};
	for (const t of targets) {
		if (t.status === 'cancelled' || (brand && t.brand !== brand)) continue;
		const at = Date.parse(t.scheduled_at);
		if (!Number.isFinite(at)) continue;
		const place = places[targetKey(t.id)];
		if (place) add(place.submission, place.project, at, 'placed', t.platform, targetKey(t.id));
		else add(t.submission || t.job, t.product ?? '', at, byName(t, start) ? 'name' : 'alone', t.platform, targetKey(t.id));
	}
	for (const [key, place] of Object.entries(places)) {
		if (!key.startsWith('p:') || (brand && place.brand !== brand)) continue;
		add(place.submission, place.project, place.at, 'placed', key.split(':')[1] as PlatformId, key);
	}
	return out;
}

const projectKey = (g: { id: string; brand: string; name: string; strong: boolean; old: boolean }) =>
	goesByName(g) && looseName(g.name) ? `n:${g.brand}:${looseName(g.name)}` : `s:${g.id}`;

/** A brand's projects, the one with the newest submission first; each one's submissions oldest first. */
export function projectsOf(targets: ProjectTarget[], places: Places, brand: string): ProjectInfo[] {
	const byKey = new Map<string, Group[]>();
	for (const group of submissionsOf(targets, places, brand).values()) {
		const key = projectKey(group);
		byKey.set(key, [...(byKey.get(key) ?? []), group]);
	}
	return [...byKey]
		.map(([key, groups]) => {
			groups.sort((a, b) => a.at - b.at);
			return {
				key,
				// The newest spelling: names were tidied over time.
				name: groups[groups.length - 1].name,
				brand,
				named: key.startsWith('n:'),
				submissions: groups.map((g, i) => ({ id: g.id, n: i + 1, at: g.at, platforms: g.platforms, posts: g.posts.sort((a, b) => a.at - b.at).map((p) => p.key) }))
			};
		})
		.sort((a, b) => b.submissions[b.submissions.length - 1].at - a.submissions[a.submissions.length - 1].at);
}

/** 1st, 2nd, 3rd, 11th. */
export function ordinal(n: number): string {
	const teen = n % 100 >= 11 && n % 100 <= 13;
	return `${n}${teen ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
}

/* ---- naming one on the Upload page ---- */

function distance(a: string, b: string): number {
	let last = Array.from({ length: b.length + 1 }, (_, i) => i);
	for (let i = 1; i <= a.length; i++) {
		const row = [i];
		for (let j = 1; j <= b.length; j++) {
			row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
		}
		last = row;
	}
	return last[b.length];
}

/** Whether a typed name may mean an existing one: a typo, its beginning, its initials, or a number added. */
export function isSimilar(typed: string, existing: string): boolean {
	const a = looseName(typed);
	const b = looseName(existing);
	if (a.length < 2 || !b || a === b) return false;
	const initials = looseName(
		existing
			.split(/[^\p{L}\p{N}]+/u)
			.map((word) => word.charAt(0))
			.join('')
	);
	if (initials.length > 1 && a === initials) return true;
	if (a.length > 2 && b.startsWith(a)) return true;
	if (b.length > 3 && a.startsWith(b)) return true;
	const plain = a.replace(/\d+$/, '');
	if (plain.length > 3 && plain !== a && b.startsWith(plain)) return true;
	return distance(a, b) <= Math.floor(Math.max(a.length, b.length) / 4);
}

/** The project with exactly this name, however it is written. */
export function projectNamed(projects: ProjectInfo[], name: string): ProjectInfo | undefined {
	const loose = looseName(name);
	return loose ? projects.find((p) => p.named && looseName(p.name) === loose) : undefined;
}

/** Existing projects a typed name may mean, nearest first. */
export function similarProjects(projects: ProjectInfo[], name: string, max = 3): ProjectInfo[] {
	const a = looseName(name);
	return projects
		.filter((p) => p.named && isSimilar(name, p.name))
		.map((p) => ({ p, d: distance(a, looseName(p.name)) }))
		.sort((x, y) => x.d - y.d)
		.slice(0, max)
		.map(({ p }) => p);
}

/** What an upload still has to say about where it belongs; '' once it is settled. */
export function projectHold(
	projects: ProjectInfo[],
	choice: { name: string; submission: string | null; confirmedNew: string }
): string {
	if (!looseName(choice.name)) return 'Enter the project name.';
	const project = projectNamed(projects, choice.name);
	if (project) {
		return choice.submission === 'new' || project.submissions.some((s) => s.id === choice.submission)
			? ''
			: `Choose which submission of ${project.name} this is.`;
	}
	if (choice.confirmedNew !== looseName(choice.name) && similarProjects(projects, choice.name).length > 0) {
		return 'Similar projects exist: pick one, or confirm this is a new project.';
	}
	return '';
}

/* ---- the Dashboard's rows ---- */

/** One post, as a release of its own, so a row can be drawn of it. */
export interface PostLine {
	platform: StatPlatform;
	release: Release;
	gone: boolean;
}

export interface SubmissionNode {
	id: string;
	n: number;
	/** Its posts still up, together; with no posts when every one was deleted. */
	release: Release;
	/** The single posts, of the platforms with several or a deleted one. */
	lines: PostLine[];
	live: boolean;
	uploads: Release[];
}

export interface ProjectNode {
	key: string;
	name: string;
	/** Found by its name (`ProjectInfo.named`). */
	named: boolean;
	submissions: SubmissionNode[];
	/** Every submission together. */
	release: Release;
}

const isGone = (gone: GonePosts, post: Post) => Boolean(gone[post.platform][post.id]);

function lineOf(upload: Release, post: Post, deleted: boolean): PostLine {
	const p = post.platform;
	return {
		platform: p,
		gone: deleted,
		release: {
			...upload,
			key: `post:${p}:${post.id}`,
			at: post.at,
			posts: { [p]: post },
			links: { [p]: post.url },
			parts: undefined,
			...(deleted ? { gone: true } : {})
		}
	};
}

/** A submission's uploads as one, named after its main one: flock's with the most posts, the first of them. */
function joined(uploads: Release[], id: string): Release {
	const count = (r: Release) => (r.job ? 10 : 0) + Object.values(r.posts).filter(Boolean).length;
	const main = [...uploads].sort((a, b) => count(b) - count(a) || a.at - b.at)[0];
	const { title, job, kind, duration, thumb, matched } = main;
	return { ...mergeReleases(uploads, id), title, job, kind, duration, matched, ...(thumb ? { thumb } : {}), at: Math.max(...uploads.map((r) => r.at)) };
}

/** Several submissions as one release: numbers added up, dated by the newest, belonging to no single upload. */
export function projectRelease(key: string, submissions: SubmissionNode[]): Release {
	const live = submissions.filter((s) => s.live);
	if (live.length === 1 && submissions.length === 1) return live[0].release;
	const uploads = live.flatMap((s) => s.uploads);
	const newest = [...uploads].sort((a, b) => b.at - a.at)[0];
	return { ...mergeReleases(uploads, key), key: `project:${key}`, title: newest.title, thumb: newest.thumb, duration: newest.duration, at: newest.at, job: '', submission: undefined };
}

/**
 * The brand's videos by project. `shown` and `away` are the uploads before
 * joining (hiddenvideos.ts' `uploadsWithHidden`). A deleted post stays as a
 * line of its submission, never counted; one whose whole project is deleted,
 * and a post hidden by hand, comes back in `aside`, to be shown as before.
 */
export function projectNodes(
	shown: Release[],
	away: Release[],
	targets: (ProjectTarget & { remote_url?: string })[],
	places: Places,
	gone: GonePosts,
	brand: string
): { nodes: ProjectNode[]; aside: Release[] } {
	const byJob = new Map<string, ProjectTarget>();
	const byLink = new Map<string, string>();
	const start = new Map<string, number>();
	for (const t of targets) {
		byJob.set(t.job, t);
		const link = linkKey(t.platform, t.remote_url);
		if (link) byLink.set(`${t.platform}:${link}`, t.id);
		const at = Date.parse(t.scheduled_at);
		if (Number.isFinite(at)) start.set(t.job, Math.min(start.get(t.job) ?? Infinity, at));
	}
	const placeOf = (post: Post): Place | undefined => {
		const id = byLink.get(`${post.platform}:${linkKey(post.platform, post.url)}`);
		return places[handKey(post)] ?? (id ? places[targetKey(id)] : undefined);
	};

	interface Building {
		id: string;
		brand: string;
		name: string;
		nameAt: number;
		strong: boolean;
		old: boolean;
		uploads: Release[];
		deleted: { upload: Release; post: Post }[];
	}
	const groups = new Map<string, Building>();
	const groupFor = (id: string, name: string, at: number, how: 'name' | 'alone' | 'placed'): Building => {
		const g = groups.get(id) ?? { id, brand, name: '', nameAt: Infinity, strong: false, old: false, uploads: [], deleted: [] };
		if (name.trim() && at < g.nameAt) {
			g.name = name.trim();
			g.nameAt = at;
		}
		g.strong ||= how === 'name';
		g.old ||= how === 'alone';
		groups.set(id, g);
		return g;
	};
	const homeOf = (upload: Release): Building => {
		const job = upload.job ? byJob.get(upload.job) : undefined;
		if (!job) return groupFor(upload.key, '', upload.at, 'alone');
		return groupFor(
			job.submission || job.job,
			job.product ?? '',
			upload.at,
			byName(job, start) ? 'name' : 'alone'
		);
	};

	for (const upload of shown) {
		const stays: Release['posts'] = {};
		let left = 0;
		for (const p of STAT_PLATFORMS) {
			const post = upload.posts[p];
			if (!post) continue;
			const place = placeOf(post);
			if (!place) {
				stays[p] = post;
				left++;
				continue;
			}
			groupFor(place.submission, place.project, post.at, 'placed').uploads.push({
				...lineOf(upload, post, false).release,
				key: `${upload.key}:${p}`
			});
		}
		if (left === 0) continue;
		const whole = left === Object.values(upload.posts).filter(Boolean).length;
		homeOf(upload).uploads.push(whole ? upload : { ...upload, posts: stays });
	}

	const aside: Release[] = [];
	for (const upload of away) {
		const hiddenPosts: Release['posts'] = {};
		let some = false;
		for (const p of STAT_PLATFORMS) {
			const post = upload.posts[p];
			if (!post) continue;
			if (!isGone(gone, post)) {
				hiddenPosts[p] = post;
				some = true;
				continue;
			}
			const place = placeOf(post);
			const home = place ? groupFor(place.submission, place.project, post.at, 'placed') : homeOf(upload);
			home.deleted.push({ upload, post });
		}
		if (some) aside.push({ ...upload, posts: hiddenPosts, hidden: true });
	}

	const byKey = new Map<string, Building[]>();
	for (const g of groups.values()) {
		const key = projectKey(g);
		const list = byKey.get(key);
		if (list) list.push(g);
		else byKey.set(key, [g]);
	}

	const nodes: ProjectNode[] = [];
	for (const [key, list] of byKey) {
		if (list.every((g) => g.uploads.length === 0)) {
			// All of it deleted: a row per upload, as the filter's Hidden shows them.
			const uploads = new Map<Release, Release['posts']>();
			for (const { upload, post } of list.flatMap((g) => g.deleted)) {
				uploads.set(upload, { ...(uploads.get(upload) ?? {}), [post.platform]: post });
			}
			for (const [upload, posts] of uploads) aside.push({ ...upload, key: `${upload.key}:gone`, posts, hidden: true, gone: true });
			continue;
		}
		const firstAt = (g: Building) => Math.min(...g.uploads.map((r) => r.at), ...g.deleted.map((d) => d.post.at));
		list.sort((a, b) => firstAt(a) - firstAt(b));
		const submissions = list.map((g, i): SubmissionNode => {
			const live = g.uploads.length > 0;
			const release = !live
				? { ...g.deleted[0].upload, key: `sub:${g.id}`, posts: {}, links: {}, gone: true }
				: g.uploads.length === 1
					? g.uploads[0]
					: joined(g.uploads, g.id);
			const lines: PostLine[] = [];
			for (const p of STAT_PLATFORMS) {
				const up = g.uploads.flatMap((r) => (r.posts[p] ? [lineOf(r, r.posts[p]!, false)] : []));
				const down = g.deleted.filter((d) => d.post.platform === p).map((d) => lineOf(d.upload, d.post, true));
				if (up.length > 1 || down.length > 0) lines.push(...[...up, ...down].sort((a, b) => b.release.at - a.release.at));
			}
			return { id: g.id, n: i + 1, release, lines, live, uploads: g.uploads };
		});
		nodes.push({ key, named: key.startsWith('n:'), name: [...list].reverse().find((g) => g.name)?.name ?? '', submissions, release: projectRelease(key, submissions) });
	}
	return { nodes, aside };
}

/** A project with only the submissions that pass, its numbers from those; null when none does. */
export function filterNode(node: ProjectNode, keep: (release: Release) => boolean): ProjectNode | null {
	const submissions = node.submissions.filter((s) => (s.live ? keep(s.release) : true));
	if (!submissions.some((s) => s.live)) return null;
	if (submissions.length === node.submissions.length) return node;
	return { ...node, submissions, release: projectRelease(node.key, submissions) };
}
