/**
 * Which extensions are switched off (Settings → Extensions), as kept in
 * `app_settings` = { off: [ids] }, twice over: `extensions:<profile id>` is
 * what a profile does not show, and `extensions` the background work switched
 * off for everyone, which the worker reads (worker/extensions.mjs). What is
 * not named is on, so an extension just added runs without a step in between.
 */

export const EXTENSIONS_KEY = 'extensions';

/** The ids switched off, from the row as stored; anything malformed reads as none. */
export function readOff(value: unknown): string[] {
	const off = value && typeof value === 'object' ? (value as { off?: unknown }).off : null;
	if (!Array.isArray(off)) return [];
	return [...new Set(off.filter((id): id is string => typeof id === 'string' && id !== ''))];
}

/** The list after one is switched; ids this build does not have are kept. */
export function withSwitch(off: string[], id: string, on: boolean): string[] {
	const rest = off.filter((other) => other !== id);
	return on ? rest : [...rest, id].sort();
}

/** An extension's id: its file's name up to the first dot ("tiktok" for tiktok.svelte.ts). */
export function extensionId(path: string): string {
	return (path.split('/').pop() ?? '').split('.')[0];
}
