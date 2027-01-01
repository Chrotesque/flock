import { PLACES_KEY, handKey, readPlaces, targetKey, type Places, type ProjectTarget } from './projectrows';
import { conclusionProblem, readFormatTest, type FormatTest } from './formattest';
import { pb, PB_URL } from './pb';
import { PLATFORMS, PLATFORM_IDS, isPlatformId } from './platforms';
import { MoveRefused, landReason, lockReason } from './reschedule';
import { actionPlan, groupRefusal, type PostAction } from './postactions';
import { DEFAULT_SCHEDULING } from './types';
import { logAction, assertDeviceNamed, deviceName } from './log';
import { together } from './together';
import {
	PERSONAL_WORDS,
	USER_AREAS,
	copyRefusal,
	personalPart,
	userSettingKey,
	withPersonal,
	type User,
	type UserArea
} from './users';
import { readOff } from './extensionswitch';
import { readHidden } from './hiddenvideos';
import { MOVING, canMove, planMove, readMove, type MoveRequest, type MoveStep } from './brandmove';
import { newId } from './id';
import { SIGNIN_KEY, type SigninRow } from './tiktoksignin';
import { firstLine, formatSchedule } from './format';
import { REEL_FIELDS, STATS_FIELDS, UPLOAD_FIELDS, type StatsRow, type TodoReelRow, type UploadRow } from './videotodo';
import { canRetry, retryWhen } from './attention';
import { REPLACED_KEY, readReplaced, replaceAction, replaceDetail, withReplaced } from './replacepost';
import {
	FIRST_BRAND_NAME,
	brandKey,
	brandSettingKey,
	orderBrands,
	rowsToAdopt,
	type SettingsRowRef
} from './brands';
import type { WorkerBeat, WorkerBeats, WorkerRole } from './workerstatus';
import type { UploadRecord } from './uploadrecord';
import type { DashTarget, StatsVideo } from './dashboard';
import type { ReelPlatform, ReelRow, Sample, YouTubeRow } from './releases';
import { readSkipRate } from './releases';
import { withoutOwn } from './owncomments';
import { FOLLOWER_PREFIX, facebookFollows, readFollowerState, type FollowerState } from './followers';
import { cleanName, readTitleRequest, type TitleRequest } from './retitle';
import { timeWords, readVideoChange, type Privacy, type VideoChange } from './videochanges';
import type { PlayerJob } from './storedcopy';
import type { SlotPost } from './takenhours';
import { needsAsking, type TikTokHandle } from './tiktokmentions';
import type { EditStep } from './uploadedit';
import type {
	Account,
	Brand,
	OptionValues,
	PlatformId,
	WatchIndex,
	LocalIndex,
	ProjectRow,
	PreviewServer,
	UsedSource,
	PlaylistIndex,
	PlatformScheduling,
	PlatformSettings,
	UploadJob,
	UploadTarget,
	VideoStats,
	StatsStatus
} from './types';

/* ------------------------------------------------------------------ */
/* brands                                                               */
/* ------------------------------------------------------------------ */

/** The per-brand `app_settings` areas, by their key before brands existed. */
const BRAND_SETTINGS = ['templates', 'recent_tags'] as const;

/** A brand's account choices, keeping only platforms the registry knows. */
function brandAccounts(stored: unknown): Brand['accounts'] {
	const out: Brand['accounts'] = {};
	if (!stored || typeof stored !== 'object') return out;
	for (const [platform, id] of Object.entries(stored as Record<string, unknown>)) {
		if (isPlatformId(platform) && typeof id === 'string' && id) out[platform] = id;
	}
	return out;
}

function toBrand(row: Record<string, unknown>): Brand {
	return {
		id: String(row.id),
		name: String(row.name ?? ''),
		sort_order: Number(row.sort_order ?? 0),
		accounts: brandAccounts(row.accounts)
	};
}

/** The accounts the worker posts as, as it last read them — every platform. */
export async function loadAccounts(): Promise<Account[]> {
	const rows = await pb.collection('accounts').getFullList({ sort: 'platform,handle' });
	return rows
		.filter((row) => isPlatformId(row.platform))
		.map((row) => ({
			id: row.id,
			platform: row.platform as PlatformId,
			account_id: String(row.account_id ?? ''),
			handle: String(row.handle ?? ''),
			name: String(row.name ?? ''),
			details: row.details && typeof row.details === 'object' ? (row.details as Record<string, unknown>) : null,
			error: String(row.error ?? ''),
			fetched_at: String(row.fetched_at ?? '')
		}));
}

/**
 * Sets which account a brand posts as on each platform. `label` names the
 * change for the log, since an account id means nothing to a reader.
 */
export async function setBrandAccounts(
	brand: Brand,
	accounts: Brand['accounts'],
	label: string
): Promise<void> {
	assertDeviceNamed();
	await pb.collection('brands').update(brand.id, { accounts });
	logAction('settings', `${brand.name}: ${label}`);
}

export async function listBrands(): Promise<Brand[]> {
	const rows = await pb.collection('brands').getFullList({ sort: 'sort_order,name' });
	return orderBrands(rows.map(toBrand));
}

/**
 * The brands, made sure of. With none yet — the first load after brands
 * arrived — the settings that already existed become the first brand.
 * Initialisation, like seeding platform rows, so not device-guarded; and
 * idempotent, so every load runs it and also takes in anything an older
 * build of the app wrote without a brand.
 */
export async function ensureBrands(): Promise<Brand[]> {
	let brands = await listBrands();
	if (brands.length === 0) {
		try {
			await pb
				.collection('brands')
				.create({ name: FIRST_BRAND_NAME, key: brandKey(FIRST_BRAND_NAME), sort_order: 0 });
		} catch {
			// Another browser created it first; the unique key refused this one.
		}
		brands = await listBrands();
		if (brands.length === 0) throw new Error('Could not create the first brand.');
	}
	await adoptBrandless(brands[0]);
	return brands;
}

/**
 * Hands the first brand everything that has no brand: settings rows and the
 * per-brand `app_settings` areas from before brands existed, and jobs that
 * never had one. A job whose brand was deleted keeps its name snapshot, which
 * is what tells it apart from one that never had a brand.
 */
async function adoptBrandless(first: Brand) {
	// Side by side: every page's first numbers wait for it, and there is hardly ever anything to adopt.
	const [rows, jobs] = await Promise.all([
		pb.collection('platform_settings').getFullList({ fields: 'id,brand,platform' }),
		pb.collection('upload_jobs').getFullList({ filter: 'brand = "" && brand_name = ""', fields: 'id' }),
		...BRAND_SETTINGS.map(async (base) => {
			const old = await findSetting(base);
			// Renamed rather than copied: one write, and nothing left behind to be
			// adopted a second time by some later first brand.
			if (old && !(await findSetting(brandSettingKey(base, first.id)))) {
				await pb.collection('app_settings').update(old.id, { key: brandSettingKey(base, first.id) });
			}
		})
	]);
	for (const row of rowsToAdopt(rows as unknown as SettingsRowRef[], first.id, PLATFORM_IDS)) {
		await pb.collection('platform_settings').update(row.id, { brand: first.id });
	}
	for (const job of jobs) {
		await pb.collection('upload_jobs').update(job.id, { brand: first.id, brand_name: first.name });
	}
}

/**
 * A new brand, optionally starting as a copy of another: its platform
 * settings row for row and its templates. Recent tags are not copied — they
 * are a memory of what this brand used, and it has used nothing yet — and
 * neither are its accounts: a new brand is usually a new set of accounts, and
 * starting from another brand's would post to them until somebody noticed.
 */
export async function createBrand(name: string, sortOrder: number, copyFrom: Brand | null): Promise<Brand> {
	assertDeviceNamed();
	const created = toBrand(
		await pb
			.collection('brands')
			.create({ name: name.trim(), key: brandKey(name), sort_order: sortOrder, accounts: {} })
	);

	if (copyFrom) {
		const rows = await pb
			.collection('platform_settings')
			.getFullList({ filter: `brand="${copyFrom.id}"` });
		for (const row of rows) {
			await pb.collection('platform_settings').create({
				brand: created.id,
				platform: row.platform,
				enabled: row.enabled,
				sort_order: row.sort_order,
				// Trial reels belong to an account, and a new brand has none yet.
				defaults: row.platform === 'instagram' ? { ...row.defaults, trialReels: false } : row.defaults,
				filters: row.filters,
				scheduling: row.scheduling
			});
		}
		const templates = await findSetting(brandSettingKey('templates', copyFrom.id));
		if (templates) {
			await pb
				.collection('app_settings')
				.create({ key: brandSettingKey('templates', created.id), value: templates.value });
		}
	}

	logAction('settings', `Added brand ${created.name}`, copyFrom ? `copied from ${copyFrom.name}` : '');
	return created;
}

export async function renameBrand(brand: Brand, name: string): Promise<void> {
	assertDeviceNamed();
	await pb.collection('brands').update(brand.id, { name: name.trim(), key: brandKey(name) });
	logAction('settings', `Renamed brand ${brand.name} to ${name.trim()}`);
}

/** Writes the order given, renumbered from 0; only rows that moved are sent. */
export async function reorderBrands(ordered: Brand[]): Promise<void> {
	assertDeviceNamed();
	for (const [index, brand] of ordered.entries()) {
		if (brand.sort_order !== index) {
			await pb.collection('brands').update(brand.id, { sort_order: index });
		}
	}
	logAction('settings', 'Reordered brands', ordered.map((b) => b.name).join(', '));
}

/**
 * Deletes a brand with its settings (the relation cascades) and its
 * per-brand `app_settings` areas. Its uploads stay: the relation on each job
 * empties and the name snapshot remains, and anything still queued goes out
 * as composed — the targets carry everything they need.
 */
export async function deleteBrand(brand: Brand): Promise<void> {
	assertDeviceNamed();
	for (const base of BRAND_SETTINGS) {
		const row = await findSetting(brandSettingKey(base, brand.id));
		if (row) await pb.collection('app_settings').delete(row.id);
	}
	await pb.collection('brands').delete(brand.id);
	logAction('settings', `Deleted brand ${brand.name}`);
}

/* ------------------------------------------------------------------ */
/* platform settings                                                    */
/* ------------------------------------------------------------------ */

/**
 * Scheduling config is merged over the defaults rather than replaced, so a row
 * written before this feature existed comes back with a usable mode and time
 * instead of undefined.
 */
function mergeScheduling(stored: unknown): PlatformScheduling {
	const value = (stored ?? {}) as Partial<PlatformScheduling>;
	return {
		mode: value.mode === 'profiles' ? 'profiles' : 'time',
		defaultTime: value.defaultTime || DEFAULT_SCHEDULING.defaultTime,
		profiles: Array.isArray(value.profiles) ? value.profiles : []
	};
}

/**
 * Stored defaults over the registry's, field by field: a default added to the
 * registry after the row was written would otherwise be missing entirely, and
 * one removed from it (the per-upload playlist, once a saved default) would
 * otherwise ride along in every plan with no control left to see it by.
 */
function mergeDefaults(id: PlatformId, stored: unknown): OptionValues {
	const known = PLATFORMS[id].defaults;
	const value = (stored && typeof stored === 'object' ? stored : {}) as OptionValues;
	const merged: OptionValues = { ...known };
	for (const key of Object.keys(known)) {
		if (key in value) merged[key] = value[key];
	}
	return merged;
}

/**
 * Loads every brand's platform settings, creating any row that does not exist
 * yet from the registry defaults. Seeding lives here rather than in
 * setup-pb.mjs so the shipped defaults have exactly one source of truth
 * (platforms.ts). Rows with no brand are left alone: `ensureBrands`, which
 * runs first, has already given the first brand the ones it can take.
 */
export async function loadPlatformSettings(brands: Brand[]): Promise<PlatformSettings[]> {
	const rows = await pb.collection('platform_settings').getFullList({ sort: 'sort_order' });

	const byKey = new Map<string, (typeof rows)[number]>();
	for (const row of rows) {
		// Defensive: a unique index protects this, but a stray row for an
		// unknown platform must not crash the whole app.
		if (row.brand && isPlatformId(row.platform)) byKey.set(`${row.brand}:${row.platform}`, row);
	}

	const result: PlatformSettings[] = [];

	const seed = async (brand: Brand, id: PlatformId, index: number) => {
		try {
			return await pb.collection('platform_settings').create({
				brand: brand.id,
				platform: id,
				enabled: true,
				sort_order: index,
				defaults: PLATFORMS[id].defaults,
				filters: [],
				scheduling: DEFAULT_SCHEDULING
			});
		} catch {
			// Another browser seeded it a moment ago; the index refused this one.
			return await pb
				.collection('platform_settings')
				.getFirstListItem(`brand="${brand.id}" && platform="${id}"`);
		}
	};

	for (const brand of brands) {
		for (const [index, id] of PLATFORM_IDS.entries()) {
			const existing = byKey.get(`${brand.id}:${id}`) ?? (await seed(brand, id, index));
			result.push({
				id: existing.id,
				brand: brand.id,
				platform: id,
				enabled: existing.enabled ?? true,
				sort_order: existing.sort_order ?? index,
				defaults: mergeDefaults(id, existing.defaults),
				filters: Array.isArray(existing.filters) ? existing.filters : [],
				scheduling: mergeScheduling(existing.scheduling)
			});
		}
	}

	return result.sort((a, b) => a.sort_order - b.sort_order);
}

export async function savePlatformSettings(settings: PlatformSettings): Promise<void> {
	assertDeviceNamed();
	if (!settings.id) throw new Error(`platform_settings row for ${settings.platform} has no id`);
	await pb.collection('platform_settings').update(settings.id, {
		enabled: settings.enabled,
		sort_order: settings.sort_order,
		defaults: settings.defaults,
		filters: settings.filters,
		scheduling: settings.scheduling
	});
}

/* ------------------------------------------------------------------ */
/* app settings (key/value)                                             */
/* ------------------------------------------------------------------ */

const settingValue = together<unknown>(async (keys) => {
	const filter = keys.map((key) => pb.filter('key = {:key}', { key })).join(' || ');
	const rows = await pb.collection('app_settings').getFullList<{ key: string; value: unknown }>({ filter, fields: 'key,value' });
	return new Map(rows.map((row) => [row.key, row.value]));
});

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
	try {
		return ((await settingValue(key)) ?? fallback) as T;
	} catch {
		return fallback;
	}
}

/**
 * A setting's value, null when there is none — and thrown when it could not
 * be read, which `getSetting` answers with its fallback. For whatever is kept
 * for the next visit (pagecache.ts) or written back whole: a page closed
 * while it loads has its reads cut off, and that is not an empty setting.
 */
export async function readSetting(key: string): Promise<unknown> {
	return (await settingValue(key)) ?? null;
}

export async function setSetting(key: string, value: unknown): Promise<void> {
	assertDeviceNamed();
	try {
		const row = await pb.collection('app_settings').getFirstListItem(`key="${key}"`);
		await pb.collection('app_settings').update(row.id, { value });
	} catch {
		await pb.collection('app_settings').create({ key, value });
	}
}

/** The row under a key, or null — where `getSetting` only has the value. */
export async function findSetting(key: string): Promise<{ id: string; value: unknown } | null> {
	try {
		const row = await pb.collection('app_settings').getFirstListItem(`key="${key}"`);
		return { id: row.id, value: row.value };
	} catch {
		return null;
	}
}

/* ------------------------------------------------------------------ */
/* profiles                                                             */
/* ------------------------------------------------------------------ */

export async function listUsers(): Promise<User[]> {
	return (await pb.collection('profiles').getFullList({ sort: 'name' })) as unknown as User[];
}

/** The profiles as they change, for the Profiles tab and the gate. Returns the unsubscribe. */
export function subscribeUsers(onChange: () => void): () => void {
	const sub = pb.collection('profiles').subscribe('*', onChange);
	sub.catch(() => {});
	return () => void sub.then((unsubscribe) => unsubscribe()).catch(() => {});
}

/**
 * What a profile's area holds as it reads it: its own row, else what a
 * profile without one reads — the settings everyone shared before profiles.
 */
async function userArea(area: UserArea, userId: string): Promise<unknown> {
	const own = (await findSetting(userSettingKey(area, userId)))?.value;
	// Every personal key, the shared row's where theirs holds none.
	if (area === 'user_prefs') return personalPart(withPersonal(await getSetting<unknown>('general', {}), own));
	// `extensions` on its own is the background switches, no profile's.
	if (area === 'extensions') return { off: readOff(own) };
	return readHidden(own ?? (await getSetting<unknown>(area, null)));
}

/** Gives this browser's profile another profile's own settings, every area, in place of its own. */
export async function copyUserSettings(from: User, to: string): Promise<void> {
	assertDeviceNamed();
	const refused = copyRefusal(from.id, to);
	if (refused) throw new Error(refused);
	for (const area of USER_AREAS) await setSetting(userSettingKey(area, to), await userArea(area, from.id));
	logAction('settings', `Copied the settings of ${from.name}`, PERSONAL_WORDS.join('; '));
}

/**
 * Deletes a profile and its own settings. Browsers on it are asked for a
 * profile again on their next load — this one at once. The Log keeps its
 * name, since rows are signed with text.
 */
export async function deleteUser(user: User): Promise<void> {
	assertDeviceNamed();
	for (const area of USER_AREAS) {
		const row = await findSetting(userSettingKey(area, user.id));
		if (row) await pb.collection('app_settings').delete(row.id);
	}
	await pb.collection('profiles').delete(user.id);
	logAction('settings', `Deleted profile ${user.name}`);
}

/**
 * Every brand's value of a per-brand area (`templates`, `recent_tags`), by
 * brand id. One request for all of them, so switching brand needs no load.
 */
export async function getBrandSettings<T>(base: string): Promise<Record<string, T>> {
	const prefix = `${base}:`;
	const rows = await pb.collection('app_settings').getFullList({ filter: `key ~ "${prefix}%"` });
	const out: Record<string, T> = {};
	for (const row of rows) {
		// LIKE treats `_` as a wildcard, so the prefix is checked again here.
		const key = String(row.key);
		if (key.startsWith(prefix)) out[key.slice(prefix.length)] = row.value as T;
	}
	return out;
}

/* ------------------------------------------------------------------ */
/* upload jobs                                                          */
/* ------------------------------------------------------------------ */

export interface TargetPlan {
	platform: PlatformId;
	/** The `accounts` id it goes out as; '' for the platform's only one. */
	account: string;
	title: string;
	description: string;
	options: OptionValues;
	/** Local wall-clock date + time, converted to a real instant on write. */
	date: string;
	time: string;
}

/**
 * Pushes the video to the NAS.
 *
 * Deliberately raw XHR rather than the PocketBase SDK: the SDK gives no upload
 * progress, and on a slow uplink a multi-GB transfer with no progress bar is
 * indistinguishable from a hang.
 */
function uploadWithProgress(
	form: FormData,
	onProgress: (fraction: number) => void
): Promise<UploadJob> {
	return new Promise((resolve, reject) => {
		const xhr = new XMLHttpRequest();
		xhr.open('POST', `${PB_URL}/api/collections/upload_jobs/records`);

		xhr.upload.addEventListener('progress', (event) => {
			if (event.lengthComputable) onProgress(event.loaded / event.total);
		});

		xhr.addEventListener('load', () => {
			if (xhr.status >= 200 && xhr.status < 300) {
				onProgress(1);
				resolve(JSON.parse(xhr.responseText) as UploadJob);
			} else {
				reject(new Error(`Upload failed (${xhr.status}): ${xhr.responseText}`));
			}
		});
		xhr.addEventListener('error', () => reject(new Error('Upload failed: network error')));
		xhr.addEventListener('abort', () => reject(new Error('Upload cancelled')));

		xhr.send(form);
	});
}

/** Combines a local date + time into an instant PocketBase can compare on. */
export function toInstant(date: string, time: string): string {
	return new Date(`${date}T${time || '00:00'}`).toISOString();
}

export interface CreateJobInput {
	title: string;
	description: string;
	/**
	 * Exactly one of these. `file` uploads the bytes through the browser;
	 * `source` references a video already sitting in the watch folder, which is
	 * how a video larger than the file field's 5 GiB cap gets published.
	 */
	file: File | null;
	source: { path: string; name: string; size: number; local?: boolean } | null;
	/** Optional custom cover for YouTube: a Short's 9:16 cover, a longer video's thumbnail. */
	thumbnail: File | null;
	/** Optional custom cover for Instagram's reel. */
	cover: File | null;
	/** Optional custom cover for Facebook's reel; the same picture as `cover` while linked. */
	facebookCover?: File | null;
	/** Optional cover image for TikTok, put into the video by the worker. */
	tiktokCover?: File | null;
	duration: number;
	/** Where on the NAS this video should end up, snapshotted at confirm time. */
	destination: { label: string; path: string } | null;
	/** The brand the upload is made for; its name is snapshotted with it. */
	brand: Brand | null;
	/** The project's name: what the video is about; '' for none. */
	product: string;
	/** The submission it belongs to; '' for one of its own. */
	submission?: string;
	/** The format test it is part of (formattest.ts); '' or absent for none. */
	formatTest?: string;
	targets: TargetPlan[];
	/** What was confirmed, kept on the Log row (uploadrecord.ts). */
	record?: UploadRecord;
}

/**
 * Stores the video plus one row per platform. The per-platform rows are
 * written with the *adapted* title/description already resolved, so the
 * publishing worker never re-runs the filter rules — what was confirmed on
 * screen is exactly what gets published.
 */
export async function createJob(
	input: CreateJobInput,
	onProgress: (fraction: number) => void
): Promise<UploadJob> {
	assertDeviceNamed();
	if (!input.file && !input.source) throw new Error('No video chosen.');
	if (input.submission) await openSubmission(input.submission);

	const form = new FormData();
	form.set('title', input.title);
	form.set('description', input.description);
	form.set('video_duration', String(Math.round(input.duration)));
	form.set('destination_label', input.destination?.label ?? '');
	form.set('destination_path', input.destination?.path ?? '');
	form.set('status', 'stored');
	if (input.brand) {
		form.set('brand', input.brand.id);
		form.set('brand_name', input.brand.name);
	}
	if (input.product) form.set('product', input.product);
	if (input.submission) form.set('submission', input.submission);
	if (input.formatTest) form.set('format_test', input.formatTest);
	if (input.thumbnail) form.set('thumbnail', input.thumbnail);
	if (input.cover) form.set('cover', input.cover);
	if (input.facebookCover) form.set('facebook_cover', input.facebookCover);
	if (input.tiktokCover) form.set('tiktok_cover', input.tiktokCover);

	if (input.file) {
		form.set('video', input.file);
		form.set('video_name', input.file.name);
		form.set('video_size', String(input.file.size));
		form.set('source_path', '');
	} else if (input.source) {
		// Nothing to transfer — the video is already on the NAS. The progress
		// callback still has to reach 1, or the confirm screen sits at 0%.
		form.set('source_path', input.source.path);
		// A local-folder pick is not on the NAS yet: the worker copies it into
		// the watch folder and repoints source_path before anything uses it.
		form.set('source_local', input.source.local ? 'true' : 'false');
		form.set('video_name', input.source.name);
		form.set('video_size', String(input.source.size));
	}

	const job = await uploadWithProgress(form, onProgress);

	for (const target of input.targets) {
		await pb.collection('upload_targets').create({
			job: job.id,
			platform: target.platform,
			account: target.account,
			title: target.title,
			description: target.description,
			options: target.options,
			scheduled_at: toInstant(target.date, target.time),
			status: 'pending'
		});
	}

	const sourceName = input.file ? input.file.name : (input.source?.name ?? 'unknown');
	// Each post with how it was sent — immediately, or for which slot — so the
	// Log line answers that on its own, and a search for "immediately" works.
	const immediate = new Set(input.record?.timing.filter((t) => t.immediate).map((t) => t.platform));
	logAction(
		'upload',
		`Uploaded "${input.title || 'untitled'}"`,
		`${sourceName}${input.source ? (input.source.local ? ' (from a local folder)' : ' (from the watch folder)') : ''} → ${input.targets.length} ` +
			`platform(s): ${input.targets
				.map((t) => `${t.platform} ${immediate.has(t.platform) ? 'immediately' : `scheduled for ${formatSchedule(t.date, t.time)}`}`)
				.join('; ')}` +
			(input.brand ? ` · ${input.brand.name}` : ''),
		{ job: job.id, data: input.record }
	);

	return job;
}

/**
 * An upload as it stands now, for its page in the Log: the job (null once
 * deleted) and its targets.
 */
export async function loadUploadState(jobId: string): Promise<{ job: UploadJob | null; targets: UploadTarget[] }> {
	const [job, targets] = await Promise.all([
		pb
			.collection('upload_jobs')
			.getOne<UploadJob>(jobId)
			.catch(() => null),
		pb
			.collection('upload_targets')
			.getFullList<UploadTarget>({ filter: pb.filter('job = {:job}', { job: jobId }) })
			.catch(() => [] as UploadTarget[])
	]);
	return { job, targets };
}

/**
 * The job an "Uploaded" row from before 0.12.0 was written for, which names
 * no job: the one with that file name created in the minutes before it.
 * Null when none is left (deleted) or none matches.
 */
export async function findLoggedJob(fileName: string, loggedAt: string): Promise<UploadJob | null> {
	const at = new Date(loggedAt);
	if (!fileName || Number.isNaN(at.getTime())) return null;
	const rows = await pb
		.collection('upload_jobs')
		.getList<UploadJob>(1, 1, {
			filter: pb.filter('video_name = {:name} && created >= {:from} && created <= {:to}', {
				name: fileName,
				from: new Date(at.getTime() - 15 * 60_000),
				to: new Date(at.getTime() + 60_000)
			}),
			sort: '-created'
		})
		.catch(() => null);
	return rows?.items[0] ?? null;
}

/**
 * Every job's file name and stored time and every post's slot, for the Log
 * to work out how uploads from before 0.12.0 were sent (uploadRowTimings).
 */
export async function loadUploadTimes(): Promise<{
	jobs: { id: string; video_name: string; created: string }[];
	targets: { job: string; platform: PlatformId; scheduled_at: string }[];
}> {
	const [jobs, targets] = await Promise.all([
		pb.collection('upload_jobs').getFullList<{ id: string; video_name: string; created: string }>({
			fields: 'id,video_name,created'
		}),
		pb.collection('upload_targets').getFullList<{ job: string; platform: PlatformId; scheduled_at: string }>({
			fields: 'job,platform,scheduled_at'
		})
	]);
	return { jobs, targets };
}

/** A stored file's address, for the upload's page to play or show. */
export function jobFileUrl(job: UploadJob, name: string): string {
	return pb.files.getURL(job, name);
}

/**
 * The worker's listings of the watch folders: `watch_index` for the network
 * ones, `local_index` for the PC's.
 *
 * A browser cannot read a filesystem, so this is the only way the compose
 * screen knows what is sitting there. It is written by the worker on each poll
 * pass, which means it is stale by up to that interval — `scannedAt` is shown
 * so an empty list reads as "nothing scanned recently" rather than "no files".
 * A `watch_index` from a worker older than the merged list names one
 * `folder`, read here as a list of one.
 */
function readIndex(raw: unknown): WatchIndex | null {
	if (!raw || typeof raw !== 'object') return null;
	const index = raw as Partial<WatchIndex> & { folder?: unknown; error?: unknown };
	if (!Array.isArray(index.files)) return null;
	const folders = Array.isArray(index.folders)
		? index.folders.filter((f) => f && typeof f.folder === 'string')
		: typeof index.folder === 'string'
			? [{ folder: index.folder, ...(typeof index.error === 'string' ? { error: index.error } : {}) }]
			: [];
	return {
		scannedAt: typeof index.scannedAt === 'string' ? index.scannedAt : '',
		folders,
		files: index.files.filter((f) => f && typeof f.path === 'string' && typeof f.name === 'string'),
		projectRoots: Array.isArray(index.projectRoots) ? index.projectRoots.filter((r) => r && typeof r.folder === 'string') : []
	};
}

export async function loadWatchIndex(): Promise<WatchIndex | null> {
	return readIndex(await getSetting<unknown>('watch_index', null));
}

export async function loadLocalIndex(): Promise<LocalIndex | null> {
	return readIndex(await getSetting<unknown>('local_index', null));
}

/** Where the worker last said it streams listed videos from, if it ever has. */
export async function loadPreviewServer(): Promise<PreviewServer | null> {
	const none: PreviewServer | null = null;
	const server = await getSetting<PreviewServer | null>('preview_server', none);
	return server && typeof server.url === 'string' && server.url ? server : null;
}

/**
 * Where the publishing worker plays uploads' NAS copies from, if it ever
 * said (storedcopy.ts). Kept apart from the PC's `preview_server`: the NAS
 * worker's address has to be one browsers reach, which the PC's need not be.
 */
export async function loadStoredPlayer(): Promise<PreviewServer | null> {
	const none: PreviewServer | null = null;
	const server = await getSetting<PreviewServer | null>('stored_player', none);
	return server && typeof server.url === 'string' && server.url ? server : null;
}

/** What the Dashboard's player reads of an upload; null once it is deleted. */
export async function loadPlayerJob(id: string): Promise<PlayerJob | null> {
	try {
		return await pb.collection('upload_jobs').getOne<PlayerJob>(id, {
			fields: 'id,collectionId,collectionName,video,video_name,video_size,destination_path,stored_path,status'
		});
	} catch (err) {
		if ((err as { status?: number }).status === 404) return null;
		throw err;
	}
}

/** The address of the file PocketBase holds for an upload. */
export function playerJobFileUrl(job: PlayerJob): string {
	return pb.files.getURL(job, job.video);
}

/**
 * What the file lists should stop offering: every source that has gone out.
 *
 * Two sources, unioned. `used_sources` is written at each confirmation and
 * survives a job being deleted to free the NAS; the jobs themselves cover
 * everything uploaded before that list existed, and the NAS copy of a local
 * pick, whose path is only known once the worker has imported it.
 *
 * A file matches by path, or — for one that went through the browser and so
 * has no path — by name and size together.
 */
export interface UsedIndex {
	paths: Set<string>;
	keys: Set<string>;
}

export function usedKey(name: string, size: number): string {
	return `${name.toLowerCase()}|${size}`;
}

export function isUsed(used: UsedIndex, file: { path: string; name: string; size: number }): boolean {
	return used.paths.has(file.path) || used.keys.has(usedKey(file.name, file.size));
}

export async function loadUsedSources(): Promise<UsedIndex> {
	const used: UsedIndex = { paths: new Set(), keys: new Set() };
	const remembered = await getSetting<UsedSource[]>('used_sources', []);
	for (const entry of Array.isArray(remembered) ? remembered : []) {
		if (entry?.path) used.paths.add(entry.path);
		if (entry?.name && entry.size) used.keys.add(usedKey(entry.name, entry.size));
	}
	try {
		const jobs = await pb.collection('upload_jobs').getFullList({
			fields: 'source_path,source_origin,video_name,video_size'
		});
		for (const job of jobs) {
			if (job.source_path) used.paths.add(job.source_path);
			if (job.source_origin) used.paths.add(job.source_origin);
			if (job.video_name && job.video_size) used.keys.add(usedKey(job.video_name, job.video_size));
		}
	} catch {
		// The remembered list alone still hides most of what went out.
	}
	return used;
}

/** Most recent first; old entries fall off so the row stays a sensible size. */
const USED_CAP = 2000;

/**
 * Records sources as gone out. Fire-and-forget like `rememberTags`: the
 * upload has already succeeded, and a failed write only means the file is
 * offered again.
 */
export function rememberUsedSources(entries: Omit<UsedSource, 'at'>[]): void {
	if (entries.length === 0) return;
	void (async () => {
		try {
			const current = await getSetting<UsedSource[]>('used_sources', []);
			const at = new Date().toISOString();
			const next = [
				...entries.map((entry) => ({ ...entry, at })),
				...(Array.isArray(current) ? current : [])
			].slice(0, USED_CAP);
			await setSetting('used_sources', next);
		} catch {
			// Nothing to do — the upload has already succeeded.
		}
	})();
}

/**
 * Asks the worker to open the Windows folder dialog on its machine and waits
 * for the answer. A browser cannot produce a real path itself, and the local
 * folders are the worker's to read anyway. Resolves to the chosen path, or
 * null if the dialog was cancelled; throws if the worker failed, or never
 * answered within `giveUpMs` — `onWaiting` fires once the ask has sat
 * unanswered long enough to suggest the worker is not running.
 */
export async function requestFolderPick(
	opts: { signal?: AbortSignal; onWaiting?: () => void; onOpen?: () => void; giveUpMs?: number } = {}
): Promise<string | null> {
	const id = newId();
	await setSetting('folder_pick', { id, status: 'pending', requestedAt: new Date().toISOString() });

	const started = Date.now();
	let warned = false;
	let opened = false;
	for (;;) {
		await new Promise((resolve) => setTimeout(resolve, 700));
		if (opts.signal?.aborted) {
			await setSetting('folder_pick', { id, status: 'cancelled' }).catch(() => {});
			return null;
		}
		const answer = await getSetting<{
			id?: string;
			status?: string;
			path?: string;
			error?: string;
		} | null>('folder_pick', null);
		if (answer?.id !== id) throw new Error('Another folder request replaced this one.');
		if (answer.status === 'open' && !opened) {
			opened = true;
			opts.onOpen?.();
		}
		if (answer.status === 'done') return answer.path || null;
		if (answer.status === 'cancelled') return null;
		if (answer.status === 'failed') throw new Error(answer.error || 'The folder dialog failed.');
		if (answer.status === 'expired') throw new Error('The worker picked the request up too late.');
		// Pending means nobody has taken it; open means the dialog is up, and
		// may stay up as long as it takes.
		if (answer.status === 'pending') {
			const waited = Date.now() - started;
			if (!warned && waited > 8000) {
				warned = true;
				opts.onWaiting?.();
			}
			if (waited > (opts.giveUpMs ?? 90_000)) {
				await setSetting('folder_pick', { id, status: 'cancelled' }).catch(() => {});
				throw new Error('The worker did not answer — it has to be running on the PC with the folders.');
			}
		}
	}
}

/**
 * Asks the worker holding the TikTok tokens to read the accounts' creator
 * info now (worker/index.mjs, `creatorCheckPass`) and waits for it: TikTok's
 * guidelines want the latest each time the Post to TikTok box is shown.
 * 'done' once the rows are fresh — a newer ask answered counts, since it
 * read the same accounts — 'failed' when the worker could not, 'timeout'
 * when nobody answered (the NAS worker down, say).
 */
export async function requestTikTokCheck(giveUpMs = 20_000): Promise<'done' | 'failed' | 'timeout'> {
	assertDeviceNamed();
	const id = newId();
	await setSetting('tiktok_check', { id, status: 'pending', requestedAt: new Date().toISOString() });
	const started = Date.now();
	for (;;) {
		await new Promise((resolve) => setTimeout(resolve, 800));
		const answer = await getSetting<{ id?: string; status?: string } | null>('tiktok_check', null);
		if (answer?.status === 'done') return 'done';
		if (answer?.id === id && (answer.status === 'failed' || answer.status === 'expired')) return 'failed';
		if (Date.now() - started > giveUpMs) return 'timeout';
	}
}

/**
 * Starts a TikTok sign-in (tiktoksignin.ts): asks the worker for TikTok's
 * consent address, to be opened in this tab. The worker that answers keeps
 * the check values; nothing secret reaches the page. 'timeout' when no
 * worker answers sign-ins.
 */
export async function startTikTokSignin(
	redirect: string,
	giveUpMs = 12_000
): Promise<{ url: string } | { error: string } | 'timeout'> {
	assertDeviceNamed();
	const id = newId();
	const ask: SigninRow = { id, status: 'pending', redirect, requestedAt: new Date().toISOString(), by: deviceName() };
	await setSetting(SIGNIN_KEY, ask);
	const started = Date.now();
	for (;;) {
		await new Promise((resolve) => setTimeout(resolve, 700));
		const row = await getSetting<SigninRow | null>(SIGNIN_KEY, null);
		if (row?.id !== id) return { error: 'Another sign-in was started meanwhile.' };
		if (row.status === 'open' && row.url) return { url: row.url };
		if (row.status === 'failed' || row.status === 'expired') return { error: row.error || 'The worker gave the sign-in up.' };
		if (Date.now() - started > giveUpMs) return 'timeout';
	}
}

/** The sign-in in progress, as the worker and the page last left it. */
export function readTikTokSignin(): Promise<SigninRow | null> {
	return getSetting<SigninRow | null>(SIGNIN_KEY, null);
}

/**
 * Hands what TikTok sent back to the worker: the code and state, or TikTok's
 * refusal. Only onto the sign-in that was opened; false when there is none.
 */
export async function returnTikTokSignin(patch: Pick<SigninRow, 'code' | 'state' | 'error'>): Promise<boolean> {
	assertDeviceNamed();
	const row = await readTikTokSignin();
	if (!row || row.status !== 'open') return false;
	await setSetting(SIGNIN_KEY, {
		...row,
		...patch,
		status: patch.code ? 'code' : 'returned',
		returnedAt: new Date().toISOString()
	});
	return true;
}

/**
 * Asks the worker that reads the stats to read every YouTube channel now
 * (worker/index.mjs, `statsRefreshPass`) and waits for it: the Dashboard's
 * Refresh, once the day's units have stopped the automatic reads. 'done'
 * once read, 'failed' when the worker would not (past the ceiling, say),
 * 'timeout' when nobody answered.
 */
export async function requestStatsRefresh(giveUpMs = 45_000): Promise<'done' | 'failed' | 'timeout'> {
	assertDeviceNamed();
	const id = newId();
	await setSetting('stats_refresh', { id, status: 'pending', requestedAt: new Date().toISOString() });
	const started = Date.now();
	for (;;) {
		await new Promise((resolve) => setTimeout(resolve, 800));
		const answer = await getSetting<{ id?: string; status?: string } | null>('stats_refresh', null);
		if (answer?.id === id && answer.status === 'done') return 'done';
		if (answer?.id === id && (answer.status === 'failed' || answer.status === 'expired')) return 'failed';
		if (Date.now() - started > giveUpMs) return 'timeout';
	}
}

/** By extension, for a download PocketBase did not type. */
const IMAGE_TYPE_BY_EXT: Record<string, string> = {
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	png: 'image/png',
	gif: 'image/gif',
	webp: 'image/webp'
};

/**
 * Asks the worker for an image on its machine — the thumbnail a pasted flock
 * block names by path — and waits for it. A browser cannot open a path, so
 * the worker reads the file and attaches it to a `file_requests` row
 * (worker/localfile.mjs: images only, up to 8 MB); the row is deleted here
 * once the image is in hand, or given up on. Throws with the worker's reason,
 * or when nobody answers within `giveUpMs`; `onWaiting` fires once the ask
 * has sat long enough to suggest the worker is not running.
 */
export async function requestLocalImage(
	path: string,
	opts: { onWaiting?: () => void; giveUpMs?: number } = {}
): Promise<File> {
	assertDeviceNamed();

	let id: string;
	try {
		id = (await pb.collection('file_requests').create({ path: path.slice(0, 1000), status: 'pending' })).id;
	} catch (err) {
		if ((err as { status?: number }).status === 404) {
			throw new Error('This PocketBase has no file_requests collection yet — run pnpm setup-pb.');
		}
		throw err;
	}

	const started = Date.now();
	let warned = false;
	try {
		for (;;) {
			await new Promise((resolve) => setTimeout(resolve, 700));
			const row = await pb.collection('file_requests').getOne(id);
			if (row.status === 'done' && row.file) {
				const res = await fetch(pb.files.getURL(row, row.file));
				if (!res.ok) throw new Error(`The image could not be downloaded (${res.status}).`);
				const blob = await res.blob();
				const name = String(row.name || row.file);
				const ext = name.split('.').pop()?.toLowerCase() ?? '';
				return new File([blob], name, { type: blob.type || IMAGE_TYPE_BY_EXT[ext] || '' });
			}
			if (row.status === 'failed') throw new Error(String(row.error || 'The worker could not read the image.'));

			const waited = Date.now() - started;
			if (!warned && waited > 8000) {
				warned = true;
				opts.onWaiting?.();
			}
			if (waited > (opts.giveUpMs ?? 60_000)) {
				throw new Error('The worker did not answer — it has to be running on the PC that holds the image.');
			}
		}
	} finally {
		void pb.collection('file_requests').delete(id).catch(() => {});
	}
}

/**
 * A channel's playlists, as the worker last listed them — one row per
 * channel. The plain `youtube_playlists` row a worker from before channels
 * wrote is not read: it does not say whose channel it lists, and showing one
 * brand another channel's playlists is worse than a minute without any.
 */
export async function loadPlaylists(channelId: string): Promise<PlaylistIndex | null> {
	if (!channelId) return null;
	const empty: PlaylistIndex | null = null;
	const index = await getSetting<PlaylistIndex | null>(`youtube_playlists:${channelId}`, empty);
	if (!index || !Array.isArray(index.items)) return null;
	return index;
}

/**
 * The channels' videos since the "To finish" list began — the stats pass's
 * rows, so uploads made outside flock are there too. Public and private
 * (a scheduled one is private until its slot); only the fields a line shows
 * come back, not the stored item or its history.
 */
export async function loadTodoStats(since: string): Promise<StatsRow[]> {
	return pb.collection('video_stats').getFullList<StatsRow>({
		filter: pb.filter("published_at >= {:since} && (privacy = 'public' || privacy = 'private')", {
			since: new Date(since)
		}),
		fields: STATS_FIELDS,
		sort: 'published_at'
	});
}

/**
 * Calls back whenever a YouTube or Instagram `upload_targets` row is created
 * or changes — a confirm, the worker claiming it, the link arriving — so To
 * finish follows it live rather than on its next poll.
 */
export function subscribeTodoTargets(onChange: () => void): () => void {
	const sub = pb.collection('upload_targets').subscribe('*', (e) => {
		if (e.record?.platform === 'youtube' || e.record?.platform === 'instagram') onChange();
	});
	sub.catch(() => {});
	return () => void sub.then((unsubscribe) => unsubscribe()).catch(() => {});
}

/** Every change to any post, on every platform: what needs attention follows them live. */
export function subscribeTargets(onChange: () => void): () => void {
	const sub = pb.collection('upload_targets').subscribe('*', () => onChange());
	sub.catch(() => {});
	return () => void sub.then((unsubscribe) => unsubscribe()).catch(() => {});
}

/**
 * flock's YouTube uploads since the list began: those YouTube has, each with
 * what is left to set in Studio, and those still on their
 * way (no link yet).
 */
export async function loadTodoUploads(since: string): Promise<UploadRow[]> {
	return pb.collection('upload_targets').getFullList<UploadRow>({
		filter: pb.filter(
			"platform = 'youtube' && created >= {:since} && (remote_url != '' || status = 'pending' || status = 'publishing')",
			{ since: new Date(since) }
		),
		fields: UPLOAD_FIELDS,
		sort: 'created'
	});
}

/**
 * flock's Instagram reels since the list began: those out, for the Paid
 * partnership label only the app can add, and those on their way. Joined to
 * their YouTube upload's line by job; which are listed is videotodo.ts's.
 */
export async function loadTodoReels(since: string): Promise<TodoReelRow[]> {
	return pb.collection('upload_targets').getFullList<TodoReelRow>({
		filter: pb.filter(
			"platform = 'instagram' && created >= {:since} && (remote_url != '' || status = 'pending' || status = 'publishing')",
			{ since: new Date(since) }
		),
		fields: REEL_FIELDS,
		sort: 'created'
	});
}

/**
 * The tag list last published for each platform, per brand.
 *
 * Kept apart from `platform_settings.defaults` on purpose: writing it there
 * would mean every upload silently edited the user's saved defaults and logged a
 * settings change. This is a memory of what was used, not a preference.
 */
export type RecentTags = Partial<Record<PlatformId, Record<string, string[]>>>;

export async function loadRecentTags(brandId: string): Promise<RecentTags> {
	const stored = await getSetting<RecentTags>(brandSettingKey('recent_tags', brandId), {});
	const clean: RecentTags = {};

	for (const [platform, byField] of Object.entries(stored ?? {})) {
		if (!isPlatformId(platform)) continue;
		// A row written before tags were split into boxes holds a bare array.
		// Nothing useful maps onto the new shape, so it is dropped rather than
		// guessed at.
		if (!byField || typeof byField !== 'object' || Array.isArray(byField)) continue;

		const fields: Record<string, string[]> = {};
		for (const [key, tags] of Object.entries(byField)) {
			if (Array.isArray(tags)) {
				fields[key] = tags.filter((tag): tag is string => typeof tag === 'string');
			}
		}
		clean[platform] = fields;
	}
	return clean;
}

/**
 * Records the tag lists an upload actually went out with. Fire-and-forget, like
 * the log: failing to remember tags must never fail a finished upload.
 */
export function rememberTags(brandId: string, used: RecentTags): void {
	void (async () => {
		try {
			const current = await loadRecentTags(brandId);
			const next: RecentTags = { ...current };
			for (const [platform, byField] of Object.entries(used)) {
				if (isPlatformId(platform) && byField && Object.keys(byField).length > 0) {
					next[platform] = byField;
				}
			}
			await setSetting(brandSettingKey('recent_tags', brandId), next);
		} catch {
			// Nothing to do — the upload has already succeeded.
		}
	})();
}

/* ------------------------------------------------------------------ */
/* title scoring                                                        */
/* ------------------------------------------------------------------ */

export interface ScoreResult {
	status: 'pending' | 'done' | 'failed';
	score: number | null;
	error: string;
}

/**
 * Asks the worker to score a title, and waits for the answer.
 *
 * The browser cannot call vidIQ itself: they have no REST API, only an MCP
 * server, and its key is a credential that must not ship inside a static build.
 * So the ask is written to PocketBase and the worker — which holds the key —
 * answers it. The worker checks this queue every few seconds rather than on its
 * ordinary poll, because somebody is watching the button.
 *
 * Resolves `pending` if the worker never answers, which is what it looks like
 * when the worker is not running at all.
 */
export async function scoreTitle(
	text: string,
	options: { platform?: string; channel?: string; format?: 'long' | 'short' } = {},
	timeoutMs = 25000
): Promise<ScoreResult> {
	assertDeviceNamed();

	const created = await pb.collection('score_requests').create({
		kind: 'title',
		text: text.slice(0, 500),
		platform: options.platform ?? '',
		channel: options.channel ?? '',
		format: options.format ?? 'long',
		status: 'pending'
	});

	const until = Date.now() + timeoutMs;
	while (Date.now() < until) {
		await new Promise((resolve) => setTimeout(resolve, 900));
		const row = await pb.collection('score_requests').getOne(created.id);
		if (row.status === 'done') {
			return { status: 'done', score: typeof row.score === 'number' ? row.score : null, error: '' };
		}
		if (row.status === 'failed') {
			return { status: 'failed', score: null, error: String(row.error ?? 'Scoring failed.') };
		}
	}

	return {
		status: 'pending',
		score: null,
		error: 'The worker did not answer. Is it running?'
	};
}

export interface TitleSuggestion {
	title: string;
	score: number | null;
}

/**
 * Titles this platform has already had for this brand, newest first.
 *
 * Passed to vidIQ so suggestions do not come back as variations of last week's.
 * The browser extension, sitting on one video page, has no way to know these —
 * it is the one thing flock can bring that vidIQ cannot see for itself. Per
 * brand, because another brand's titles are another channel's history.
 */
export async function recentTitles(platform: PlatformId, brandId: string, limit = 12): Promise<string[]> {
	try {
		const res = await pb.collection('upload_targets').getList(1, limit, {
			filter: `platform="${platform}" && title != "" && job.brand="${brandId}"`,
			sort: '-created'
		});
		const seen = new Set<string>();
		const titles: string[] = [];
		for (const row of res.items as unknown as UploadTarget[]) {
			const title = (row.title ?? '').trim();
			if (!title || seen.has(title.toLowerCase())) continue;
			seen.add(title.toLowerCase());
			titles.push(title);
		}
		return titles;
	} catch {
		// Suggestions are better with history and fine without it.
		return [];
	}
}

/**
 * Asks vidIQ for scored titles built on what has been typed so far.
 *
 * Same worker round trip as `scoreTitle`, and the same reason for it. One call
 * returns several suggestions where scoring a single title costs the same, so
 * this is the cheaper way to compare options.
 */
export async function suggestTitles(
	text: string,
	options: { platform?: string; description?: string; previous?: string[]; format?: 'long' | 'short' } = {},
	timeoutMs = 60000
): Promise<{ status: 'done' | 'failed'; titles: TitleSuggestion[]; error: string }> {
	assertDeviceNamed();

	const created = await pb.collection('score_requests').create({
		kind: 'titles',
		text: text.slice(0, 500),
		platform: options.platform ?? '',
		context: (options.description ?? '').slice(0, 5000),
		format: options.format ?? 'long',
		// Carried in `result` on the way out and replaced by the answer on the way
		// back, so the request needs no extra column of its own.
		result: options.previous ?? [],
		status: 'pending'
	});

	const until = Date.now() + timeoutMs;
	while (Date.now() < until) {
		await new Promise((resolve) => setTimeout(resolve, 1200));
		const row = await pb.collection('score_requests').getOne(created.id);
		if (row.status === 'done') {
			const titles = Array.isArray(row.result) ? (row.result as TitleSuggestion[]) : [];
			return { status: 'done', titles, error: '' };
		}
		if (row.status === 'failed') {
			return { status: 'failed', titles: [], error: String(row.error ?? 'Suggestion failed.') };
		}
	}

	return { status: 'failed', titles: [], error: 'The worker did not answer. Is it running?' };
}

export async function listJobs(limit = 25): Promise<UploadJob[]> {
	const res = await pb.collection('upload_jobs').getList(1, limit, { sort: '-created' });
	return res.items as unknown as UploadJob[];
}

/**
 * Targets with the brand and product of the job each belongs to, as
 * `brand`, `brand_name` and `product` — the only parts of the job the
 * screens listing targets need.
 */
export async function listTargets(jobId?: string): Promise<UploadTarget[]> {
	const rows = await pb.collection('upload_targets').getFullList({
		sort: 'scheduled_at',
		expand: 'job',
		fields: '*,expand.job.brand,expand.job.brand_name,expand.job.product,expand.job.submission,expand.job.format_test',
		...(jobId ? { filter: `job="${jobId}"` } : {})
	});
	return rows.map((row) => {
		const job = (row.expand?.job ?? {}) as { brand?: string; brand_name?: string; product?: string; submission?: string; format_test?: string };
		const { expand: _expand, ...rest } = row;
		return { ...rest, brand: job.brand ?? '', brand_name: job.brand_name ?? '', product: job.product ?? '', submission: job.submission ?? '', format_test: job.format_test ?? '' };
	}) as unknown as UploadTarget[];
}

/**
 * Every post with a slot from `since` on, with its job's brand: what the
 * schedule step greys out as taken (takenhours.ts). Cancelled ones are left
 * out here already.
 */
export async function loadTakenPosts(since: Date): Promise<SlotPost[]> {
	type Row = Omit<SlotPost, 'brand' | 'product'> & { expand?: { job?: { brand?: string; product?: string } } };
	const rows = await pb.collection('upload_targets').getFullList<Row>({
		filter: pb.filter("scheduled_at >= {:since} && status != 'cancelled'", { since }),
		expand: 'job',
		fields: 'id,job,platform,status,scheduled_at,title,description,expand.job.brand,expand.job.product'
	});
	return rows.map(({ expand, ...row }) => ({
		...row,
		brand: expand?.job?.brand ?? '',
		product: expand?.job?.product ?? ''
	}));
}

/* ------------------------------------------------------------------ */
/* youtube stats                                                        */
/* ------------------------------------------------------------------ */

export async function listVideoStats(): Promise<VideoStats[]> {
	const rows = await pb.collection('video_stats').getFullList({ sort: '-published_at' });
	return rows as unknown as VideoStats[];
}

/** A video for the dashboard: the counters, the samples, its channel and a thumbnail — not the whole item. */
export interface DashVideo extends StatsVideo {
	id: string;
	channelId: string;
	thumb: string;
}

/** Every watched video, slim (the caller filters by channel itself). */
export async function loadDashVideos(): Promise<DashVideo[]> {
	const rows = await pb.collection('video_stats').getFullList<
		Omit<DashVideo, 'channelId' | 'thumb'> & {
			data?: { snippet?: { channelId?: string; thumbnails?: { medium?: { url?: string }; default?: { url?: string } } } };
		}
	>({
		sort: '-published_at',
		fields:
			'id,video_id,title,published_at,privacy,views,duration,history,data.snippet.channelId,data.snippet.thumbnails.medium.url,data.snippet.thumbnails.default.url'
	});
	return rows.map(({ data, ...row }) => ({
		...row,
		history: Array.isArray(row.history) ? row.history : [],
		channelId: data?.snippet?.channelId ?? '',
		thumb: data?.snippet?.thumbnails?.medium?.url ?? data?.snippet?.thumbnails?.default?.url ?? ''
	}));
}

type DashTargetRecord = {
	id: string;
	job: string;
	platform: PlatformId;
	status: string;
	scheduled_at: string;
	published_at?: string;
	error?: string;
	remote_url?: string;
	title: string;
	account?: string;
	updated?: string;
	options?: { visibility?: string; privacy?: string; jestrCampaign?: boolean; shareToFeed?: boolean };
	handle?: { prep?: { state?: string; since?: string; tries?: number; lastError?: string; nextTryAt?: string } } | null;
	expand?: { job?: { brand?: string; title?: string; created?: string; source_local?: boolean; error?: string; product?: string; submission?: string; format_test?: string } };
};

/** What is read of a post and its upload for the numbers' pages. */
export const DASH_TARGET_FIELDS =
	'id,job,platform,status,scheduled_at,published_at,error,remote_url,title,account,updated,' +
	'options.visibility,options.privacy,options.jestrCampaign,options.shareToFeed,handle.prep,' +
	'expand.job.brand,expand.job.title,expand.job.created,expand.job.source_local,expand.job.error,expand.job.product,expand.job.submission,expand.job.format_test';

/** A post with the brand and what the dashboard reads of its job (dashboard.ts). */
export function toDashTarget(row: DashTargetRecord): DashTarget & { brand: string } {
	const job = row.expand?.job;
	return {
		id: row.id,
		job: row.job,
		platform: row.platform,
		status: row.status,
		scheduled_at: row.scheduled_at,
		published_at: row.published_at ?? '',
		error: row.error ?? '',
		remote_url: row.remote_url ?? '',
		title: row.title,
		visibility: String(row.options?.visibility ?? row.options?.privacy ?? ''),
		jestr: row.options?.jestrCampaign === true,
		offFeed: row.options?.shareToFeed === false,
		jobTitle: job?.title ?? '',
		submission: job?.submission ?? '',
		formatTest: job?.format_test ?? '',
		jobCreated: job?.created ?? '',
		importing: Boolean(job?.source_local),
		jobError: job?.error ?? '',
		brand: job?.brand ?? '',
		product: job?.product ?? '',
		account: row.account ?? '',
		updated: row.updated ?? '',
		...(row.handle?.prep?.since
			? {
					prep: {
						state: String(row.handle.prep.state ?? ''),
						since: String(row.handle.prep.since),
						tries: Number(row.handle.prep.tries) || 0,
						lastError: String(row.handle.prep.lastError ?? ''),
						nextTryAt: String(row.handle.prep.nextTryAt ?? '')
					}
				}
			: {})
	};
}

/** Every post, or with `since` only what could still need attention: anything not out yet, and the rest with a slot from then on. */
export async function loadDashTargets(since?: Date): Promise<(DashTarget & { brand: string })[]> {
	const rows = await pb.collection('upload_targets').getFullList<DashTargetRecord>({
		expand: 'job',
		...(since
			? { filter: pb.filter("status = 'pending' || status = 'publishing' || scheduled_at >= {:since}", { since }) }
			: {}),
		fields: DASH_TARGET_FIELDS
	});
	return rows.map(toDashTarget);
}

/* ------------------------------------------------------------------ */
/* the dashboard: every video and reel, slim (releases.ts)              */
/* ------------------------------------------------------------------ */

/** A YouTube video for the dashboard, with the channel it is on. */
export type DashboardVideo = YouTubeRow & { channelId: string };
/** A reel for the dashboard — Instagram's or Facebook's — or a TikTok video, with the account (Page) it is on. */
export type DashboardReel = ReelRow & { platform: ReelPlatform; account: string; data?: Record<string, unknown> };

type VideoRecord = Partial<Omit<VideoStats, 'data'>> & {
	own_comments?: unknown;
	data?: {
		snippet?: { channelId?: string; thumbnails?: Record<string, { url?: string }> };
		liveStreamingDetails?: Record<string, string>;
	};
};

/** A `video_stats` record (slim or whole, as realtime sends it) as the dashboard reads it. */
export function toDashboardVideo(row: VideoRecord): DashboardVideo {
	const thumbs = row.data?.snippet?.thumbnails ?? {};
	const live = row.data?.liveStreamingDetails;
	const own = withoutOwn(row.comments ?? null, row.history, row.own_comments);
	return {
		id: row.id ?? '',
		video_id: row.video_id ?? '',
		title: row.title ?? '',
		published_at: row.published_at ?? '',
		privacy: row.privacy ?? '',
		views: row.views ?? null,
		likes: row.likes ?? null,
		comments: own.comments,
		ownComments: own.ownComments,
		duration: Number(row.duration ?? 0),
		history: own.history,
		live: Boolean(live && Object.keys(live).length > 0),
		thumb: thumbs.medium?.url ?? thumbs.default?.url ?? '',
		channelId: row.data?.snippet?.channelId ?? ''
	};
}

/** A `post_stats` record as the dashboard reads it. */
export function toDashboardReel(row: Record<string, unknown>): DashboardReel {
	const n = (v: unknown) => (typeof v === 'number' ? v : null);
	const facebook = row.platform === 'facebook';
	const tiktok = row.platform === 'tiktok';
	const data = row.data && typeof row.data === 'object' ? (row.data as Record<string, unknown>) : undefined;
	// PocketBase reads an empty number back as 0, so a Facebook reel whose
	// views were never read (no read_insights) would say 0: its insights say.
	const insights = (data?.insights ?? {}) as Record<string, unknown>;
	const own = withoutOwn(n(row.comments), row.history, row.own_comments);
	const unread = facebook && typeof insights.fb_reels_total_plays !== 'number';
	return {
		id: String(row.id ?? ''),
		platform: facebook ? 'facebook' : tiktok ? 'tiktok' : 'instagram',
		post_id: String(row.post_id ?? ''),
		account: String(row.account ?? ''),
		handle: String(row.handle ?? ''),
		// TikTok gives a video's length and cover with the listing (worker/ttstats.mjs).
		duration: tiktok ? (n(data?.duration) ?? 0) : 0,
		thumb: tiktok && typeof data?.cover_image_url === 'string' ? data.cover_image_url : '',
		published_at: String(row.published_at ?? ''),
		views: unread ? null : n(row.views),
		likes: n(row.likes),
		comments: own.comments,
		ownComments: own.ownComments,
		// Facebook and TikTok report no reach; the column is only Instagram's.
		reach: facebook || tiktok ? null : n(row.reach),
		permalink: String(row.permalink ?? ''),
		caption: String(row.caption ?? ''),
		history: own.history,
		// Instagram's own, kept in `data` (worker/igstats.mjs); Facebook and TikTok give none.
		skipRate: facebook || tiktok ? null : readSkipRate(insights.reels_skip_rate),
		offFeed: !facebook && !tiktok && data?.is_shared_to_feed === false,
		// Facebook counts a reel's follows itself; Instagram's and TikTok's are credited (followers.ts).
		followers: facebook ? facebookFollows(insights) : null,
		data
	};
}

/** What is read of a video for the numbers' pages. */
export const VIDEO_FIELDS =
	'id,updated,video_id,title,published_at,privacy,views,likes,comments,own_comments,duration,history,' +
	'data.snippet.channelId,data.snippet.thumbnails.medium.url,data.snippet.thumbnails.default.url,' +
	'data.liveStreamingDetails';

/** The videos out since then, with their counters but not their samples (celebrate.ts). */
export async function loadDashboardVideos(since: Date): Promise<DashboardVideo[]> {
	const rows = await pb.collection('video_stats').getFullList<VideoRecord>({
		filter: pb.filter('published_at >= {:since}', { since }),
		fields: VIDEO_FIELDS.replace('history,', '')
	});
	return rows.map(toDashboardVideo);
}

/** One video's whole item, for an opened row. */
export async function loadVideoStat(id: string): Promise<VideoStats> {
	return (await pb.collection('video_stats').getOne(id)) as unknown as VideoStats;
}

// Instagram's reels among its posts, and every Facebook post read (all reels).
const REELS = "(platform = 'instagram' && product_type = 'REELS') || platform = 'facebook' || platform = 'tiktok'";

function isReel(record: Record<string, unknown>): boolean {
	return (
		(record.platform === 'instagram' && record.product_type === 'REELS') || record.platform === 'facebook' || record.platform === 'tiktok'
	);
}

/* ---- renames from the Dashboard (retitle.ts) ---- */

/** One platform's rename, as the dialog asks it. */
export interface RenameAsk {
	platform: PlatformId;
	videoId: string;
	account: string;
	title: string;
	/** What the Dashboard showed as its name there. */
	before: string;
	/** The flock upload it came from; '' when it went out some other way. */
	job: string;
}

/**
 * Asks the worker to rename a video on each platform given, one row per
 * platform (worker/retitle.mjs). Logged per platform, against the upload
 * when there is one.
 */
export async function requestRenames(asks: RenameAsk[]): Promise<TitleRequest[]> {
	assertDeviceNamed();
	const device = deviceName();
	const made: TitleRequest[] = [];
	for (const ask of asks) {
		const title = cleanName(ask.title);
		let row: Record<string, unknown>;
		try {
			row = await pb.collection('title_requests').create({
				platform: ask.platform,
				video_id: ask.videoId,
				account: ask.account,
				title: title.slice(0, 255),
				before: ask.before.slice(0, 2200),
				status: 'pending',
				device,
				job: ask.job
			});
		} catch (err) {
			if ((err as { status?: number }).status === 404) {
				throw new Error('This PocketBase has no title_requests collection yet — run pnpm setup-pb.');
			}
			throw err;
		}
		made.push(readTitleRequest(row));
		logAction(
			'upload',
			`Asked to rename on ${PLATFORMS[ask.platform]?.label ?? ask.platform}`,
			`"${ask.before || '(no name)'}" → "${title}"`,
			{ job: ask.job }
		);
	}
	return made;
}

/** Renames asked for since `since`, oldest first; none on a PocketBase without the collection. */
export async function listTitleRequests(since: Date): Promise<TitleRequest[]> {
	try {
		const rows = await pb.collection('title_requests').getFullList<Record<string, unknown>>({
			filter: pb.filter('created >= {:since}', { since }),
			sort: 'created'
		});
		return rows.map(readTitleRequest);
	} catch {
		return [];
	}
}

/** Every rename asked for on these posts, by the platforms' own ids, oldest first; [] when they cannot be read. */
export async function listVideoRenames(ids: string[]): Promise<TitleRequest[]> {
	if (ids.length === 0) return [];
	try {
		const rows = await pb.collection('title_requests').getFullList<Record<string, unknown>>({
			filter: ids.map((id) => pb.filter('video_id = {:id}', { id })).join(' || '),
			sort: 'created'
		});
		return rows.map(readTitleRequest);
	} catch {
		return [];
	}
}

/** Each rename as it is asked and as the worker answers it. Returns the unsubscribe. */
export function subscribeTitleRequests(onRow: (row: TitleRequest, action: string) => void): () => void {
	const sub = pb.collection('title_requests').subscribe('*', (e) => onRow(readTitleRequest(e.record), e.action));
	sub.catch(() => {});
	return () => void sub.then((unsubscribe) => unsubscribe()).catch(() => {});
}

/* ---- private, public and covers from the Dashboard (videochanges.ts) ---- */

/** The YouTube video to change, as the Dashboard knows it. */
export interface ChangeAsk {
	videoId: string;
	account: string;
	title: string;
	/** The flock upload it came from; '' when it went out some other way. */
	job: string;
}

async function requestChange(ask: ChangeAsk, fields: Record<string, string | File>, action: string): Promise<VideoChange> {
	assertDeviceNamed();
	const form = new FormData();
	const all: Record<string, string | File> = { platform: 'youtube', video_id: ask.videoId, account: ask.account, title: ask.title.slice(0, 300), status: 'pending', device: deviceName(), job: ask.job, ...fields };
	for (const [key, value] of Object.entries(all)) form.set(key, value);
	let row: Record<string, unknown>;
	try {
		row = await pb.collection('video_changes').create(form);
	} catch (err) {
		if ((err as { status?: number }).status === 404) {
			throw new Error('This PocketBase has no video_changes collection yet — run pnpm setup-pb.');
		}
		throw err;
	}
	logAction('upload', action, `"${ask.title}"`, { job: ask.job });
	return readVideoChange(row);
}

/** Asks the worker to make a video on YouTube private or public; with `minutes`, private for that long. */
export function requestPrivacy(ask: ChangeAsk, privacy: Privacy, minutes = 0): Promise<VideoChange> {
	const timer: Record<string, string> = minutes > 0 ? { minutes: String(minutes) } : {};
	return requestChange(ask, { kind: 'privacy', value: privacy, ...timer }, `Asked to make it ${privacy} on YouTube${minutes > 0 ? ` for ${timeWords(minutes)}` : ''}`);
}

/** Asks the worker to put another cover on a video on YouTube. */
export function requestCover(ask: ChangeAsk, file: File): Promise<VideoChange> {
	return requestChange(ask, { kind: 'cover', file }, 'Asked for another cover on YouTube');
}

/** Asks the worker to delete a post from Instagram. It cannot be undone. */
export function requestInstagramDelete(ask: ChangeAsk): Promise<VideoChange> {
	return requestChange(ask, { platform: 'instagram', kind: 'delete' }, 'Asked to delete it from Instagram');
}

/** The changes asked for since `since` and every one of a video's visibility; null when they cannot be read. */
export async function listRecentChanges(since: Date): Promise<VideoChange[] | null> {
	try {
		const rows = await pb.collection('video_changes').getFullList<Record<string, unknown>>({
			filter: pb.filter("created >= {:since} || kind = 'privacy'", { since }),
			sort: 'created'
		});
		return rows.map(readVideoChange);
	} catch {
		return null;
	}
}

/** The videos made private for a while and not public again yet; [] on a PocketBase without timers. */
export async function listTimers(): Promise<VideoChange[]> {
	try {
		const rows = await pb.collection('video_changes').getFullList<Record<string, unknown>>({ filter: "status = 'pending' && due != ''" });
		return rows.map(readVideoChange);
	} catch {
		return [];
	}
}

/** Every change made to these videos, by YouTube's own ids, oldest first; [] when they cannot be read. */
export async function listChangesOf(ids: string[]): Promise<VideoChange[]> {
	if (ids.length === 0) return [];
	try {
		const rows = await pb.collection('video_changes').getFullList<Record<string, unknown>>({
			filter: ids.map((id) => pb.filter('video_id = {:id}', { id })).join(' || '),
			sort: 'created'
		});
		return rows.map(readVideoChange);
	} catch {
		return [];
	}
}

/** Each change as it is asked and as the worker answers it. Returns the unsubscribe. */
export function subscribeVideoChanges(onRow: (row: VideoChange, action: string) => void): () => void {
	const sub = pb.collection('video_changes').subscribe('*', (e) => onRow(readVideoChange(e.record), e.action));
	sub.catch(() => {});
	return () => void sub.then((unsubscribe) => unsubscribe()).catch(() => {});
}

/** The cover a video has on YouTube, as last read: a Short's upright one where YouTube gives it; '' for none. */
export async function loadYouTubeCover(record: string): Promise<string> {
	const row = (await pb.collection('video_stats').getOne(record, { fields: 'data.snippet.thumbnails' })) as unknown as {
		data?: { snippet?: { thumbnails?: Record<string, { url?: string }> } };
	};
	const t = row.data?.snippet?.thumbnails ?? {};
	return t.shortsAspectRatio?.url ?? t.maxres?.url ?? t.high?.url ?? t.medium?.url ?? '';
}

/** The YouTube cover an upload was made with: its address and how to fetch it; null when it had none. */
export async function loadUploadCover(job: string): Promise<{ url: string; file: () => Promise<File | null> } | null> {
	const row = await pb.collection('upload_jobs').getOne<UploadJob>(job).catch(() => null);
	const stored = row?.thumbnail;
	if (!row || typeof stored !== 'string' || !stored) return null;
	return { url: pb.files.getURL(row, stored), file: () => loadJobImage(row, stored) };
}

/** The picture kept with a change of cover: its address and how to fetch it. */
export function changeCover(change: VideoChange): { url: string; file: () => Promise<File | null> } {
	const name = change.file ?? '';
	const url = pb.files.getURL({ id: change.id, collectionName: 'video_changes', collectionId: 'video_changes' }, name);
	return {
		url,
		file: async () => {
			const res = await fetch(url);
			if (!res.ok) return null;
			const blob = await res.blob();
			return new File([blob], name, { type: blob.type || (/\.png$/i.test(name) ? 'image/png' : 'image/jpeg') });
		}
	};
}

/* ---- TikTok handles (tiktokmentions.ts, worker/tiktokhandles.mjs) ---- */

function readTikTokHandle(row: Record<string, unknown>): TikTokHandle {
	const text = (key: string) => (typeof row[key] === 'string' ? (row[key] as string) : '');
	const status = text('status');
	return {
		id: text('id'),
		handle: text('handle'),
		status: status === 'found' || status === 'missing' || status === 'failed' ? status : 'pending',
		name: text('name'),
		checkedAt: text('checked_at').replace(' ', 'T'),
		error: text('error'),
		used: row.used === true,
		updated: text('updated')
	};
}

/** Every handle flock has asked TikTok about; none on a PocketBase without the collection. */
export async function loadTikTokHandles(): Promise<TikTokHandle[]> {
	try {
		const rows = await pb.collection('tiktok_handles').getFullList<Record<string, unknown>>({ batch: 1000 });
		return rows.map(readTikTokHandle);
	} catch {
		return [];
	}
}

/**
 * Asks the worker about handles (lower case): a new row for one never asked
 * about, the old row put back to pending for one whose answer has gone
 * stale. Returns the rows as written.
 */
export async function askTikTokHandles(
	handles: string[],
	known: Record<string, TikTokHandle>
): Promise<TikTokHandle[]> {
	assertDeviceNamed();
	const collection = pb.collection('tiktok_handles');
	const data = { status: 'pending', error: '' };
	const out: TikTokHandle[] = [];
	for (const handle of handles) {
		let id = known[handle]?.id;
		if (!id) {
			try {
				out.push(readTikTokHandle(await collection.create({ handle, ...data, used: false })));
				continue;
			} catch (err) {
				if ((err as { status?: number }).status === 404) {
					throw new Error('This PocketBase has no tiktok_handles collection yet — run pnpm setup-pb.');
				}
				// Asked about in another browser, or by the worker, since this one loaded.
				const there = readTikTokHandle(
					await collection.getFirstListItem(pb.filter('handle = {:handle}', { handle }))
				);
				if (!needsAsking(there, Date.now())) {
					out.push(there);
					continue;
				}
				id = there.id;
			}
		}
		out.push(readTikTokHandle(await collection.update(id, data)));
	}
	return out;
}

/** Takes back asks nobody needs any more (a handle half typed); gone already is fine. */
export async function dropTikTokAsks(ids: string[]): Promise<void> {
	assertDeviceNamed();
	for (const id of ids) {
		try {
			const row = await pb.collection('tiktok_handles').getOne(id, { fields: 'id,status,used' });
			if (row.status === 'pending' && row.used !== true) await pb.collection('tiktok_handles').delete(id);
		} catch {
			// Answered and gone, or never there.
		}
	}
}

/** Marks the handles a confirmed caption names, so they are suggested first. */
export async function markTikTokHandlesUsed(rows: TikTokHandle[]): Promise<void> {
	assertDeviceNamed();
	for (const row of rows) {
		if (!row.used) await pb.collection('tiktok_handles').update(row.id, { used: true });
	}
}

/** Each handle as it is asked about and answered. Returns the unsubscribe. */
export function subscribeTikTokHandles(onRow: (row: TikTokHandle, action: string) => void): () => void {
	const sub = pb.collection('tiktok_handles').subscribe('*', (e) => onRow(readTikTokHandle(e.record), e.action));
	sub.catch(() => {});
	return () => void sub.then((unsubscribe) => unsubscribe()).catch(() => {});
}

/** What is read of a reel for the numbers' pages. */
export const DASH_REEL_FIELDS =
	'id,updated,platform,post_id,account,handle,published_at,views,likes,comments,own_comments,reach,permalink,caption,history,' +
	'data.length,data.insights,data.duration,data.share_count,data.cover_image_url,data.title,data.is_shared_to_feed';

/** The reels and TikTok videos out since then as the worker stores them (worker/igstats.mjs, fbstats.mjs, ttstats.mjs), without their samples; none when it never has. */
export async function loadDashboardReels(since: Date): Promise<DashboardReel[]> {
	try {
		const rows = await pb.collection('post_stats').getFullList<Record<string, unknown>>({
			filter: `(${REELS}) && ${pb.filter('published_at >= {:since}', { since })}`,
			fields: DASH_REEL_FIELDS.replace('history,', '')
		});
		return rows.map(toDashboardReel);
	} catch {
		return [];
	}
}

/** Each reel as the worker writes it (or deletes it). Returns the unsubscribe. */
export function subscribeReels(onReel: (reel: DashboardReel, action: string, record: Record<string, unknown>) => void): () => void {
	const sub = pb.collection('post_stats').subscribe('*', (e) => {
		if (isReel(e.record)) onReel(toDashboardReel(e.record), e.action, e.record);
	});
	sub.catch(() => {});
	return () => void sub.then((unsubscribe) => unsubscribe()).catch(() => {});
}

/**
 * Every account's follower record (worker/followers.mjs), one `app_settings`
 * row each under `followers:<platform>:<account id>`; none before the worker
 * has read a count.
 */
export async function loadFollowerStates(): Promise<FollowerState[]> {
	try {
		const rows = await pb.collection('app_settings').getFullList<{ key: string; value: unknown }>({
			filter: pb.filter('key ~ {:prefix}', { prefix: `${FOLLOWER_PREFIX}%` })
		});
		return rows.map((row) => readFollowerState(row.value)).filter((s): s is FollowerState => s !== null);
	} catch {
		return [];
	}
}

export async function getStatsStatus(): Promise<StatsStatus | null> {
	return (await readSetting('stats_status')) as StatsStatus | null;
}

/**
 * Pushes the worker's writes into the page as they land: a row whenever a
 * video changes, the heartbeat every poll. Realtime is what makes a 30-second
 * poll on the worker feel live in the browser without the browser polling
 * anything. Returns the unsubscribe.
 */
export function subscribeStats(handlers: {
	onVideo: (row: VideoStats, action: string) => void;
	onStatus: (status: StatsStatus) => void;
	/** An account's follower record, as the worker rewrites it on every read. */
	onFollowers?: (state: FollowerState) => void;
}): () => void {
	const videos = pb
		.collection('video_stats')
		.subscribe('*', (e) => handlers.onVideo(e.record as unknown as VideoStats, e.action));
	const settings = pb.collection('app_settings').subscribe('*', (e) => {
		if (e.record.key === 'stats_status') handlers.onStatus(e.record.value as StatsStatus);
		else if (String(e.record.key).startsWith(FOLLOWER_PREFIX) && e.action !== 'delete') {
			const state = readFollowerState(e.record.value);
			if (state) handlers.onFollowers?.(state);
		}
	});
	// A failed subscription (PocketBase down, collection missing) is not an
	// error the page can act on; the list load reports that already.
	videos.catch(() => {});
	settings.catch(() => {});
	return () => {
		for (const sub of [videos, settings]) void sub.then((unsubscribe) => unsubscribe());
	};
}

const WORKER_KEYS: Record<string, WorkerRole> = { worker_all: 'all', worker_nas: 'nas', worker_local: 'local' };

/** The workers' heartbeats, by role — see workerstatus.ts. */
export async function loadWorkerBeats(): Promise<WorkerBeats> {
	const res = await pb.collection('app_settings').getList(1, 3, {
		filter: Object.keys(WORKER_KEYS)
			.map((key) => `key="${key}"`)
			.join(' || ')
	});
	const beats: WorkerBeats = {};
	for (const row of res.items) beats[WORKER_KEYS[row.key]] = row.value as WorkerBeat;
	return beats;
}

/** Each heartbeat as it is written. Returns the unsubscribe. */
export function subscribeWorkerBeats(onBeat: (role: WorkerRole, beat: WorkerBeat | null) => void): () => void {
	const sub = pb.collection('app_settings').subscribe('*', (e) => {
		const role = WORKER_KEYS[e.record.key];
		if (role) onBeat(role, e.action === 'delete' ? null : (e.record.value as WorkerBeat));
	});
	sub.catch(() => {});
	return () => void sub.then((unsubscribe) => unsubscribe()).catch(() => {});
}

/* ------------------------------------------------------------------ */
/* projects                                                             */
/* ------------------------------------------------------------------ */

/**
 * Every project the workers have found, as they last wrote them plus what
 * this page saved on them. A PocketBase without the collection yet (setup-pb
 * not run since it arrived) reads as none.
 */
export async function loadProjects(): Promise<ProjectRow[]> {
	// Only those still waiting: every one ever sent, with its text and draft, is megabytes.
	return pb.collection('projects').getFullList<ProjectRow>({
		sort: 'created',
		filter: "status != 'uploaded' && status != 'dismissed' && missing != true"
	});
}

export async function getProject(id: string): Promise<ProjectRow> {
	return pb.collection('projects').getOne<ProjectRow>(id);
}

export function subscribeProjects(onChange: (action: string, row: ProjectRow) => void): () => void {
	const sub = pb.collection('projects').subscribe<ProjectRow>('*', (e) => onChange(e.action, e.record));
	sub.catch(() => {});
	return () => void sub.then((unsubscribe) => unsubscribe()).catch(() => {});
}

/** The page's own fields on a project row: never the worker's. */
export async function markProject(
	id: string,
	patch: { status?: ProjectRow['status']; done_at?: string; jobs?: string[]; draft?: unknown }
): Promise<void> {
	assertDeviceNamed();
	await pb.collection('projects').update(id, patch);
}

/**
 * Keeps an upload in progress on its project row. `images` carries only the
 * images that changed since the last save: a File replaces the stored one,
 * null removes it.
 */
export async function saveProjectDraft(
	id: string,
	draft: unknown,
	images: { thumbnail?: File | null; cover?: File | null }
): Promise<void> {
	assertDeviceNamed();
	const removed = Object.entries(images).filter(([, file]) => file === null);
	const added = Object.entries(images).filter((entry): entry is [string, File] => entry[1] instanceof File);
	await pb.collection('projects').update(id, { draft, ...Object.fromEntries(removed) });
	if (added.length === 0) return;
	const form = new FormData();
	for (const [field, file] of added) form.set(field, file);
	await pb.collection('projects').update(id, form);
}

/** A stored project image, under the name it was picked with. */
/** One of an upload's pictures as a file, for an edit to show and keep (uploadedit.ts). */
export async function loadJobImage(job: UploadJob, stored: string): Promise<File | null> {
	const res = await fetch(pb.files.getURL(job, stored));
	if (!res.ok) return null;
	const blob = await res.blob();
	const ext = stored.split('.').pop()?.toLowerCase() ?? '';
	return new File([blob], stored, { type: blob.type || IMAGE_TYPE_BY_EXT[ext] || '' });
}

/**
 * Saves an edit of a queued upload, step by step as planEdit worked them
 * out from rows read moments ago (uploadedit.ts). A post flock holds is
 * rewritten here; one a platform holds gets an edit or a delete for the
 * worker in `request`, and a new time the way the Calendar writes one.
 * `added` carries the posts of platforms ticked on the edit.
 */
export async function applyEdit(jobId: string, steps: EditStep[], added: TargetPlan[]): Promise<void> {
	assertDeviceNamed();
	const targets = pb.collection('upload_targets');
	const asked = { requestedAt: new Date().toISOString(), by: deviceName() };
	for (const step of steps) {
		switch (step.kind) {
			case 'update':
			case 'note':
				await targets.update(step.id, step.patch);
				break;
			case 'ask':
				await targets.update(step.id, {
					...(step.request ? { request: { ...step.request, ...asked } } : {}),
					...(step.at ? { scheduled_at: step.at } : {})
				});
				break;
			case 'add': {
				const plan = added.find((t) => t.platform === step.platform);
				if (!plan) break;
				await targets.create({
					job: jobId,
					platform: plan.platform,
					account: plan.account,
					title: plan.title,
					description: plan.description,
					options: plan.options,
					scheduled_at: toInstant(plan.date, plan.time),
					status: 'pending'
				});
				break;
			}
			case 'replace':
			case 'remove':
				if (step.by === 'page') await targets.delete(step.id);
				else await targets.update(step.id, { request: { kind: 'delete', ...asked } });
				break;
		}
	}
}

/**
 * An upload's pictures replaced by an edit: a file sets one, null takes it
 * away (the platform then picks a frame).
 */
export async function updateJobImages(
	jobId: string,
	images: Partial<Record<'thumbnail' | 'cover' | 'facebook_cover' | 'tiktok_cover', File | null>>
): Promise<void> {
	assertDeviceNamed();
	if (Object.keys(images).length === 0) return;
	await pb.collection('upload_jobs').update(jobId, images);
}

/** The posts projects are made of (projectrows.ts): everything from a month before projects began, and whatever was put into one. */
export async function loadProjectTargets(): Promise<ProjectTarget[]> {
	type Row = {
		id: string;
		job: string;
		platform: PlatformId;
		scheduled_at: string;
		status: string;
		expand?: { job?: { brand?: string; title?: string; product?: string; submission?: string } };
	};
	const rows = await pb.collection('upload_targets').getFullList<Row>({
		filter: pb.filter("scheduled_at >= {:since} || job.submission != ''", { since: new Date(2026, 10, 22) }),
		expand: 'job',
		fields: 'id,job,platform,scheduled_at,status,expand.job.brand,expand.job.title,expand.job.product,expand.job.submission'
	});
	return rows.map((row) => ({
		id: row.id,
		job: row.job,
		platform: row.platform,
		scheduled_at: row.scheduled_at,
		status: row.status,
		brand: row.expand?.job?.brand ?? '',
		title: row.expand?.job?.title ?? '',
		product: row.expand?.job?.product ?? '',
		submission: row.expand?.job?.submission ?? ''
	}));
}

/** A submission's post as SubmissionCard shows it. */
export interface SubmissionPostText {
	/** As projectrows.ts' Places writes it. */
	key: string;
	platform: PlatformId;
	/** The upload, '' for a post made by hand. */
	job: string;
	title: string;
	text: string;
	at: number;
	status: string;
	url: string;
}

/** What a submission's posts say, by their keys, in the keys' order; one no longer stored is left out. */
export async function loadSubmissionContent(keys: string[]): Promise<SubmissionPostText[]> {
	const ids = keys.filter((k) => k.startsWith('t:')).map((k) => k.slice(2));
	const hand = keys.filter((k) => k.startsWith('p:')).map((k) => ({ key: k, platform: k.split(':')[1], id: k.split(':').slice(2).join(':') }));
	const [targets, posts, videos] = await Promise.all([
		ids.length > 0
			? pb.collection('upload_targets').getFullList<UploadTarget>({
					filter: ids.map((id) => pb.filter('id = {:id}', { id })).join(' || '),
					fields: 'id,job,platform,title,description,scheduled_at,status,remote_url'
				})
			: [],
		Promise.all(
			hand
				.filter((h) => h.platform !== 'youtube')
				.map((h) =>
					pb.collection('post_stats').getFullList<{ platform: PlatformId; post_id: string; caption?: string; permalink?: string; published_at: string }>({
						filter: pb.filter('platform = {:platform} && post_id = {:id}', h),
						fields: 'platform,post_id,caption,permalink,published_at'
					})
				)
		),
		Promise.all(
			hand
				.filter((h) => h.platform === 'youtube')
				.map((h) =>
					pb.collection('video_stats').getFullList<{ video_id: string; title?: string; published_at: string; data?: { snippet?: { title?: string; description?: string } } }>({
						filter: pb.filter('video_id = {:id}', h),
						fields: 'video_id,published_at,data.snippet.title,data.snippet.description'
					})
				)
		)
	]);
	const found = new Map<string, SubmissionPostText>();
	for (const t of targets) {
		found.set(targetKey(t.id), {
			key: targetKey(t.id),
			platform: t.platform,
			job: t.job,
			title: t.title,
			text: t.description,
			at: Date.parse(t.scheduled_at),
			status: t.status,
			url: t.remote_url ?? ''
		});
	}
	for (const p of posts.flat()) {
		const key = `p:${p.platform}:${p.post_id}`;
		found.set(key, { key, platform: p.platform, job: '', title: '', text: p.caption ?? '', at: Date.parse(p.published_at), status: 'published', url: p.permalink ?? '' });
	}
	for (const v of videos.flat()) {
		const key = `p:youtube:${v.video_id}`;
		found.set(key, {
			key,
			platform: 'youtube',
			job: '',
			title: v.data?.snippet?.title ?? '',
			text: v.data?.snippet?.description ?? '',
			at: Date.parse(v.published_at),
			status: 'published',
			url: `https://www.youtube.com/watch?v=${v.video_id}`
		});
	}
	return keys.flatMap((key) => found.get(key) ?? []);
}

/** An id for a submission of its own. */
export const newSubmissionId = () => newId().replace(/-/g, '').slice(0, 15);

/** A submission that so far was one upload alone goes by that upload's id: written on it, so everything that reads `submission` finds both. */
async function openSubmission(id: string): Promise<void> {
	const own = await pb
		.collection('upload_jobs')
		.getOne<{ id: string; submission?: string }>(id, { fields: 'id,submission' })
		.catch((err) => {
			// Not an upload's id: one made up for the submission.
			if ((err as { status?: number })?.status === 404) return null;
			throw err;
		});
	if (own && !own.submission) await pb.collection('upload_jobs').update(id, { submission: id });
}

/** The stored places, changed and written back; a failed read writes nothing. */
async function changePlaces(change: (places: Places) => void): Promise<void> {
	const places = readPlaces(await readSetting(PLACES_KEY));
	const before = JSON.stringify(places);
	change(places);
	if (JSON.stringify(places) !== before) await setSetting(PLACES_KEY, { places });
}

export interface ProjectMove {
	brand: string;
	/** The project's name. */
	project: string;
	/** One of its submissions, or 'new'. */
	submission: string;
	/** Uploads that go whole, with their posts' `upload_targets` ids. */
	jobs: { job: string; targets: string[] }[];
	/** Single posts, by projectrows.ts' keys, with when they went out. */
	posts: { key: string; at: number }[];
	/** What is moved, for the Log. */
	title: string;
}

/**
 * Puts uploads and single posts into a project's submission. Only flock's own
 * bookkeeping: nothing on a platform changes. An upload carries it itself; a
 * post on its own is kept in `project_places`. Returns the submission's id.
 */
export async function moveToProject(move: ProjectMove): Promise<string> {
	assertDeviceNamed();
	const project = move.project.trim();
	if (!project) throw new Error('Enter the project name.');
	const fresh = move.submission === 'new';
	const submission = fresh ? newSubmissionId() : move.submission;
	if (!fresh) await openSubmission(submission);
	for (const { job } of move.jobs) await pb.collection('upload_jobs').update(job, { product: project, submission });
	const whole = new Set(move.jobs.flatMap((j) => j.targets.map(targetKey)));
	await changePlaces((places) => {
		for (const key of whole) delete places[key];
		for (const { key, at } of move.posts) places[key] = { brand: move.brand, project, submission, at };
	});
	logAction(
		'upload',
		'Moved to a project',
		`${move.title}: to “${project}”, ${fresh ? 'a new submission' : 'an existing submission'}${move.posts.length > 0 ? ` (${move.posts.length} single ${move.posts.length === 1 ? 'post' : 'posts'})` : ''}`,
		{ job: move.jobs[0]?.job }
	);
	return submission;
}

/** A project's new name on the posts put into it one by one; its uploads get theirs through `updateJobProduct`. */
export async function renamePlaces(submissions: string[], name: string): Promise<void> {
	assertDeviceNamed();
	await changePlaces((places) => {
		for (const [key, place] of Object.entries(places)) {
			if (submissions.includes(place.submission)) places[key] = { ...place, project: name };
		}
	});
}

/** An upload's project name; '' takes it off. */
export async function updateJobProduct(jobId: string, product: string): Promise<void> {
	assertDeviceNamed();
	await pb.collection('upload_jobs').update(jobId, { product });
}

export async function loadProjectImage(row: ProjectRow, field: 'thumbnail' | 'cover', name: string): Promise<File | null> {
	const stored = row[field];
	if (!stored) return null;
	const res = await fetch(pb.files.getURL(row, stored));
	if (!res.ok) return null;
	const blob = await res.blob();
	const own = name || stored;
	const ext = own.split('.').pop()?.toLowerCase() ?? '';
	return new File([blob], own, { type: blob.type || IMAGE_TYPE_BY_EXT[ext] || '' });
}

export async function deleteJob(id: string): Promise<void> {
	assertDeviceNamed();
	// upload_targets cascade-delete with the job.
	await pb.collection('upload_jobs').delete(id);
	logAction('upload', 'Deleted a stored upload', id, { job: id });
}

/**
 * Moves one already-committed release to a new instant. Used by the Calendar's
 * edit mode; the wizard never calls this, since nothing is written there until
 * the upload is confirmed.
 */
export async function rescheduleTarget(id: string, scheduledAt: string): Promise<void> {
	await rescheduleTargets([{ id, scheduledAt }]);
}

/**
 * Several posts at once — a whole upload dragged by its grip. Every one is
 * read afresh and checked before any is written, so a refusal leaves them
 * all where they were.
 */
export async function rescheduleTargets(moves: { id: string; scheduledAt: string }[]): Promise<void> {
	assertDeviceNamed();
	// Read afresh and checked again (reschedule.ts): the page may be minutes
	// old, and a post the worker took up since must not change under it.
	const rows = await Promise.all(moves.map((move) => pb.collection('upload_targets').getOne<UploadTarget>(move.id)));
	moves.forEach((move, i) => {
		const refused = lockReason(rows[i]) || landReason(rows[i], new Date(move.scheduledAt));
		if (refused) throw new MoveRefused(moves.length > 1 ? `${PLATFORMS[rows[i].platform]?.label ?? rows[i].platform}: ${refused}` : refused);
	});
	for (const [i, move] of moves.entries()) {
		const before = rows[i];
		await pb.collection('upload_targets').update(move.id, { scheduled_at: move.scheduledAt });
		const told = before.status === 'scheduled' ? ` (the worker tells ${PLATFORMS[before.platform]?.label ?? before.platform})` : '';
		logAction(
			'calendar',
			`Rescheduled ${before.platform}`,
			`${new Date(before.scheduled_at).toLocaleString()} → ${new Date(move.scheduledAt).toLocaleString()}${told}`,
			{ job: before.job }
		);
	}
}

/**
 * Releases posts at once, or deletes them (postactions.ts) — one post or a
 * whole upload's box, from the Calendar. Every one is read afresh and checked
 * before any is touched, so a refusal leaves them all as they were. A post a
 * platform holds is the worker's to do, asked through `request`; the rest
 * change here. Logged per post with its text, since a deleted one is gone.
 */
export async function actOnPosts(action: PostAction, ids: string[]): Promise<void> {
	assertDeviceNamed();
	const rows = await Promise.all(ids.map((id) => pb.collection('upload_targets').getOne<UploadTarget>(id)));
	const refused = groupRefusal(action, rows);
	if (refused) throw new MoveRefused(refused);
	const now = new Date().toISOString();
	for (const row of rows) {
		const plan = actionPlan(action, row);
		const byWorker = 'by' in plan && plan.by === 'worker';
		const name = PLATFORMS[row.platform]?.label ?? row.platform;
		if (byWorker) {
			await pb.collection('upload_targets').update(row.id, { request: { kind: action, requestedAt: now, by: deviceName() } });
		} else if (action === 'delete') {
			await pb.collection('upload_targets').delete(row.id);
		} else if (row.status === 'failed') {
			await pb.collection('upload_targets').update(row.id, { status: 'pending', scheduled_at: now, error: '', handle: null });
		} else {
			await pb.collection('upload_targets').update(row.id, { scheduled_at: now });
		}
		const text = (row.title || row.description || '(no text)').replace(/\s+/g, ' ').slice(0, 120);
		const worker = byWorker ? ` (the worker ${action === 'release' ? 'puts it out' : 'deletes it'} on ${name})` : '';
		logAction(
			'calendar',
			action === 'release' ? `Released ${row.platform} now` : `Deleted ${row.platform}`,
			`${text} — was due ${new Date(row.scheduled_at).toLocaleString()}${worker}`,
			{ job: row.job }
		);
	}
}

/**
 * Sends a failed post again: back to `pending`, its error and the old
 * attempt's handle cleared, so the worker takes it up like a new one — at
 * its slot while that is still ahead, at once after (retryWhen). Read afresh
 * first and refused unless it still failed and the platform has no link for
 * it (canRetry): a post the platform has is never sent twice. Logged against
 * the upload, with what it failed with.
 */
export async function retryTarget(id: string): Promise<void> {
	assertDeviceNamed();
	const before = await pb.collection('upload_targets').getOne<UploadTarget>(id);
	if (!canRetry(before)) {
		throw new Error(
			before.remote_url ? 'The platform has this post already; not sending it again.' : 'This post has not failed, or not any more.'
		);
	}
	await pb.collection('upload_targets').update(id, { status: 'pending', error: '', handle: null });
	const when = retryWhen(before.scheduled_at, new Date());
	logAction(
		'upload',
		`Retried ${PLATFORMS[before.platform as PlatformId]?.label ?? before.platform}`,
		`${before.title || 'Untitled'}: goes out ${when ? `at ${when.toLocaleString()}` : 'now'}. ` +
			`It had failed with: ${firstLine(before.error || '') || 'no error given'}`,
		{ job: before.job }
	);
}

/**
 * Puts a reel posted on the platform by hand in the place of the one flock
 * uploaded (replacepost.ts): the upload's post takes the new reel's link,
 * the new reel's id goes on the replaced list (so the stats passes never
 * write the old one again), and the old reel stays in the submission as a
 * deleted post with its last numbers. Logged against the upload with both links.
 */
export async function replaceReel(o: {
	job: string;
	platform: ReelPlatform;
	title: string;
	oldUrl: string;
	oldPostId: string;
	oldAt: number;
	oldViews: number | null;
	newPostId: string;
	newUrl: string;
	newAt: number;
}): Promise<void> {
	assertDeviceNamed();
	const targets = await pb.collection('upload_targets').getFullList<UploadTarget>({
		filter: pb.filter('job = {:job} && platform = {:platform}', { job: o.job, platform: o.platform })
	});
	const target = targets.find((t) => t.remote_url === o.oldUrl) ?? (targets.length === 1 ? targets[0] : undefined);
	if (!target) throw new Error('The upload no longer has that post.');
	if (target.remote_url !== o.oldUrl) throw new Error('The upload’s post changed since Stats read it. Refresh and try again.');
	const at = new Date().toISOString();
	if (o.oldPostId) {
		const stored = readReplaced((await findSetting(REPLACED_KEY))?.value);
		await setSetting(REPLACED_KEY, withReplaced(stored, o.platform, o.oldPostId, o.newPostId, at));
	}
	if (o.oldPostId) {
		// The old reel's link leaves the upload with this, so its place is written down first.
		const job = await pb.collection('upload_jobs').getOne<UploadJob>(o.job);
		await changePlaces((places) => {
			const own = places[targetKey(target.id)];
			places[handKey({ platform: o.platform, id: o.oldPostId })] = {
				brand: job.brand ?? '',
				project: own?.project ?? job.product ?? '',
				submission: own?.submission ?? (job.submission || job.id),
				at: o.oldAt
			};
		});
	}
	await pb.collection('upload_targets').update(target.id, { remote_url: o.newUrl });
	logAction('upload', replaceAction(o.platform), replaceDetail(o), { job: o.job });
}

/**
 * Moves a confirmed upload to another brand (brandmove.ts): the job takes
 * the brand at once, and each post that should go out as another account
 * gets a `move` the worker carries out — deleting what the old account has
 * first, where there is something. Everything is read afresh, so the plan
 * is the rows as they are now, and logged against the upload, post by post.
 * A post already going out as the brand's account has any older request on
 * it cleared, so moving back cancels a move the worker has not got to.
 */
export async function requestBrandMove(jobId: string, brandId: string): Promise<MoveStep[]> {
	assertDeviceNamed();
	const [job, targets, brands, accounts] = await Promise.all([
		pb.collection('upload_jobs').getOne<UploadJob>(jobId),
		pb.collection('upload_targets').getFullList<UploadTarget>({ filter: pb.filter('job = {:job}', { job: jobId }) }),
		listBrands(),
		loadAccounts()
	]);
	const brand = brands.find((b) => b.id === brandId);
	if (!brand) throw new Error('That brand is gone.');
	const steps = planMove(targets, brand, accounts, brands.length, new Date());
	// Worth doing when a post moves, a waiting move is cancelled, or every
	// post is that brand's already and only the job's label is wrong.
	const relabel = job.brand !== brand.id && steps.every((step) => step.kind === 'none');
	if (!canMove(steps) && !targets.some((t) => readMove(t.move)) && !relabel) {
		throw new Error(`Nothing here can be moved to ${brand.name}.`);
	}

	const asked = { brand: brand.id, brandName: brand.name, requestedAt: new Date().toISOString(), by: deviceName() };
	for (const step of steps) {
		const target = targets.find((t) => t.id === step.target);
		if (MOVING.includes(step.kind)) {
			const move: MoveRequest = { ...asked, to: step.to, toName: step.toName, from: step.from };
			await pb.collection('upload_targets').update(step.target, { move });
		} else if (target?.move) {
			await pb.collection('upload_targets').update(step.target, { move: null });
		}
	}
	await pb.collection('upload_jobs').update(jobId, { brand: brand.id, brand_name: brand.name });

	logAction(
		'upload',
		`Moved to ${brand.name}`,
		`${job.title || job.video_name || 'Untitled'} (was ${job.brand_name || 'no brand'}): ` +
			steps.map((step) => `${PLATFORMS[step.platform]?.label ?? step.platform} — ${step.words}`).join(' '),
		{ job: jobId }
	);
	return steps;
}

/* ------------------------------------------------------------------ */
/* Format tests (formattest.ts)                                         */
/* ------------------------------------------------------------------ */

export async function loadFormatTests(): Promise<FormatTest[]> {
	const rows = await pb.collection('format_tests').getFullList<Record<string, unknown>>({ sort: 'created' });
	return rows.map(readFormatTest);
}

/** The tests as they change, in any browser. Returns the unsubscribe. */
export function subscribeFormatTests(onChange: () => void): () => void {
	const sub = pb.collection('format_tests').subscribe('*', onChange);
	sub.catch(() => {});
	return () => void sub.then((unsubscribe) => unsubscribe()).catch(() => {});
}

export async function createFormatTest(input: { brand: string; brandName: string; name: string; description: string; colour: string }): Promise<FormatTest> {
	assertDeviceNamed();
	const row = await pb.collection('format_tests').create<Record<string, unknown>>({
		brand: input.brand,
		name: input.name.trim(),
		description: input.description.trim(),
		colour: input.colour,
		status: 'active',
		created_by: deviceName()
	});
	logAction('settings', 'Made a format test', `${input.name.trim()} (${input.brandName})${input.description.trim() ? ` — ${input.description.trim()}` : ''}`);
	return readFormatTest(row);
}

/** Renames a test, or changes what it says or its colour; logged with what moved. */
export async function updateFormatTest(before: FormatTest, patch: { name: string; description: string; colour: string }): Promise<FormatTest> {
	assertDeviceNamed();
	const next = { name: patch.name.trim(), description: patch.description.trim(), colour: patch.colour };
	const row = await pb.collection('format_tests').update<Record<string, unknown>>(before.id, next);
	const lines: string[] = [];
	if (before.name !== next.name) lines.push(`name "${before.name}" → "${next.name}"`);
	if (before.description !== next.description) lines.push(`description "${before.description}" → "${next.description}"`);
	if (before.colour !== next.colour) lines.push(`colour ${before.colour} → ${next.colour}`);
	if (lines.length) logAction('settings', 'Changed a format test', `${next.name}: ${lines.join('; ')}`);
	return readFormatTest(row);
}

/**
 * Writes what was learned. On its own first, because a PocketBase without the
 * field drops it without a word: then nothing else may change either.
 */
async function writeConclusion(test: FormatTest, text: string): Promise<Record<string, unknown>> {
	const problem = conclusionProblem(text);
	if (problem) throw new Error(problem);
	const row = await pb.collection('format_tests').update<Record<string, unknown>>(test.id, { conclusion: text.trim() });
	if (typeof row.conclusion !== 'string') throw new Error('PocketBase has no field for the conclusion yet: run "pnpm setup-pb" once.');
	return row;
}

/** Completes a test with what was learned: no more videos join it, and its Standard stops at that moment. */
export async function completeFormatTest(test: FormatTest, conclusion: string): Promise<FormatTest> {
	assertDeviceNamed();
	await writeConclusion(test, conclusion);
	const row = await pb
		.collection('format_tests')
		.update<Record<string, unknown>>(test.id, { status: 'completed', completed_at: new Date().toISOString() });
	logAction('settings', 'Completed a format test', `${test.name} — ${conclusion.trim()}`);
	return readFormatTest(row);
}

/** Changes what was learned, on a completed test. */
export async function updateFormatConclusion(test: FormatTest, conclusion: string): Promise<FormatTest> {
	assertDeviceNamed();
	const row = await writeConclusion(test, conclusion);
	if (conclusion.trim() !== test.conclusion) logAction('settings', "Changed a format test's conclusion", `${test.name} — ${conclusion.trim()}`);
	return readFormatTest(row);
}

/** Opens a completed test again. Its conclusion stays, to start from the next time it is completed. */
export async function reopenFormatTest(test: FormatTest): Promise<FormatTest> {
	assertDeviceNamed();
	const row = await pb.collection('format_tests').update<Record<string, unknown>>(test.id, { status: 'active', completed_at: '' });
	logAction('settings', 'Reopened a format test', test.name);
	return readFormatTest(row);
}

/** Deletes a test: its uploads leave it first, then the row goes. */
export async function deleteFormatTest(test: FormatTest): Promise<void> {
	assertDeviceNamed();
	const jobs = await pb
		.collection('upload_jobs')
		.getFullList<{ id: string }>({ filter: pb.filter('format_test = {:id}', { id: test.id }), fields: 'id' });
	for (const job of jobs) await pb.collection('upload_jobs').update(job.id, { format_test: '' });
	await pb.collection('format_tests').delete(test.id);
	logAction('settings', 'Deleted a format test', `${test.name}${jobs.length ? ` (${jobs.length} ${jobs.length === 1 ? 'upload' : 'uploads'} left it)` : ''}`);
}

/** Puts uploads into a test, or ('' ) takes them out; logged once per upload against it. */
export async function setJobsFormatTest(jobIds: string[], test: FormatTest | null, label: string, was: FormatTest | null = null): Promise<void> {
	assertDeviceNamed();
	for (const id of jobIds) {
		await pb.collection('upload_jobs').update(id, { format_test: test?.id ?? '' });
		if (test) logAction('upload', 'Added to a format test', `${label} → ${test.name}`, { job: id });
		else logAction('upload', 'Taken out of a format test', `${label}${was ? ` ← ${was.name}` : ''}`, { job: id });
	}
}
