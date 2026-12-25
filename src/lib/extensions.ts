import type { Component } from 'svelte';
import type { PlatformId } from './types';
import { extensionId } from './extensionswitch';
import { extensionSwitches } from './stores/extensions.svelte';

/**
 * Extensions: additions to flock that are not part of its repository. Every
 * `.ts` file in `src/extensions/` (gitignored, so whoever builds flock keeps
 * their own) whose default export is an `Extension` is built in, and named
 * after its file. Settings → Extensions lists them, each with a switch
 * (stores/extensions.svelte.ts) that holds for everyone on this flock; one
 * switched off is stopped and shows nothing anywhere. One that is on can
 * bring settings, sidebar pages (`/extensions?page=<id>`), dashboard scopes,
 * settings on Settings → Dashboard, keys of a flock block it reads and
 * something shown over every page. An extension's worker half is the file of
 * the same name in `src/extensions/worker/` (worker/extensions.mjs). How to
 * write one: EXTENSIONS.md.
 */

/** A puzzle piece: the Extensions section's mark, and an extension page's icon by default. */
export const EXTENSION_ICON =
	'M4 7h3a1 1 0 0 0 1-1V5a2 2 0 0 1 4 0v1a1 1 0 0 0 1 1h3a1 1 0 0 1 1 1v3a1 1 0 0 0 1 1h1a2 2 0 0 1 0 4h-1a1 1 0 0 0-1 1v3a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1v-1a2 2 0 0 0-4 0v1a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1h1a2 2 0 0 0 0-4H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1';

export interface ExtensionPage {
	/** In the address, `/extensions?page=<id>`; unique across extensions. */
	id: string;
	/** The sidebar link's name. */
	label: string;
	/** The line under it; "Extension" when left out. */
	hint?: string;
	/** An SVG path in a 24×24 box, stroked like the other links' icons. */
	icon?: string;
	/** A filled mark in place of `icon`, a brand's logo say: its path and the viewBox that is drawn in. */
	logo?: { viewBox: string; path: string };
	/** Its place among the extension pages, lowest first; 100 when left out, and equal ones in extension order. */
	order?: number;
	/** The page itself, rendered in the content area. */
	Page: Component;
	/** Whether its link and page are there now, read reactively; always when left out. */
	shown?: () => boolean;
}

/** One set of accounts the dashboard shows: a brand's, as a local scope names it. */
export interface DashboardGroup {
	/** Shown on each of its videos while several groups are in view. */
	label: string;
	/** The YouTube channel id its videos are on; '' for none. */
	channel: string;
	/** The Instagram account id its reels are on; '' for none. */
	instagram: string;
	/** The Facebook Page id its reels are on; '' or absent for none. */
	facebook?: string;
	/** The TikTok account (open id) its videos are on; '' or absent for none. */
	tiktok?: string;
	/** The brand id its posts belong to. */
	brand: string;
	/** A CSS colour its rows are tinted with, while several groups are in view. */
	colour?: string;
}

/**
 * A button an extension puts beside the dashboard's brand buttons. While
 * chosen, the dashboard shows its groups instead of the brand in view —
 * each group's videos and reels paired only among themselves. The tracked
 * dashboard never shows more than one brand at a time by itself.
 */
export interface DashboardScope {
	label: string;
	/** Its tooltip. */
	title?: string;
	/** Whether it is chosen; read reactively. */
	active: () => boolean;
	select: () => void;
	/** Called when a brand is chosen instead. */
	release: () => void;
	groups: () => DashboardGroup[];
	/**
	 * Shown when a brand button is right-clicked while this scope is chosen, at
	 * the pointer, in place of the brand's month over month — which `open` opens.
	 */
	BrandMenu?: Component<{ brand: string; x: number; y: number; close: () => void; open?: () => void }>;
}

/** The values of a module's keys, per platform entry of a flock block. */
export type PasteValues = Partial<Record<PlatformId, Record<string, unknown>>>;

/**
 * More of a flock block (flockpaste.ts) than flock reads: keys an extension reads
 * in a platform's entry. flock does not call them ignored, and hands their
 * values to `apply` right after the block filled the draft — pasted, or a
 * project opened or filled again — or, with `resumed`, after a project's
 * saved draft was put back (it keeps only what flock keeps).
 */
export interface PasteReader {
	/** The keys it reads, per platform entry. */
	keys: Partial<Record<PlatformId, readonly string[]>>;
	/** Fills the draft from the block's values of its keys; notes for the paste notice. */
	apply: (values: PasteValues, how: { resumed: boolean }) => string[] | void;
}

export interface Extension {
	/** Its name in Settings → Extensions' list, and its settings' heading. */
	title: string;
	/** What it does, a sentence for that list. */
	description?: string;
	/**
	 * What its worker half does, a few words ("Changes titles"). With it the
	 * list has a second switch: that work runs once for everyone, whoever
	 * shows the extension. One with a worker half has to name it here, or
	 * nothing can switch that half off.
	 */
	background?: string;
	/**
	 * The tab under Settings → Extensions its settings sit on; its title when left
	 * out. Extensions naming the same tab share it, each under its heading.
	 */
	tab?: string;
	/**
	 * Run when the app starts, and again whenever it is switched on; hands back
	 * what undoes it, run when it is switched off.
	 */
	start?: () => void | (() => void);
	/** Its settings, rendered under its heading. */
	Settings?: Component;
	/** Settings of its dashboard parts, shown under its title on Settings → Dashboard. */
	DashboardSettings?: Component;
	/** What it is changing right now, a short line each; read reactively. */
	active?: () => string[];
	/** Pages of its own, each a sidebar link under the main ones. */
	pages?: ExtensionPage[];
	/** Buttons beside the dashboard's brands (see DashboardScope). */
	dashboardScopes?: DashboardScope[];
	/** Keys of a flock block it reads (see PasteReader). */
	pasteReader?: PasteReader;
	/**
	 * Shown over every page once a profile is picked, like the paste notice:
	 * a popup of its own, which decides itself when it has anything to show.
	 */
	Overlay?: Component;
}

// Whole modules rather than `import: 'default'`, so a helper file with no
// default export is skipped instead of failing the build.
const found = import.meta.glob<{ default?: unknown }>(
	['/src/extensions/*.ts', '!/src/extensions/*.test.ts'],
	{ eager: true }
);

function isExtension(value: unknown): value is Extension {
	return Boolean(value && typeof value === 'object' && typeof (value as Extension).title === 'string');
}

/** An extension as built in: with its id, its file's name. */
export type InstalledExtension = Extension & { id: string };

/** Every extension in this build, on or off, in file-name order. */
export const installedExtensions: InstalledExtension[] = Object.keys(found)
	.sort()
	.flatMap((path) => {
		const mod = found[path].default;
		return isExtension(mod) ? [{ ...mod, id: extensionId(path) }] : [];
	});

/** The ones this profile shows, in the same order; reactive where it is read, like everything below. */
export function activeExtensions(): InstalledExtension[] {
	return installedExtensions.filter((ext) => extensionSwitches.shown.isOn(ext.id));
}

/** The pages there are right now (`shown`), by `order` and then in extension order; a repeated id keeps the first. */
export function shownExtensionPages(): ExtensionPage[] {
	return activeExtensions()
		.flatMap((ext) => ext.pages ?? [])
		.filter((p, i, all) => Boolean(p?.id && p.label && p.Page) && all.findIndex((q) => q.id === p.id) === i)
		.filter((p) => p.shown?.() ?? true)
		.sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
}

/**
 * Whether the Jestr features show: the integration switched on, in a build
 * whose Jestr extension — the one holding that switch — is there and on.
 * Without it (the website's copy, a stranger's install) they stay off whatever
 * the shared setting says: nothing there could turn them off again.
 */
export function jestrOn(integration: boolean): boolean {
	return integration && activeExtensions().some((ext) => ext.pages?.some((p) => p.id === 'jestr'));
}

const running = new Map<string, void | (() => void)>();

/** Starts what is switched on and not running, and stops what no longer is. Run again on every change. */
export function syncExtensions(on: InstalledExtension[]) {
	for (const [id, stop] of running) {
		if (on.some((ext) => ext.id === id)) continue;
		running.delete(id);
		if (typeof stop === 'function') stop();
	}
	for (const ext of on) if (!running.has(ext.id)) running.set(ext.id, ext.start?.());
}

/** What the extensions are changing right now, a short line each. */
export function extensionsActive(): string[] {
	return activeExtensions().flatMap((ext) => ext.active?.() ?? []);
}

/** Settings → Extensions' tabs after the list: each with the extensions whose settings sit on it. */
export function extensionTabs(): { label: string; modules: InstalledExtension[] }[] {
	const tabs: { label: string; modules: InstalledExtension[] }[] = [];
	for (const ext of activeExtensions()) {
		if (!ext.Settings) continue;
		const label = ext.tab || ext.title;
		const known = tabs.find((t) => t.label === label);
		if (known) known.modules.push(ext);
		else tabs.push({ label, modules: [ext] });
	}
	return tabs;
}

/** The extensions with settings on Settings → Dashboard. */
export function extensionDashboardSettings(): InstalledExtension[] {
	return activeExtensions().filter((ext) => ext.DashboardSettings);
}

/** What the extensions show over every page. */
export function extensionOverlays(): { id: string; Overlay: Component }[] {
	return activeExtensions().flatMap((ext) => (ext.Overlay ? [{ id: ext.id, Overlay: ext.Overlay }] : []));
}

/** Every extension's dashboard scopes. */
export function extensionScopes(): DashboardScope[] {
	return activeExtensions().flatMap((ext) => ext.dashboardScopes ?? []);
}

/** The keys extensions read in a flock block's entry for `platform`. */
export function extensionPasteKeys(platform: PlatformId): string[] {
	return activeExtensions().flatMap((ext) => [...(ext.pasteReader?.keys[platform] ?? [])]);
}

/** Hands each extension the block's values of its own keys; their notes. */
export function extensionApplyPaste(values: PasteValues, how: { resumed: boolean }): string[] {
	const notes: string[] = [];
	for (const mod of activeExtensions()) {
		const reader = mod.pasteReader;
		if (!reader) continue;
		const own: PasteValues = {};
		for (const [platform, keys] of Object.entries(reader.keys) as [PlatformId, readonly string[]][]) {
			const entry = values[platform];
			if (!entry) continue;
			const picked = Object.fromEntries(Object.entries(entry).filter(([key]) => keys.includes(key)));
			if (Object.keys(picked).length > 0) own[platform] = picked;
		}
		if (Object.keys(own).length === 0) continue;
		notes.push(...(reader.apply(own, how) ?? []));
	}
	return notes;
}
