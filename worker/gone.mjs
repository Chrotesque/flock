/**
 * Posts that went from a platform: deleted there (or, on TikTok, no longer
 * public — its video list names public videos only). Each stats pass knows
 * what the platform listed just now; a stored post as new as the oldest one
 * listed that is not among them has dropped out. One such read could be a
 * platform's hiccup, so a post is called gone only after `GONE_MISSES` reads
 * in a row, and a later read that lists it again takes the mark away.
 *
 * Kept in `app_settings` / `gone_posts` = { platform: { post id: { url,
 * account, misses, since, goneAt } } }: only posts missed at least once.
 * Merged with the stored row just before each write, since the TikTok demo
 * read (another process) may write it too. The page (src/lib/goneposts.ts)
 * reads only the entries with `goneAt`.
 */

export const GONE_KEY = 'gone_posts';
export const GONE_MISSES = 2;
export const GONE_PLATFORMS = ['youtube', 'instagram', 'facebook', 'tiktok'];

/** A stored row, read field by field. */
export function readGone(raw) {
	const r = raw && typeof raw === 'object' ? raw : {};
	const out = {};
	for (const p of GONE_PLATFORMS) {
		out[p] = {};
		const side = r[p];
		if (!side || typeof side !== 'object') continue;
		for (const [id, v] of Object.entries(side)) {
			if (!id || !v || typeof v !== 'object') continue;
			const misses = Number(v.misses) || 0;
			if (misses < 1) continue;
			out[p][id] = {
				url: typeof v.url === 'string' ? v.url : '',
				account: typeof v.account === 'string' ? v.account : '',
				misses,
				since: typeof v.since === 'string' ? v.since : '',
				...(typeof v.goneAt === 'string' && v.goneAt ? { goneAt: v.goneAt } : {})
			};
		}
	}
	return out;
}

const time = (iso) => {
	const t = Date.parse(String(iso ?? '').replace(' ', 'T'));
	return Number.isFinite(t) ? t : NaN;
};

/**
 * The stored posts a read should have listed and did not: those published
 * no earlier than the oldest post it listed. `rows` are `{ id, at, url }`
 * (`at` an ISO time), `listed` the read's `{ id, at }`. Nothing when the read
 * listed nothing — an empty answer proves nothing.
 */
export function droppedOut(rows, listed) {
	const times = listed.map((l) => time(l.at)).filter(Number.isFinite);
	if (times.length === 0) return [];
	const oldest = Math.min(...times);
	const ids = new Set(listed.map((l) => String(l.id)));
	return rows.filter((row) => !ids.has(String(row.id)) && time(row.at) >= oldest);
}

/**
 * One read's verdict on a platform: `missing` ({ id, url, account }) missed
 * once more, `seen` (ids) listed again and so forgotten. Returns the new
 * state, whether it changed and the posts this read made gone.
 */
export function stepGone(stored, platform, { missing = [], seen = [] }, now) {
	const side = { ...(stored[platform] ?? {}) };
	let changed = false;
	const newlyGone = [];
	for (const id of seen) {
		if (side[String(id)]) {
			delete side[String(id)];
			changed = true;
		}
	}
	for (const m of missing) {
		const id = String(m.id);
		const prev = side[id];
		const misses = (prev?.misses ?? 0) + 1;
		const entry = { url: m.url ?? prev?.url ?? '', account: m.account ?? prev?.account ?? '', misses, since: prev?.since || now };
		if (prev?.goneAt) entry.goneAt = prev.goneAt;
		else if (misses >= GONE_MISSES) {
			entry.goneAt = now;
			newlyGone.push(id);
		}
		side[id] = entry;
		changed = true;
	}
	return { state: { ...stored, [platform]: side }, changed, newlyGone };
}

/**
 * Writes one read's verdict, merged with the stored row; logs a post that
 * became gone. A failure is passed over: it costs the mark, never the stats.
 */
export async function noteGone(pb, platform, verdict, log, label = platform) {
	if ((verdict.missing?.length ?? 0) === 0 && (verdict.seen?.length ?? 0) === 0) return;
	try {
		const stored = readGone((await pb.getSetting(GONE_KEY))?.value);
		const { state, changed, newlyGone } = stepGone(stored, platform, verdict, new Date().toISOString());
		if (!changed) return;
		await pb.setSetting(GONE_KEY, state);
		for (const id of newlyGone) {
			const url = state[platform][id]?.url;
			log(`${label}: ${id} is gone from the platform (not listed twice in a row)${url ? ` — ${url}` : ''}`);
		}
	} catch (err) {
		log(`${label}: could not note deleted posts (${String(err?.message ?? err).split('\n')[0]})`);
	}
}

/** A post flock has just deleted itself: gone at once, not after two reads. A failure leaves it to those. */
export async function markGone(pb, platform, { id, url = '', account = '' }, log) {
	try {
		const stored = readGone((await pb.getSetting(GONE_KEY))?.value);
		const now = new Date().toISOString();
		const prev = stored[platform]?.[String(id)];
		const entry = { url: url || prev?.url || '', account: account || prev?.account || '', misses: Math.max(GONE_MISSES, prev?.misses ?? 0), since: prev?.since || now, goneAt: prev?.goneAt || now };
		await pb.setSetting(GONE_KEY, { ...stored, [platform]: { ...(stored[platform] ?? {}), [String(id)]: entry } });
	} catch (err) {
		log(`deleted, but not marked as gone yet (${String(err?.message ?? err).split('\n')[0]})`);
	}
}

/**
 * A stats pass's verdict for one account: its stored rows (`post_stats`
 * shape) against the rows just read. `mine` says which stored rows are the
 * account's.
 */
export function readVerdict(stored, read, mine) {
	const listed = read.map((r) => ({ id: r.post_id, at: r.published_at }));
	const rows = stored
		.filter(mine)
		.map((r) => ({ id: r.post_id, at: r.published_at, url: r.permalink ?? '', account: r.account ?? '' }));
	return {
		missing: droppedOut(rows, listed).map(({ id, url, account }) => ({ id, url, account })),
		seen: read.map((r) => r.post_id)
	};
}
