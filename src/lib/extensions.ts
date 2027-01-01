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
 * bring settings, sidebar pages (`/extensions?page=<id>`), several brands at once on the dashboard,
 * settings on Settings → Dashboard, keys of a flock block it reads and
 * something shown over every page. An extension's worker half is the file of
 * the same name in `src/extensions/worker/` (worker/extensions.mjs). How to
 * write one: EXTENSIONS.md.
 */

/** A puzzle piece: the Extensions section's mark, and an extension page's icon by default. */
export const EXTENSION_ICON =
	'M4 7h3a1 1 0 0 0 1-1V5a2 2 0 0 1 4 0v1a1 1 0 0 0 1 1h3a1 1 0 0 1 1 1v3a1 1 0 0 0 1 1h1a2 2 0 0 1 0 4h-1a1 1 0 0 0-1 1v3a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1v-1a2 2 0 0 0-4 0v1a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1h1a2 2 0 0 0 0-4H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1';

/** A smaller link under a page's own in the sidebar. */
export interface ExtensionPageLink {
	label: string;
	title?: string;
	/** Another view of the page: added to its address as `&view=<view>`, which the page reads. */
	view?: string;
	/** Or an address outside flock, opened in a new tab. */
	href?: string;
}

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
	/** The mark of what the page is about, filled, for where flock itself shows it (`jestrMark`). */
	mark?: { viewBox: string; path: string };
	/** Its place among the extension pages, lowest first; 100 when left out, and equal ones in extension order. */
	order?: number;
	/** It has a layout for a phone (stores/phone.svelte.ts), so it is in the phone's bar too; up to its edges there, 8px at the sides. */
	phone?: boolean;
	/** Its name in that bar, about nine letters; `label` when left out. */
	phoneLabel?: string;
	/** Smaller links under it, in this order. */
	links?: ExtensionPageLink[];
	/** The page itself, rendered in the content area. */
	Page: Component;
	/** Whether its link and page are there now, read reactively; always when left out. */
	shown?: () => boolean;
}

/** One set of accounts the dashboard shows: a brand's, while several are ticked. */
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
 * Several brands on the dashboard at once. By itself the tracked dashboard
 * shows one brand at a time; with an extension bringing this, its brand
 * selector gets tick boxes, and while several are ticked it shows these
 * groups instead of the one brand — each group's videos and reels paired
 * only among themselves.
 */
export interface SeveralBrands {
	/** Names what the brands together keep, their row of stat boxes. */
	label: string;
	/** The ticked brands, by id, as groups. */
	groups: (brandIds: string[]) => DashboardGroup[];
	/** On each brand's row in the selector, a colour to pick say. A popup it opens carries `data-brand-popup`. */
	Tool?: Component<{ brand: string }>;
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

/** A product name about to be changed on the Dashboard: a video's uploads as they are, and the name they all get. */
export interface ProductChange {
	brand: string;
	/** `titles` are the upload's own and its posts'. */
	uploads: { job: string; product: string; titles: string[] }[];
	/** '' takes the name off. */
	name: string;
}

/** A video on the Dashboard, or a whole project, handed to a VideoAction, a `videoNote` or a `projectNote`. */
export interface ActedVideo {
	/** The brand it belongs to. */
	brand: string;
	title: string;
	/** Its uploads (several for a submission); for one not made through flock, its title alone with no `job`. */
	uploads: { job: string; product: string; titles: string[] }[];
	/** Whether it is marked as a Jestr campaign. */
	campaign: boolean;
	/** Where it is, with each platform's own id of it. */
	posts: { platform: PlatformId; id: string }[];
}

/**
 * A box of its own in the side column of Upload → Details, there while its
 * platform is composed. What it collects it keeps in `draft.extras` under a
 * key of its own, which goes with the draft, and stores in `uploaded`. Not
 * shown while a queued upload is edited.
 */
export interface DetailsBox {
	platform: PlatformId;
	label: string;
	Box: Component;
	/** With something in it: folds the box to one line, `summary` on it. */
	done?: () => boolean;
	summary?: () => string;
}

/** An upload just written, one per video file. */
export interface SentUpload {
	/** Its `upload_jobs` id. */
	job: string;
	brand: string;
	platforms: PlatformId[];
	/** `draft.extras`, every extension's. */
	extras: Record<string, unknown>;
}

/** A line of an extension's own in the menu of a Dashboard row, usable without Edit mode. */
export interface VideoAction {
	/** The header it stands under in the menu; the extension's title without one. */
	group?: string;
	label: string;
	/** Its tooltip. */
	title?: string;
	/** Does it, and says what came of it in a sentence ('' for nothing to say); `open` is a page in flock to look at it. A refusal is `ok: false`. */
	act: (video: ActedVideo) => Promise<{ ok: boolean; message: string; open?: { label: string; href: string } }>;
}

/** A picture an extension keeps to be a video's cover, offered in the Dashboard's *Replace Cover*. */
export interface WaitingCover {
	id: string;
	/** Its address, small. */
	url: string;
	/** It was the video's cover once. */
	used: boolean;
	/** When it went on, in ms, as far as the extension knows. */
	usedAt?: number[];
	file: () => Promise<File | null>;
	/** Told once it was asked for (true), and again if YouTube refused it (false). */
	use: (used: boolean) => Promise<void>;
}

/** What an extension says on a Dashboard row (`videoNote`). */
export interface VideoNote {
	/** A small filled mark in front: its path and the viewBox that is drawn in. */
	icon?: { viewBox: string; path: string };
	/** '' for the marks alone. */
	text: string;
	/** The words fainter, when the sign after them is what matters. */
	faint?: boolean;
	/** After the words: a green check, a red cross or a question mark. */
	sign?: 'ok' | 'bad' | 'unknown';
	title: string;
}

/** A figure an extension puts on a project's line on the Dashboard, its words small under it. */
export interface ProjectFact {
	value: string;
	words: string;
	/** `soon`: it wants a look today. `faint`: nothing to act on. */
	tone?: 'soon' | 'faint';
	/** How much of it is left, 0 to 1, drawn as a thin bar. */
	share?: number;
	/** Something to know about the figure itself, that it is old say. */
	doubt?: string;
	title: string;
}

/** What an extension says of a project on the Dashboard (`projectNote`). */
export interface ProjectNote {
	/** Always as many as its other projects' have, in the same order: each is a column. */
	facts: ProjectFact[];
	/**
	 * The heading to list the project under although nothing of it went out
	 * lately, because something about it still runs; an upload scheduled further
	 * ahead than two days is listed for it too. Those with the nearest
	 * `until` (ms) first. Without it an older project is not listed.
	 */
	keep?: string;
	until?: number;
	/**
	 * Projects of a brand with the same one here are one on the Dashboard: what
	 * the extension knows to be one game, though uploads from before projects
	 * had names stand apart.
	 */
	same?: string;
	/** How many more submissions the project can have, a few words on the line of one kept listed or scheduled; `none` once it is full. */
	room?: { text: string; title: string; none?: boolean };
}

/** A box of its own on the Dashboard, beside the projects. */
export interface DashboardBox {
	label: string;
	/** Handed the brands in view, by id, and the time, which moves on every half minute. */
	Box: Component<{ brands: string[]; now: number }>;
	/** A page in flock with more of it, linked from the box's head. */
	link?: { label: string; href: string };
}

export interface Extension {
	/** Its name in Settings → Extensions' list, and its settings' heading. */
	title: string;
	/** Its own version, MAJOR.FEATURE.ITERATION, behind its name in that list; it does not follow flock's. */
	version?: string;
	/** What it does, a sentence for that list. */
	description?: string;
	/**
	 * What its worker half does, a few words ("Changes titles"). With it the
	 * settings tab ends in a second switch: that work runs once for everyone, whoever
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
	/** Whether the confirm on Upload → Review goes ahead for a platform without its video having loaded on the stage. Read reactively. */
	skipsPreview?: (platform: PlatformId) => boolean;
	/** A box of its own on the Dashboard (see DashboardBox). */
	dashboardBox?: DashboardBox;
	/** Its settings, rendered under its heading. */
	Settings?: Component;
	/**
	 * What of its settings a phone's Settings page shows, under its title and its
	 * background switch; what is worth reaching from anywhere, above all what
	 * turns it off. Without it the phone shows nothing of the extension.
	 */
	PhoneSettings?: Component;
	/** Settings of its dashboard parts, shown under its title on Settings → Dashboard. */
	DashboardSettings?: Component;
	/** What it is changing right now, a short line each; read reactively. */
	active?: () => string[];
	/** Pages of its own, each a sidebar link under the main ones. */
	pages?: ExtensionPage[];
	/** Lets the dashboard show several brands together (see SeveralBrands). */
	severalBrands?: SeveralBrands;
	/** Keys of a flock block it reads (see PasteReader). */
	pasteReader?: PasteReader;
	/** What a new product name would change for this extension, a sentence each: the Dashboard warns with them before it is saved. */
	productWarnings?: (change: ProductChange) => Promise<string[]>;
	/** Lines of its own in the right-click menu of the Dashboard's videos (see VideoAction). */
	videoActions?: VideoAction[];
	/** Pictures it keeps for a video on YouTube, to choose from when its cover is replaced on the Dashboard. Read reactively. */
	covers?: (video: ActedVideo) => WaitingCover[];
	/** Boxes of its own on Upload → Details (see DetailsBox). */
	detailsBoxes?: DetailsBox[];
	/** Run for each upload right after it was written; the upload stands whatever comes of this. Hands back a sentence for the page, if any. */
	uploaded?: (upload: SentUpload) => Promise<string | void>;
	/** A few words of its own on a video's line on the Dashboard, with their tooltip; null for none. Read reactively, and often. */
	videoNote?: (video: ActedVideo, now: number) => VideoNote | null;
	/** Figures of its own on a project's line on the Dashboard, handed the project as one video with all its uploads; null for none. Read reactively, and often. */
	projectNote?: (project: ActedVideo, now: number) => ProjectNote | null;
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
	return installedExtensions.filter((ext) => extensionSwitches.shown.isOn(ext.id) && !extensionSwitches.aside.includes(ext.id));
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
 * Whether flock's Jestr parts show (To finish's column, the campaign tick on
 * Details, the Dashboard's column and marks): while this profile shows the
 * extension bringing the Jestr page. Without it (the website's copy, a
 * stranger's install) they are not there at all.
 */
export function jestrOn(): boolean {
	return activeExtensions().some((ext) => ext.pages?.some((p) => p.id === 'jestr'));
}

/** Jestr's mark, brought by the same page; null without one. */
export function jestrMark(): { viewBox: string; path: string } | null {
	return activeExtensions().flatMap((ext) => ext.pages ?? []).find((p) => p.id === 'jestr')?.mark ?? null;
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

/** Whether an extension takes the wait for a platform's preview off the confirm. */
export function extensionSkipsPreview(platform: PlatformId): boolean {
	return activeExtensions().some((ext) => ext.skipsPreview?.(platform) ?? false);
}

/** Settings → Extensions' tabs after the list: each with the extensions whose settings — or background switch — sit on it. */
export function extensionTabs(): { label: string; modules: InstalledExtension[] }[] {
	const tabs: { label: string; modules: InstalledExtension[] }[] = [];
	for (const ext of activeExtensions()) {
		if (!ext.Settings && !ext.background) continue;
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

/** The extensions with something on a phone's Settings page. */
export function extensionPhoneSettings(): InstalledExtension[] {
	return activeExtensions().filter((ext) => ext.PhoneSettings);
}

/** The extensions' boxes on the Dashboard. */
export function extensionDashboardBoxes(): (DashboardBox & { id: string })[] {
	return activeExtensions().flatMap((ext) => (ext.dashboardBox ? [{ ...ext.dashboardBox, id: ext.id }] : []));
}

/** What the extensions show over every page. */
export function extensionOverlays(): { id: string; Overlay: Component }[] {
	return activeExtensions().flatMap((ext) => (ext.Overlay ? [{ id: ext.id, Overlay: ext.Overlay }] : []));
}

/** The extensions' lines for a Dashboard row's menu. */
export function extensionVideoActions(): VideoAction[] {
	return activeExtensions().flatMap((ext) => (ext.videoActions ?? []).map((action) => ({ ...action, group: action.group ?? ext.title })));
}

/** The pictures the extensions keep for a video's cover. */
export function extensionCovers(video: ActedVideo): WaitingCover[] {
	return activeExtensions().flatMap((ext) => ext.covers?.(video) ?? []);
}

/** The extensions' boxes on Upload → Details for the platform composed. */
export function extensionDetailsBoxes(platform: PlatformId | null): DetailsBox[] {
	return activeExtensions().flatMap((ext) => (ext.detailsBoxes ?? []).filter((box) => box.platform === platform));
}

/** Tells every extension of an upload just written; what they have to say, and which failed. */
export async function extensionsUploaded(upload: SentUpload): Promise<string[]> {
	const said = await Promise.all(
		activeExtensions().map(async (ext) => {
			try {
				return (await ext.uploaded?.(upload)) || '';
			} catch (err) {
				return `${ext.title}: ${err instanceof Error ? err.message : String(err)}`;
			}
		})
	);
	return said.filter(Boolean);
}

/** The extensions' words for a video's line on the Dashboard. */
export function extensionVideoNotes(video: ActedVideo, now: number): VideoNote[] {
	return activeExtensions().flatMap((ext) => ext.videoNote?.(video, now) ?? []);
}

/** The extensions' figures for a project's line on the Dashboard, as one. */
export function extensionProjectNote(project: ActedVideo, now: number): ProjectNote | null {
	const notes = activeExtensions().flatMap((ext) => ext.projectNote?.(project, now) ?? []);
	if (notes.length === 0) return null;
	const kept = notes.filter((note) => note.keep);
	const until = kept.flatMap((note) => note.until ?? []);
	return {
		facts: notes.flatMap((note) => note.facts),
		...(kept.length ? { keep: kept[0].keep } : {}),
		...(until.length ? { until: Math.min(...until) } : {}),
		...(notes.find((note) => note.room) ? { room: notes.find((note) => note.room)!.room } : {}),
		...(notes.find((note) => note.same) ? { same: notes.find((note) => note.same)!.same } : {})
	};
}

/** What lets the dashboard show several brands together: the first extension that does. */
export function extensionSeveralBrands(): SeveralBrands | undefined {
	return activeExtensions().find((ext) => ext.severalBrands)?.severalBrands;
}

/** What the extensions warn of before a product name is changed; one that fails says so. */
export async function extensionProductWarnings(change: ProductChange): Promise<string[]> {
	const asked = activeExtensions().flatMap((ext) =>
		ext.productWarnings
			? [ext.productWarnings(change).catch(() => [`${ext.title} could not check what this name would change.`])]
			: []
	);
	return (await Promise.all(asked)).flat();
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
