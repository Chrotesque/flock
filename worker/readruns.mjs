// The stretches an account's numbers were read without a break, kept in its
// line of a stats status row (igstats, fbstats, ttstats). A history sample is
// written only when a counter moved, so on its own it cannot tell a quiet hour
// from one the worker was off; the Dashboard's views per hour need to
// (src/lib/hourviews.ts). YouTube's own are kept by stats.mjs.

/** Stretches kept per account. */
const RUNS_KEPT = 100;

/**
 * The runs with a read at `now` (ISO) added: the last one carried on when the
 * gap is at most three intervals, so a restart or a missed read opens no new
 * one, else a new one.
 */
export function noteRead(runs, now, intervalSeconds) {
	const list = Array.isArray(runs) ? runs : [];
	const last = list[list.length - 1];
	const gap = last ? Date.parse(now) - Date.parse(last.to) : NaN;
	if (gap >= 0 && gap <= 3 * intervalSeconds * 1000) return [...list.slice(0, -1), { from: last.from, to: now }];
	return [...list, { from: now, to: now }].slice(-RUNS_KEPT);
}

/**
 * One pass's runs by account, taken up once from the stored status row
 * (`field` is where it lists its accounts), so they outlive a restart. A row
 * that cannot be read is asked for again on the next pass rather than taken
 * as empty: writing over it would lose the runs in it.
 */
export function readRuns(key, field) {
	const byAccount = new Map();
	let loaded = false;
	return {
		async load(pb) {
			if (loaded) return;
			const stored = (await pb.getSetting(key))?.value?.[field];
			for (const [id, report] of Object.entries(stored ?? {})) {
				if (Array.isArray(report?.runs) && !byAccount.has(id)) byAccount.set(id, report.runs);
			}
			loaded = true;
		},
		/** The account was read at `now`. */
		note(id, now, intervalSeconds) {
			byAccount.set(id, noteRead(byAccount.get(id), now, intervalSeconds));
			return byAccount.get(id);
		},
		of: (id) => byAccount.get(id) ?? []
	};
}
