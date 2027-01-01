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
	// Only hiding has a timer.
	const minutes = kind === 'privacy' && value === 'private' ? Math.min(Math.max(Math.round(Number(row.minutes)) || 0, 0), MAX_MINUTES) : 0;
	return { platform, kind, videoId, account: text('account'), value, file: text('file'), minutes };
}

/* ---- private for a while ----
 *
 * A hide with `minutes` gets a second row, public and with the time it is
 * `due`, written before the video is hidden so that a worker stopped in
 * between still shows it again. That row is tried until it works: a video left
 * private is worse than one shown late.
 */

const MAX_MINUTES = 24 * 60;
/** Hiding and showing, a read and a write each. */
const HIDE_UNITS = 102;
const SHOW_UNITS = 51;
const DAY_UNITS = 10_000;

export const isTimer = (row) => Boolean(row?.due);

/** The rows to carry out now: the changes asked for, and the timers that ran out and are not waiting for their next try. */
export function changesNow(rows, now, nextTry = new Map()) {
	return rows.filter((r) => !isTimer(r) || (!(Date.parse(r.due) > now) && !(nextTry.get(r.id)?.at > now)));
}

/** A video's own timers. */
export function timersOf(rows, videoId) {
	return rows.filter((r) => isTimer(r) && r.video_id === videoId && r.status === 'pending');
}

/** The row that shows a hidden video again. */
export function timerRow(row, at) {
	return { platform: row.platform, video_id: row.video_id, account: row.account, kind: 'privacy', value: 'public', title: row.title, status: 'pending', device: row.device, job: row.job, due: new Date(at).toISOString() };
}

/** Why a video is not hidden for a while: today's units would not reach to show it again; '' when they do. `timers`: videos waiting to be shown. */
export function timerRefusal(units, timers) {
	if (units + timers * SHOW_UNITS + HIDE_UNITS <= DAY_UNITS) return '';
	return "today's YouTube quota would not reach to show it again, so it was left public";
}

/** How long to wait after the nth failed try to show a video: a minute, doubling up to 15. */
export function showAgainIn(tries) {
	return Math.min(60_000 * 2 ** Math.max(tries - 1, 0), 15 * 60_000);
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
