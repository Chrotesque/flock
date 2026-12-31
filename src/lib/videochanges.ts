import type { PlatformId } from './types';
import { REFUSED_SHOWN_MS, postKey, type RenameStatus, type TitleRequest } from './retitle';

/**
 * Changing a post that is out already, from the Dashboard's Edit mode: a
 * YouTube video made private or public or given another cover, an Instagram
 * post deleted for good. As for a rename (retitle.ts) the page
 * only writes a row, `video_changes`, and the worker that publishes carries it
 * out (worker/videochanges.mjs). An extension that made such a change by
 * itself writes one done already. The rows are kept: an opened row's hourly
 * views note each change in the hour it was made, those by hand with a hand.
 */

export type ChangeKind = 'privacy' | 'cover' | 'delete';
export type Privacy = 'private' | 'public';

export interface VideoChange {
	id: string;
	platform: PlatformId;
	video_id: string;
	kind: ChangeKind;
	/** What it was made; '' for a cover or a deletion. */
	value: Privacy | '';
	/** What YouTube had before, once done; '' when not known. */
	before: string;
	title: string;
	status: RenameStatus;
	error: string;
	created: string;
	updated: string;
	/** Who asked: a profile's name, or an extension's. */
	device: string;
}

export function readVideoChange(row: Record<string, unknown>): VideoChange {
	const text = (key: string) => (typeof row[key] === 'string' ? (row[key] as string) : '');
	const value = text('value');
	const status = text('status');
	const kind = text('kind');
	return {
		id: text('id'),
		platform: text('platform') as PlatformId,
		video_id: text('video_id'),
		kind: kind === 'cover' || kind === 'delete' ? kind : 'privacy',
		value: value === 'private' || value === 'public' ? value : '',
		before: text('before'),
		title: text('title'),
		status: status === 'done' || status === 'failed' ? status : 'pending',
		error: text('error'),
		created: text('created'),
		updated: text('updated'),
		device: text('device')
	};
}

const time = (iso: string) => Date.parse(iso.replace(' ', 'T'));

/** Made by an extension on its own rather than by someone: they sign as "auto-…". */
export function isAutomatic(device: string | undefined): boolean {
	return /^auto-/.test(device ?? '');
}

/** A done change that changed something: a video that was so already did not. */
const changed = (c: VideoChange) => c.status === 'done' && !(c.kind === 'privacy' && c.before === c.value);

/** The YouTube videos last made private from flock: they were out, so the Dashboard goes on counting them. */
export function pulledVideos(changes: VideoChange[]): Set<string> {
	const newest = new Map<string, VideoChange>();
	for (const c of changes) {
		if (c.kind !== 'privacy' || !changed(c)) continue;
		const had = newest.get(c.video_id);
		if (!had || time(c.updated) >= time(had.updated)) newest.set(c.video_id, c);
	}
	// An unlisted one was not counted before either.
	return new Set([...newest.values()].filter((c) => c.value === 'private' && c.before !== 'unlisted').map((c) => c.video_id));
}

/** What a release's row says about its changes: those waiting for the worker, and those refused in the last day and not asked again. */
export function changeNotes(posts: { platform: string; id: string }[], changes: VideoChange[], now: number): { waiting: VideoChange[]; refused: VideoChange[] } {
	const keys = new Set(posts.map((p) => postKey(p.platform, p.id)));
	const newest = new Map<string, VideoChange>();
	for (const c of changes) {
		const key = postKey(c.platform, c.video_id);
		if (!keys.has(key)) continue;
		const had = newest.get(`${key}:${c.kind}`);
		if (!had || time(c.created) >= time(had.created)) newest.set(`${key}:${c.kind}`, c);
	}
	const list = [...newest.values()];
	return {
		waiting: list.filter((c) => c.status === 'pending'),
		refused: list.filter((c) => c.status === 'failed' && now - time(c.updated) < REFUSED_SHOWN_MS)
	};
}

/** A change on a row: while it waits, and once refused. */
export function changeWord(c: Pick<VideoChange, 'kind' | 'value'>): { waiting: string; refused: string } {
	if (c.kind === 'cover') return { waiting: 'being given a new cover…', refused: 'cover not replaced' };
	if (c.kind === 'delete') return { waiting: 'being deleted…', refused: 'not deleted' };
	return { waiting: `being made ${c.value}…`, refused: `not made ${c.value}` };
}

/** What the menu can make of a video with this visibility: the other one, for an unlisted video both. */
export function privacyOffers(privacy: string): Privacy[] {
	if (privacy === 'public') return ['private'];
	if (privacy === 'private') return ['public'];
	return ['public', 'private'];
}

/* ---- the notes in the hourly views ---- */

export interface MadeNote {
	platform: string;
	video: string;
	at: number;
	/** What happened, a word or two: "renamed", "new cover", "private", "public". */
	word: string;
	/** The same with what it was, for the tooltip. */
	words: string;
	/** By someone, rather than by an extension. */
	byHand: boolean;
	/** Who or what: a profile's name, "auto-yt". */
	by: string;
}

/** Every done rename and change, oldest first. */
export function madeNotes(renames: TitleRequest[], changes: VideoChange[]): MadeNote[] {
	const of = (r: TitleRequest | VideoChange, word: string, words: string): MadeNote => ({
		platform: r.platform,
		video: r.video_id,
		at: time(r.updated),
		word,
		words,
		byHand: !isAutomatic(r.device),
		by: r.device ?? ''
	});
	return [
		...renames.filter((r) => r.status === 'done').map((r) => of(r, 'renamed', `Renamed: “${r.title}”`)),
		...changes
			// A deleted post has no hours to note it in.
			.filter((c) => changed(c) && c.kind !== 'delete')
			.map((c) => (c.kind === 'cover' ? of(c, 'new cover', 'New cover') : of(c, c.value, `Made ${c.value}`)))
	]
		.filter((n) => Number.isFinite(n.at))
		.sort((a, b) => a.at - b.at);
}

export interface NoteGroup {
	word: string;
	byHand: boolean;
	notes: MadeNote[];
}

/** Notes of one hour as they are shown: the same thing done the same way once, with how often. */
export function groupNotes(notes: MadeNote[]): NoteGroup[] {
	const out: NoteGroup[] = [];
	for (const note of notes) {
		const same = out.find((g) => g.word === note.word && g.byHand === note.byHand);
		if (same) same.notes.push(note);
		else out.push({ word: note.word, byHand: note.byHand, notes: [note] });
	}
	return out;
}

/* ---- a new cover ---- */

/** YouTube's own limit is higher for some; flock keeps to 10 MB as on Upload. */
export const COVER_MAX_BYTES = 10 * 1024 * 1024;

/** Why a file cannot be a cover on YouTube; '' when it can. */
export function coverProblem(file: { type: string; size: number }): string {
	if (file.type !== 'image/jpeg' && file.type !== 'image/png') return 'A cover is a JPEG or a PNG.';
	if (file.size > COVER_MAX_BYTES) return 'A cover is at most 10 MB.';
	return '';
}
