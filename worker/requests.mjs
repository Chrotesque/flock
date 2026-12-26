/**
 * Releasing a post at once, or deleting it, as the Calendar asked by writing
 * `request` on the row (src/lib/postactions.ts). The page does what touches
 * PocketBase alone itself — a post flock still holds has its time set to now
 * or its row deleted — and asks the worker only when a platform holds the
 * post for its time, because only the worker holds the tokens:
 *
 * - `publish` a YouTube video held private with `publishAt`: made public now
 * - `resend`  a reel Facebook holds: deleted there and queued again for now
 *             (Facebook will not take a time nearer than 10 minutes)
 * - `remove`  either, for a delete: deleted on the platform, then the row
 * - `now`     flock holds it after all: its time becomes now
 * - `forget`  flock holds it after all, for a delete: the row goes
 * - `retext`  an edit of a video YouTube or a reel Facebook holds or has put
 *             out (uploadedit.ts): YouTube's title, description, tags,
 *             playlists, paid promotion and cover, Facebook's caption and cover, changed there
 * - `apply`   an edit, flock holding the post after all: its row takes it
 * - `wait`    being published right now: asked again on the next tick
 * - `drop`    nothing flock can do: the request is cleared, with why
 *
 * Decided from the row as it is now, not as it was when the page asked.
 */
import { facebookVideoId, youtubeVideoId } from './moves.mjs';

const NAMES = { youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram', facebook: 'Facebook' };

/** A request as the page wrote it; null when there is none. An edit carries what the post becomes, and what it was. */
export function readRequest(raw) {
	if (!raw || typeof raw !== 'object') return null;
	if (raw.kind !== 'release' && raw.kind !== 'delete' && raw.kind !== 'edit') return null;
	const text = (key, from = raw) => (typeof from?.[key] === 'string' ? from[key] : '');
	const request = { kind: raw.kind, requestedAt: text('requestedAt'), by: text('by') };
	if (raw.kind !== 'edit') return request;
	const options = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});
	const before = raw.before && typeof raw.before === 'object' ? raw.before : {};
	return {
		...request,
		title: text('title'),
		description: text('description'),
		options: options(raw.options),
		before: { title: text('title', before), description: text('description', before), options: options(before.options) }
	};
}

export function requestStep(row, { held = false } = {}) {
	const request = readRequest(row?.request);
	if (!request) return { action: 'none' };
	if (held || row.status === 'publishing') return { action: 'wait', request };
	const name = NAMES[row.platform] ?? row.platform;
	if (request.kind === 'edit') return editStep(row, request, name);
	if (row.status === 'published') return { action: 'drop', request, reason: `it is out on ${name} already` };
	const onPlatform = row.status === 'scheduled' || Boolean(row.remote_url);
	if (!onPlatform) return { action: request.kind === 'delete' ? 'forget' : 'now', request };

	const remoteId =
		row.platform === 'youtube' ? youtubeVideoId(row.remote_url) : row.platform === 'facebook' ? facebookVideoId(row) : '';
	if (row.platform !== 'youtube' && row.platform !== 'facebook') {
		return { action: 'drop', request, reason: `flock cannot change a ${name} post once ${name} has it` };
	}
	if (!remoteId) return { action: 'drop', request, reason: `its ${name} link names no video` };
	if (request.kind === 'delete') return { action: 'remove', request, remoteId };
	return { action: row.platform === 'youtube' ? 'publish' : 'resend', request, remoteId };
}

/** An edit: a YouTube video's or Facebook reel's changed there, wherever it stands; flock's own post rewritten. */
function editStep(row, request, name) {
	const onPlatform = row.status === 'scheduled' || row.status === 'published' || Boolean(row.remote_url);
	if (!onPlatform) return { action: 'apply', request };
	if (row.platform !== 'youtube' && row.platform !== 'facebook') {
		return { action: 'drop', request, reason: `${name} lets flock change nothing on a post once it has it` };
	}
	const remoteId = row.platform === 'youtube' ? youtubeVideoId(row.remote_url) : facebookVideoId(row);
	if (!remoteId) return { action: 'drop', request, reason: `its ${name} link names no video` };
	return { action: 'retext', request, remoteId };
}

/**
 * What a post YouTube was told to put out now is written down as. Its slot
 * becomes the time it went out, since the Calendar places a post by its slot;
 * one YouTube had put out already went out at its own slot and keeps it.
 */
export function releasedPatch(done, at) {
	return { status: 'published', published_at: at, request: null, ...(done?.alreadyOut ? {} : { scheduled_at: at }) };
}
