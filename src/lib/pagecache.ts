/**
 * What a page showed last, kept in this browser, so it opens on that at once
 * while PocketBase is read afresh. Only ever a stand-in: every store still
 * reads its rows and replaces what came from here, and nothing is written to
 * PocketBase from it.
 *
 * Two places. Small rows (brands, settings) go to localStorage, which can be
 * read before the first paint; the Dashboard's videos with all their samples
 * run to megabytes and go to IndexedDB. A browser that keeps neither simply
 * opens empty, as before.
 */
import { PB_URL } from './pb';

/**
 * Raise it when a kept shape changes in a way the page could not read — a
 * field added to DashboardVideo that a calculation relies on, say. Everything
 * kept under another number is ignored.
 */
export const CACHE_SHAPE = 2;

export interface Kept<T> {
	shape: number;
	/** The server it was read from: another one's rows are never shown. */
	server: string;
	/** When it was read, in ms. */
	at: number;
	value: T;
}

export function pack<T>(value: T, at: number, server: string = PB_URL): Kept<T> {
	return { shape: CACHE_SHAPE, server, at, value };
}

/** A kept entry when it is this server's and in today's shape, else null. */
export function unpack<T>(raw: unknown, server: string = PB_URL): Kept<T> | null {
	if (!raw || typeof raw !== 'object') return null;
	const kept = raw as Kept<T>;
	if (kept.shape !== CACHE_SHAPE || kept.server !== server || kept.value == null) return null;
	return typeof kept.at === 'number' && Number.isFinite(kept.at) ? kept : null;
}

/* ---- small rows ---- */

const PREFIX = 'flock.cache.';

export function keepSmall(key: string, value: unknown): void {
	try {
		localStorage.setItem(PREFIX + key, JSON.stringify(pack(value, Date.now())));
	} catch {
		// Blocked or full: the page opens without it.
	}
}

export function keptSmall<T>(key: string): T | null {
	try {
		return unpack<T>(JSON.parse(localStorage.getItem(PREFIX + key) ?? 'null'))?.value ?? null;
	} catch {
		return null;
	}
}

/* ---- large ones ---- */

const DB = 'flock-cache';
const STORE = 'pages';

/** A browser that has not handed out its database by then is not waited for: the page reads everything afresh. */
const OPEN_WITHIN_MS = 1500;

let opening: Promise<IDBDatabase> | null = null;

function database(): Promise<IDBDatabase> {
	opening ??= new Promise<IDBDatabase>((resolve, reject) => {
		const request = indexedDB.open(DB, 1);
		request.onupgradeneeded = () => request.result.createObjectStore(STORE);
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
		setTimeout(() => reject(new Error('The browser did not open its database.')), OPEN_WITHIN_MS);
	});
	return opening;
}

export async function keepLarge(key: string, value: unknown, at: number): Promise<void> {
	try {
		const db = await database();
		db.transaction(STORE, 'readwrite').objectStore(STORE).put(pack(value, at), key);
	} catch {
		// Blocked or full: the page opens without it.
	}
}

export async function keptLarge<T>(key: string): Promise<Kept<T> | null> {
	try {
		const db = await database();
		return await new Promise((resolve) => {
			const request = db.transaction(STORE).objectStore(STORE).get(key);
			request.onsuccess = () => resolve(unpack<T>(request.result));
			request.onerror = () => resolve(null);
		});
	} catch {
		return null;
	}
}

/** Takes a kept page away. */
export async function dropLarge(key: string): Promise<void> {
	try {
		const db = await database();
		db.transaction(STORE, 'readwrite').objectStore(STORE).delete(key);
	} catch {
		// Nothing was kept then.
	}
}

/* ---- how old ---- */

/**
 * Numbers read longer ago than this are marked as old. An open page reads
 * every two minutes, so it never gets there unless its reads fail.
 */
export const OLD_AFTER_MS = 5 * 60_000;

export function isOld(readAt: number, now: number): boolean {
	return readAt > 0 && now - readAt > OLD_AFTER_MS;
}
