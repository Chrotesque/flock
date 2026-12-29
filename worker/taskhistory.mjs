// What a worker did in the last 48 hours, for the page's Worker screen.
//
// The heartbeat only names what is in hand; a task that ends goes into
// `app_settings` / `worker_history_<role>` = { items }, newest first, one
// entry per task. Each worker writes only its own row. The rules are here;
// heartbeat.mjs keeps the list.
//
// States: `done`, `failed`, `retry` (refused, and tried again by itself),
// `checking` (it threw, and the platform is being asked whether the post
// went out), `interrupted` (the worker stopped in the middle) and `stopped`
// (put back in the queue on purpose: moved, or given a later time).

export const KEEP_MS = 48 * 3_600_000;
/** Entries kept at most, so the row stays small whatever happens. */
const MOST = 300;
/** A copy that fails is tried again by every pass: one entry, not one a minute. */
const SAME_MS = 30 * 60_000;
/** What a later answer from the platform may still change. */
const OPEN = new Set(['retry', 'checking', 'interrupted']);

export const historyKey = (role) => `worker_history_${role}`;

const cut = (text, most) => (text.length > most ? `${text.slice(0, most - 1)}…` : text);

/** The entry for a task that ended. */
export function entryOf(task, outcome, now) {
	const { state = 'done', error = '', note = '', release = '' } = outcome;
	return {
		id: task.id,
		text: cut(task.text, 200),
		...(task.job ? { job: task.job } : {}),
		...(task.platform ? { platform: task.platform } : {}),
		startedAt: task.startedAt,
		endedAt: new Date(now).toISOString(),
		state,
		...(error ? { error: cut(String(error).split('\n')[0], 300) } : {}),
		...(note ? { note: cut(note, 200) } : {}),
		...(release ? { release } : {})
	};
}

/** Whether `entry` is another try at what `earlier` could not do. */
function sameWork(earlier, entry) {
	if (earlier.text !== entry.text || earlier.job !== entry.job || earlier.platform !== entry.platform) return false;
	if (earlier.state === 'retry') return true;
	return earlier.state === 'failed' && !entry.platform && Date.parse(entry.endedAt) - Date.parse(earlier.endedAt) < SAME_MS;
}

/** The list with those older than 48 hours, and any past the most kept, left out. */
export function prune(items, now) {
	return items.filter((item) => now - Date.parse(item.endedAt) < KEEP_MS).slice(0, MOST);
}

/** The list with `entry` on top; another try takes the place of the one before, counted. */
export function addEntry(items, entry, now) {
	const earlier = items.find((item) => sameWork(item, entry));
	const added = earlier ? { ...entry, tries: (earlier.tries ?? 1) + 1 } : entry;
	return prune([added, ...items.filter((item) => item !== earlier)], now);
}

/**
 * The list with the newest entry for a post brought up to date, once the
 * platform has said what became of it; the same list when nothing is open.
 */
export function settleEntry(items, { job, platform }, outcome) {
	const at = items.findIndex((item) => item.job === job && item.platform === platform);
	if (at < 0 || !OPEN.has(items[at].state)) return items;
	// Asked again every tick while the platform has no answer: nothing new.
	if (items[at].state === outcome.state) return items;
	const { error: _error, note: _note, ...rest } = items[at];
	const settled = {
		...rest,
		state: outcome.state ?? 'done',
		...(outcome.error ? { error: cut(String(outcome.error).split('\n')[0], 300) } : {}),
		...(outcome.note ? { note: cut(outcome.note, 200) } : {}),
		...(outcome.release ? { release: outcome.release } : {})
	};
	return items.map((item, i) => (i === at ? settled : item));
}

/** What the run before this one still had in hand when it ended, as entries. */
export function interruptedEntries(beat, run) {
	if (!beat || beat.run === run) return [];
	const at = Date.parse(beat.stoppedAt ?? beat.beatAt);
	if (!Number.isFinite(at)) return [];
	return (beat.doing ?? [])
		.filter((task) => task.id && task.startedAt && !task.passing)
		.map((task) => entryOf(task, { state: 'interrupted' }, at));
}

/** Stored entries as they can be trusted. */
export function readItems(value) {
	const items = Array.isArray(value?.items) ? value.items : [];
	return items.filter((item) => item && typeof item.id === 'string' && typeof item.text === 'string' && Number.isFinite(Date.parse(item.endedAt)));
}
