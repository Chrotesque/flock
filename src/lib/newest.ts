/**
 * Newest first: the rule every page that shows numbers or posts loads by. A
 * read is asked for newest first and taken apart while it arrives, so the
 * latest day is on screen long before the oldest row is in; what the page
 * held from the last visit stays, greyed out, until the same day has been
 * read again. This is the arithmetic; stores/newest.svelte.ts does the
 * reading, and a page's store only says which rows it is made of
 * (stores/dashdata.svelte.ts, stores/posts.svelte.ts).
 */
import { isOld } from './pagecache';

/**
 * Takes the rows of a PocketBase list out of its JSON while it arrives:
 * `{"items":[{…},{…}],…}`, each row handed over as soon as its last brace is in.
 */
export class RowPicker {
	#text = '';
	#i = 0;
	#depth = 0;
	#start = -1;
	#inString = false;
	#escaped = false;

	push<T = Record<string, unknown>>(chunk: string): T[] {
		const rows: T[] = [];
		this.#text += chunk;
		const s = this.#text;
		let i = this.#i;
		for (; i < s.length; i++) {
			const c = s.charCodeAt(i);
			if (this.#inString) {
				if (this.#escaped) this.#escaped = false;
				else if (c === 92) this.#escaped = true;
				else if (c === 34) this.#inString = false;
			} else if (c === 34) this.#inString = true;
			else if (c === 123) {
				if (++this.#depth === 2) this.#start = i;
			} else if (c === 125) {
				if (this.#depth-- === 2 && this.#start >= 0) {
					rows.push(JSON.parse(s.slice(this.#start, i + 1)) as T);
					this.#start = -1;
				}
			}
		}
		// Only the row still arriving is kept: a brand's samples run to megabytes.
		const from = this.#start >= 0 ? this.#start : i;
		this.#text = s.slice(from);
		if (this.#start >= 0) this.#start = 0;
		this.#i = i - from;
		return rows;
	}
}

/** PocketBase's own form of a moment, as its filters compare it. */
export const pbTime = (ms: number): string => new Date(ms).toISOString().replace('T', ' ');

/** A PocketBase moment in ms; NaN for none. */
export const rowTime = (value: unknown): number => Date.parse(String(value ?? '').replace(' ', 'T'));

/** How far one of a page's reads has come. */
export interface Progress {
	/** The moment of the last row it gave; Infinity before the first. */
	at: number;
	done: boolean;
	/** How much later than its own row's another read's row can be that belongs with it. */
	lead?: number;
}

/** The moment every read has passed: nothing newer is still to come. */
export function frontier(reads: Progress[]): number {
	return reads.reduce((most, r) => (r.done ? most : Math.max(most, r.at + (r.lead ?? 0))), -Infinity);
}

/** Posts of one video go out within this of each other when they are paired by time alone (releases.ts: two hours). */
const PAIRED_MS = 3 * 3_600_000;

/**
 * Where the days that are in completely begin, given the frontier: the first
 * local midnight a pairing's reach after it. A day is shown whole or not at
 * all, so no video stands there with half its platforms.
 */
export function dayEdge(at: number): number {
	if (!Number.isFinite(at)) return at;
	const day = new Date(at + PAIRED_MS);
	const start = new Date(day.getFullYear(), day.getMonth(), day.getDate());
	if (start.getTime() < day.getTime()) start.setDate(start.getDate() + 1);
	return start.getTime();
}

/** What a page may show of a brand, and how current it is. */
export interface BrandView {
	/** Every row of it is held, from the last visit or read now. */
	whole: boolean;
	/** From here on every row is held: the rows before it may have gaps. */
	edge: number;
	/** From here on every row is as the server has it now. */
	fresh: number;
	/** When it was last read to the end, in ms; 0 for never. */
	readAt: number;
	/** It was read to the end since the page opened. */
	current: boolean;
	/** Old numbers are being replaced, day by day. */
	reviving: boolean;
	/** The stretch a page asked for ahead of everything else, once it is in. */
	window: [number, number] | null;
}

export const NOTHING: BrandView = {
	whole: false,
	edge: Infinity,
	fresh: Infinity,
	readAt: 0,
	current: false,
	reviving: false,
	window: null
};

/** How a number of that moment is drawn: greyed out, just replaced, or as ever. */
export type Look = 'old' | 'lit' | '';

export function lookAt(view: BrandView, at: number, now: number): Look {
	if (view.reviving) return at >= view.fresh ? 'lit' : 'old';
	return isOld(view.readAt, now) ? 'old' : '';
}

/** Whether every day from `at` on is in. */
export function reaches(view: BrandView, at: number): boolean {
	return view.whole || view.edge <= at;
}

/** Whether the days between are in, by the page's own stretch or by the read having passed them. */
export function covers(view: BrandView, from: number, to: number): boolean {
	return reaches(view, from) || Boolean(view.window && view.window[0] <= from && view.window[1] >= to);
}

/** Newly read rows over those held, each once, newest first, as many as are kept. */
export function joinNewest<T extends { id: string; created: string }>(read: T[], held: T[], most: number): T[] {
	const have = new Set(read.map((row) => row.id));
	return [...read, ...held.filter((row) => !have.has(row.id))].sort((a, b) => b.created.localeCompare(a.created)).slice(0, most);
}
