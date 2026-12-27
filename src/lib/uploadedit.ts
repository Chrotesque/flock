import { CAMPAIGN_OPTION } from './jestrcampaign';
import { PLATFORMS } from './platforms';
import { actionPlan, readRequest, type ActionPost } from './postactions';
import { landReason, lockReason, SYNCED } from './reschedule';
import { PAID_PROMOTION_OPTION } from './studio';
import { optionName } from './uploadrecord';
import type { OptionValues, PlatformId, UploadTarget } from './types';

/**
 * Editing an upload that is queued: the Calendar's right-click → Edit opens
 * it in the upload wizard, filled in, and confirming saves over it.
 *
 * Who holds each post decides what an edit can do, as for moves
 * (reschedule.ts). A post flock still holds — pending, its slot ahead and not
 * yet taken up, or failed with nothing on the platform — is the page's to
 * rewrite: text, options, time, cover, even the video. A YouTube video or
 * Facebook reel the platform already holds for its time is the worker's
 * (worker/requests.mjs): YouTube's title, description, tags, playlists,
 * paid promotion and cover, Facebook's caption and cover change through their APIs, the time through
 * the move the Calendar already makes, nothing else; another video goes up
 * as a new upload, the old one deleted there. Anything out already, being
 * sent, or about to be, is left as it is: it opens locked, with why.
 *
 * What changed is worked out against the upload as it was loaded into the
 * wizard (`baseline`), not against the stored rows: the text there is what
 * was typed, before the platform's rules ran, and options gain keys the
 * registry added since, so only what was actually touched counts — an
 * untouched post is not written, and an untouched YouTube video not sent
 * to YouTube.
 */

export type EditPost = Pick<UploadTarget, 'id' | 'platform' | 'status' | 'scheduled_at' | 'title' | 'description' | 'options'> & {
	remote_url?: string;
	handle?: unknown;
	request?: unknown;
	account?: string;
};

/** Who carries out an edit of a post, or why it cannot be edited. */
export type EditHold = { by: 'page' } | { by: 'worker' } | { refused: string };

/** The platforms whose post the worker edits once the platform holds it. */
export const WORKER_EDITS: readonly PlatformId[] = ['youtube', 'facebook'];

export function editHold(post: ActionPost, now = Date.now()): EditHold {
	const name = PLATFORMS[post.platform]?.label ?? post.platform;
	if (post.status === 'cancelled') return { refused: 'It was cancelled.' };
	const locked = lockReason(post, now);
	if (locked) return { refused: locked };
	switch (post.status) {
		case 'failed':
			return post.remote_url ? { refused: `${name} has it; see the upload's overview.` } : { by: 'page' };
		case 'scheduled':
			if (!SYNCED.includes(post.platform)) return { refused: `${name} has it.` };
			if (!WORKER_EDITS.includes(post.platform)) return { refused: `${name} has it already; flock cannot edit it there yet.` };
			return { by: 'worker' };
		default:
			return { by: 'page' };
	}
}

/** What a post was, or is to be: the text that goes out, its options and its time. */
export interface EditState {
	title: string;
	description: string;
	options: OptionValues;
	/** The instant (ISO). */
	at: string;
}

/** A post as the wizard has it at the save. */
export interface EditRow extends EditState {
	platform: PlatformId;
	/** To go out as soon as the worker sees it. */
	immediate: boolean;
	/** On the upload's own video still; false when another one was picked for it. */
	kept: boolean;
	/** Its picture against the one the edit opened with: another, none, or the same (absent). */
	cover?: 'changed' | 'removed';
}

/** What a post's edit touched. */
export interface EditChanges {
	text: boolean;
	/** Option keys whose value differs. */
	options: string[];
	time: boolean;
	/** Its picture changed or taken off. */
	cover: boolean;
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const minute = (iso: string): number => Math.floor(Date.parse(String(iso).replace(' ', 'T')) / 60_000);

export function editChanges(base: EditState, row: EditRow): EditChanges {
	const keys = [...new Set([...Object.keys(base.options), ...Object.keys(row.options)])].sort();
	return {
		text: row.title !== base.title || row.description !== base.description,
		options: keys.filter((key) => !same(base.options[key], row.options[key])),
		time: row.immediate || minute(row.at) !== minute(base.at),
		cover: Boolean(row.cover)
	};
}

export function changedAnything(changes: EditChanges): boolean {
	return changes.text || changes.options.length > 0 || changes.time || changes.cover;
}

/**
 * The option keys YouTube lets a video it holds change through the API:
 * the tags (the list sent, and the boxes it was put together from), the
 * playlists and paid promotion. Visibility, category, languages and the rest went in with the
 * upload and stay.
 */
export const YOUTUBE_EDITABLE: readonly string[] = [
	'tags',
	...(PLATFORMS.youtube.tagBudget?.keys ?? []),
	'playlists',
	'playlist',
	PAID_PROMOTION_OPTION
];

/**
 * What each platform lets a post it holds change through its API beyond the
 * text and the time, and those changes in words. Facebook's reel takes a new
 * caption and a new cover; it has no options to change.
 */
const WORKER_EDITABLE: Partial<Record<PlatformId, { keys: readonly string[]; words: string }>> = {
	youtube: { keys: YOUTUBE_EDITABLE, words: 'its title, description, tags, playlists, paid promotion and cover' },
	facebook: { keys: [], words: 'its caption and cover' }
};

/**
 * Options that are flock's own notes and reach no platform. A change to one
 * is saved in flock whoever holds the post, and never stops a save.
 */
export const LOCAL_OPTIONS: readonly string[] = [CAMPAIGN_OPTION];

/** An option key in the screens' words. */
const optionLabel = optionName;

/** What the worker is asked to change on a post the platform holds. */
export interface EditRequest {
	kind: 'edit';
	requestedAt: string;
	by: string;
	title: string;
	description: string;
	options: OptionValues;
	/** As the post stood, for the playlists to leave and the Log line. */
	before: { title: string; description: string; options: OptionValues };
	/** A new cover: the upload's picture for the platform, written there before this was asked. */
	cover?: boolean;
}

export type EditStep =
	/** A post flock holds, rewritten in place. */
	| { kind: 'update'; id: string; platform: PlatformId; patch: Record<string, unknown>; changes: EditChanges }
	/** A post the platform holds: the worker told of new text (`request`) and/or a new time (`at`). */
	| { kind: 'ask'; id: string; platform: PlatformId; request: Omit<EditRequest, 'requestedAt' | 'by'> | null; at: string | null; changes: EditChanges }
	/** flock's own notes on a post (`LOCAL_OPTIONS`), written on its row; its platform hears nothing. */
	| { kind: 'note'; id: string; platform: PlatformId; patch: { options: OptionValues }; changes: EditChanges }
	/** A platform ticked on the edit: a new post on the upload. */
	| { kind: 'add'; platform: PlatformId }
	/** A post given another video: it goes with the new upload, and this one goes. */
	| { kind: 'replace'; id: string; platform: PlatformId; by: 'page' | 'worker' }
	/** A post unticked on the edit. */
	| { kind: 'remove'; id: string; platform: PlatformId; by: 'page' | 'worker' };

export interface EditInput {
	/** The upload's posts, read afresh at the save. */
	posts: EditPost[];
	/** The posts as loaded into the wizard, by platform: what changed is measured against them. */
	baseline: Partial<Record<PlatformId, EditState>>;
	/** The platforms that opened in the edit — the ones it may change or take away. */
	opened: PlatformId[];
	/** The wizard's posts at the save. */
	rows: EditRow[];
	now?: number;
}

/**
 * What saving an edit does, post by post, or why it cannot be saved —
 * refusals name the platform. Nothing is written unless nothing is refused,
 * so a post the worker took up since the edit opened stops the whole save
 * rather than half of it.
 */
export function planEdit({ posts, baseline, opened, rows, now = Date.now() }: EditInput): {
	steps: EditStep[];
	refused: string[];
} {
	const steps: EditStep[] = [];
	const refused: string[] = [];
	const name = (platform: PlatformId) => PLATFORMS[platform]?.label ?? platform;
	const nowIso = new Date(now).toISOString();

	for (const row of rows) {
		const post = posts.find((p) => p.platform === row.platform);
		if (!post) {
			if (row.kept) steps.push({ kind: 'add', platform: row.platform });
			// On another video the new upload carries it; nothing here to do.
			continue;
		}
		if (!opened.includes(row.platform)) {
			refused.push(`${name(row.platform)}: it was locked when the edit opened.`);
			continue;
		}
		const hold = editHold(post, now);
		if (!row.kept) {
			if ('refused' in hold) refused.push(`${name(row.platform)}: ${hold.refused}`);
			else steps.push({ kind: 'replace', id: post.id, platform: row.platform, by: hold.by });
			continue;
		}
		const base = baseline[row.platform];
		const all = base
			? editChanges(base, row)
			: { text: true, options: Object.keys(row.options), time: true, cover: Boolean(row.cover) };
		const local = all.options.filter((key) => LOCAL_OPTIONS.includes(key));
		const changes = { ...all, options: all.options.filter((key) => !local.includes(key)) };
		const note = (): EditStep => {
			const options = { ...post.options };
			for (const key of local) {
				if (row.options[key] === undefined) delete options[key];
				else options[key] = row.options[key];
			}
			return {
				kind: 'note',
				id: post.id,
				platform: row.platform,
				patch: { options },
				changes: { text: false, options: local, time: false, cover: false }
			};
		};
		if (!changedAnything(changes)) {
			if (local.length > 0) steps.push(note());
			continue;
		}
		if ('refused' in hold) {
			refused.push(`${name(row.platform)}: ${hold.refused}`);
			continue;
		}
		if (changes.time && !row.immediate) {
			const why = landReason(post, new Date(row.at), now);
			if (why) {
				refused.push(`${name(row.platform)}: ${why}`);
				continue;
			}
		}

		if (hold.by === 'page') {
			const patch: Record<string, unknown> = {
				title: row.title,
				description: row.description,
				options: row.options,
				scheduled_at: row.immediate ? nowIso : row.at
			};
			// A failed post saved again goes out again, as a Retry would send it.
			if (post.status === 'failed') Object.assign(patch, { status: 'pending', error: '', handle: null });
			steps.push({ kind: 'update', id: post.id, platform: row.platform, patch, changes: all });
			continue;
		}

		// The platform holds it: only what its API can change.
		if (row.immediate) {
			refused.push(`${name(row.platform)}: ${name(row.platform)} holds it for its time — release it from the Calendar's menu instead.`);
			continue;
		}
		const editable = WORKER_EDITABLE[row.platform] ?? { keys: [], words: 'its text' };
		const fixed = changes.options.filter((key) => !editable.keys.includes(key));
		if (fixed.length > 0) {
			refused.push(
				`${name(row.platform)}: ${name(row.platform)} has the video already, so only ${editable.words} ` +
					`can change — not ${fixed.map((key) => optionLabel(row.platform, key)).join(', ')}.`
			);
			continue;
		}
		if (row.cover === 'removed') {
			refused.push(`${name(row.platform)}: ${name(row.platform)} keeps the cover it has; pick another picture rather than none.`);
			continue;
		}
		// Written at once, so it holds even if the platform turns the rest down.
		if (local.length > 0) steps.push(note());
		const asks = changes.text || changes.options.length > 0 || changes.cover;
		steps.push({
			kind: 'ask',
			id: post.id,
			platform: row.platform,
			request: asks
				? {
						kind: 'edit',
						title: row.title,
						description: row.description,
						options: row.options,
						before: { title: post.title, description: post.description, options: post.options },
						...(changes.cover ? { cover: true } : {})
					}
				: null,
			at: changes.time ? row.at : null,
			changes
		});
	}

	for (const platform of opened) {
		if (rows.some((row) => row.platform === platform)) continue;
		const post = posts.find((p) => p.platform === platform);
		if (!post) continue;
		const plan = actionPlan('delete', post, now);
		if ('refused' in plan) refused.push(`${name(platform)}: not taken off — ${plan.refused}`);
		else steps.push({ kind: 'remove', id: post.id, platform, by: plan.by });
	}

	return { steps, refused };
}

/** A step in the Log's words, for the "Edited" line of its post. */
export function stepWords(step: EditStep): string {
	const name = PLATFORMS[step.platform]?.label ?? step.platform;
	const what = (changes: EditChanges) =>
		[
			changes.text ? 'text' : '',
			...changes.options.map((key) => optionLabel(step.platform, key)),
			changes.cover ? 'cover' : '',
			changes.time ? 'time' : ''
		]
			.filter(Boolean)
			.join(', ');
	switch (step.kind) {
		case 'update':
			return `${name}: ${what(step.changes)} changed`;
		case 'ask':
			return `${name}: ${what(step.changes)} — the worker changes it on ${name}`;
		case 'note':
			return `${name}: ${what(step.changes)} changed, in flock only`;
		case 'add':
			return `${name}: added`;
		case 'replace':
			return step.by === 'worker'
				? `${name}: goes up again with the new video — the worker deletes the old one on ${name}`
				: `${name}: goes with the new video`;
		case 'remove':
			return step.by === 'worker' ? `${name}: taken off — the worker deletes it on ${name}` : `${name}: taken off`;
	}
}

/** Whether a post is being edited by the worker right now (its `request`). */
export function editing(post: { request?: unknown }): boolean {
	return readRequest(post.request)?.kind === 'edit';
}
