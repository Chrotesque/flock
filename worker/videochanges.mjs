/**
 * What the Dashboard's row menu asked to change on a post that is out
 * already, a `video_changes` row each (src/lib/videochanges.ts): private or
 * public, or another cover, on YouTube; deleted for good, on Instagram. Only the worker holds the tokens, so the page only
 * asks; index.mjs carries it out (youtube.mjs setYouTubePrivacy, 51 units, and
 * setYouTubeCover, 50). A worker extension that made such a change by itself
 * writes a row done already, for the Dashboard to note beside the ones asked
 * for by hand (`device` starts with "auto-" then).
 */

export const CHANGE_KINDS = ['privacy', 'cover', 'delete'];

/** What flock can change on which platform. */
const KINDS_ON = { youtube: ['privacy', 'cover'], instagram: ['delete'] };

const NAMES = { youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram', facebook: 'Facebook' };

/** A change as the page wrote it, checked; `{ error }` when it cannot be done. */
export function readVideoChange(row) {
	const text = (key) => (typeof row?.[key] === 'string' ? row[key].trim() : '');
	const platform = text('platform');
	const kind = text('kind');
	const videoId = text('video_id');
	const value = text('value');
	if (!CHANGE_KINDS.includes(kind)) return { error: `flock knows no change called "${kind}"` };
	if (!KINDS_ON[platform]?.includes(kind)) {
		return { error: `flock cannot change this on ${NAMES[platform] ?? (platform || 'no platform')}` };
	}
	if (!videoId) return { error: 'it names no video' };
	if (kind === 'privacy' && value !== 'private' && value !== 'public') return { error: `there is no visibility "${value}"` };
	// Which account is never guessed for something that cannot be undone.
	if (kind === 'delete' && !text('account')) return { error: 'it names no account' };
	if (kind === 'cover' && !text('file')) return { error: 'it has no picture' };
	return { platform, kind, videoId, account: text('account'), value, file: text('file') };
}

/** What a change is called while it runs, and in the Log once done or refused. */
export function changeWords(ask) {
	if (ask.kind === 'cover') return { doing: 'Replacing the cover', done: 'Replaced the cover', not: 'Cover not replaced' };
	if (ask.kind === 'delete') return { doing: 'Deleting it', done: 'Deleted', not: 'Not deleted' };
	return { doing: `Making it ${ask.value}`, done: `Made ${ask.value}`, not: `Not made ${ask.value}` };
}

/**
 * The stats row with its new visibility, for the Dashboard to show at once: the
 * next read of a video past the stats window never comes.
 */
export function privacyStats(row, privacy) {
	const data = row.data && typeof row.data === 'object' ? row.data : {};
	return { privacy, data: { ...data, status: { ...(data.status ?? {}), privacyStatus: privacy } } };
}
