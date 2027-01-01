/**
 * Which cover a YouTube video has now, which ones it had before and which were
 * never on it, for the Dashboard's Replace cover (CoverDialog.svelte). YouTube
 * does not say, so it is worked out from what flock put on: the cover of the
 * upload, those asked for by hand (`video_changes` keeps the picture) and those
 * an extension swapped in. One picture can come from several of these, so they
 * are told apart by their look (`key`), not by where they were kept.
 */

export interface CoverPicture {
	/** What it looks like (lookKeys); the same for the same picture kept twice. */
	key: string;
	/** When it went on, in ms; 0 for with the upload. Empty: never. */
	at: number[];
}

export interface CoverOf<T> {
	key: string;
	/** Everywhere this picture is kept, in the order given. */
	pictures: T[];
	/** When it last went on; 0 with the upload. */
	since: number;
	/** When another one last took its place; null for the one on now or never on. */
	until: number | null;
}

export interface CoverHistory<T> {
	/** Null when flock does not know which picture is on. */
	active: CoverOf<T> | null;
	unused: CoverOf<T>[];
	/** The one replaced last first. */
	before: CoverOf<T>[];
}

/** How far apart a change and the picture noted for it may be. */
const SAME_CHANGE_MS = 5 * 60_000;

/**
 * `changes`: when a cover was changed without its picture being kept with the
 * change. One no picture accounts for is a cover flock no longer has.
 */
export function coverHistory<T extends CoverPicture>(pictures: T[], changes: number[] = []): CoverHistory<T> {
	const groups = new Map<string, T[]>();
	for (const p of pictures) groups.set(p.key, [...(groups.get(p.key) ?? []), p]);

	const times = pictures.flatMap((p) => p.at.map((at) => ({ at, key: p.key })));
	const lost = changes.filter((at) => !times.some((t) => Math.abs(t.at - at) < SAME_CHANGE_MS)).map((at) => ({ at, key: '' }));
	const line = [...times, ...lost].sort((a, b) => a.at - b.at);
	const on = line.at(-1)?.key ?? '';

	const covers = [...groups].map(([key, list]): CoverOf<T> => {
		const last = line.findLastIndex((t) => t.key === key);
		return { key, pictures: list, since: line[last]?.at ?? 0, until: last < 0 ? null : (line[last + 1]?.at ?? null) };
	});
	const used = new Set(times.map((t) => t.key));
	return {
		active: covers.find((c) => c.key === on) ?? null,
		unused: covers.filter((c) => !used.has(c.key)),
		before: covers.filter((c) => used.has(c.key) && c.key !== on).sort((a, b) => (b.until ?? 0) - (a.until ?? 0))
	};
}

/**
 * When a picture marked as used went on, without the marks of changes that are
 * not done: it is marked as soon as it is asked for.
 */
export function marksThatHeld(marks: number[], notDone: number[]): number[] {
	return marks.filter((at) => !notDone.some((asked) => Math.abs(asked - at) < 60_000));
}

/** The side of the small square pictures are compared at. */
export const LOOK_SIZE = 32;

/**
 * How far two looks may be apart and still be one picture, in 0-255 a colour:
 * the same picture saved anew is under 1, two covers of one video were 37 and
 * more (101 pairs, 1 Jan 2027).
 */
const SAME_LOOK = 4;

/**
 * Each picture's key by what it looks like (its RGBA pixels at LOOK_SIZE): the
 * id of the first one that looks the same. The same cover saved twice is no
 * different to a viewer, though its file is. One without a look is its own.
 */
export function lookKeys(pictures: { id: string; look: ArrayLike<number> | null }[]): Map<string, string> {
	const keys = new Map<string, string>();
	const firsts: { id: string; look: ArrayLike<number> }[] = [];
	for (const { id, look } of pictures) {
		const same = look && firsts.find((f) => apart(f.look, look) < SAME_LOOK);
		keys.set(id, same ? same.id : id);
		if (look && !same) firsts.push({ id, look });
	}
	return keys;
}

function apart(a: ArrayLike<number>, b: ArrayLike<number>): number {
	if (a.length !== b.length || a.length === 0) return Infinity;
	let sum = 0;
	for (let i = 0; i < a.length; i++) if (i % 4 !== 3) sum += Math.abs(a[i] - b[i]);
	return sum / (a.length * 0.75);
}
