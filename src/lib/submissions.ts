import { productLabel } from './product';
import type { PlatformId } from './types';
import { PLATFORM_IDS } from './platforms';

/**
 * Submissions: several uploads counted as one (`upload_jobs.submission`, the
 * id of the submission's first upload). On the Dashboard a submission is one
 * row, each platform's numbers added up (releases.ts' `joinSubmissions`).
 * An upload joins one in the Calendar, or — when it goes to a single
 * platform, a replacement for a post deleted there, say — on the Details step.
 */

/** A post as the choices are built from: its upload and that upload's fields. */
export interface SubmissionPost {
	job: string;
	platform: PlatformId;
	scheduled_at: string;
	status: string;
	brand: string;
	title: string;
	product: string;
	submission: string;
}

export interface SubmissionChoice {
	/** The upload to join: the submission's id, else the upload's own. */
	job: string;
	label: string;
	/** Its first post's time, ms. */
	at: number;
	platforms: PlatformId[];
	/** How many uploads it holds already. */
	uploads: number;
}

/** How far back the Details step offers submissions. */
export const CHOICE_DAYS = 30;

/**
 * The submissions an upload can join: the brand's uploads of the last
 * `CHOICE_DAYS` days, one choice per submission (or per upload in none),
 * newest first. Cancelled posts do not count.
 */
export function submissionChoices(posts: SubmissionPost[], brandId: string, now: number): SubmissionChoice[] {
	const from = now - CHOICE_DAYS * 86_400_000;
	const groups = new Map<string, { posts: SubmissionPost[]; jobs: Set<string> }>();
	for (const post of posts) {
		if (post.status === 'cancelled') continue;
		if (brandId && post.brand !== brandId) continue;
		const key = post.submission || post.job;
		const group = groups.get(key) ?? { posts: [], jobs: new Set<string>() };
		group.posts.push(post);
		group.jobs.add(post.job);
		groups.set(key, group);
	}
	const out: SubmissionChoice[] = [];
	for (const [key, group] of groups) {
		const sorted = [...group.posts].sort((a, b) => Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at));
		const at = Date.parse(sorted[0].scheduled_at);
		if (!Number.isFinite(at) || at < from) continue;
		const first = sorted[0];
		const platforms = PLATFORM_IDS.filter((p) => group.posts.some((post) => post.platform === p));
		out.push({
			job: key,
			label: productLabel(first.product) || first.title || 'Untitled',
			at,
			platforms,
			uploads: group.jobs.size
		});
	}
	return out.sort((a, b) => b.at - a.at);
}
