import {
	DASH_TARGET_FIELDS,
	getSetting,
	getStatsStatus,
	loadFollowerStates,
	DASH_REEL_FIELDS,
	toDashboardReel,
	toDashboardVideo,
	toDashTarget,
	VIDEO_FIELDS,
	type DashboardReel,
	type DashboardVideo
} from '../repo';
import { keepLarge, keptLarge } from '../pagecache';
import { ownReel, ownVideo, reelFilter, uploadFilter, videoFilter, type BrandAccounts } from '../brandfilters';
import type { DashTarget } from '../dashboard';
import type { Look } from '../newest';
import type { StatsStatus } from '../types';
import type { FollowerState } from '../followers';
import type { ReadRun } from '../hourviews';
import { accounts } from './accounts.svelte';
import { brands } from './brands.svelte';
import { NewestFirst } from './newest.svelte';
import { storageUsage } from './storageusage.svelte';

/** The Instagram stats pass's heartbeat (worker/igstats.mjs). */
export interface IgStatsStatus {
	polledAt?: string;
	/** `runs`: the stretches an account was read without a break (hourviews.ts); the same in the other two. */
	accounts?: Record<string, { polledAt?: string; posts?: number; error?: string; runs?: ReadRun[] }>;
}

/** The Facebook stats pass's heartbeat (worker/fbstats.mjs); `views` says why a Page's views are not read. */
export interface FbStatsStatus {
	polledAt?: string;
	pages?: Record<string, { name?: string; polledAt?: string; posts?: number; error?: string; views?: string; runs?: ReadRun[] }>;
}

/**
 * The TikTok stats pass's heartbeat (worker/ttstats.mjs), by open id:
 * `missing` names the scopes the account's sign-in lacks, `counts` what
 * user/info said.
 */
export interface TtStatsStatus {
	polledAt?: string;
	accounts?: Record<
		string,
		{
			username?: string;
			polledAt?: string;
			posts?: number;
			error?: string;
			missing?: string[];
			counts?: { followers: number | null; likes: number | null; videos: number | null } | null;
			runs?: ReadRun[];
		}
	>;
}

type Target = DashTarget & { brand: string };

/** What is not any one brand's: the passes' heartbeats and the accounts' follower records. */
interface Rest {
	status: StatsStatus | null;
	igStatus: IgStatsStatus | null;
	fbStatus: FbStatsStatus | null;
	ttStatus: TtStatsStatus | null;
	followers: FollowerState[];
}

const REST_KEY = 'numbers-rest';
/** Realtime keeps these current; they are read again only after so long. */
const REST_EVERY_MS = 60_000;
/** An upload's slot can be this long before its video came out: a slow transfer, a retry. */
const UPLOAD_LEAD_MS = 24 * 3_600_000;

function accountsOf(brand: string): BrandAccounts {
	return {
		youtube: accounts.forBrand('youtube', brand),
		instagram: accounts.forBrand('instagram', brand),
		facebook: accounts.forBrand('facebook', brand),
		tiktok: accounts.forBrand('tiktok', brand)
	};
}

/**
 * The numbers: every brand's videos, reels and uploads, for Stats, the
 * Dashboard and whatever else counts them. Read newest first and kept
 * between visits by stores/newest.svelte.ts; a page says which brands it
 * shows with `want` and keeps them current through realtime while it is open.
 */
class DashData {
	#source = new NewestFirst('numbers', () => this.#readRest(), ['dashboard', 'calendar', 'jestr-partner', 'jestr-flock']);
	#videos = this.#source.stream<DashboardVideo>({
		name: 'videos',
		collection: 'video_stats',
		fields: VIDEO_FIELDS,
		sort: 'published_at',
		filter: (brand) => videoFilter(accountsOf(brand), brands.multiple),
		belongs: (row, brand) => ownVideo(row, accountsOf(brand), brands.multiple),
		map: (raw) => toDashboardVideo(raw as Parameters<typeof toDashboardVideo>[0])
	});
	#reels = this.#source.stream<DashboardReel>({
		name: 'reels',
		collection: 'post_stats',
		fields: DASH_REEL_FIELDS,
		sort: 'published_at',
		filter: (brand) => reelFilter(accountsOf(brand), brands.multiple),
		belongs: (row, brand) => ownReel(row, accountsOf(brand), brands.multiple),
		map: toDashboardReel
	});
	#targets = this.#source.stream<Target>({
		name: 'targets',
		collection: 'upload_targets',
		fields: DASH_TARGET_FIELDS,
		expand: 'job',
		sort: 'scheduled_at',
		lead: UPLOAD_LEAD_MS,
		filter: (brand) => uploadFilter(brand, brands.multiple),
		belongs: (row, brand) => !brands.multiple || row.brand === brand,
		// A project renamed or an upload moved changes the job alone.
		changed: (since) => `updated >= '${since}' || job.updated >= '${since}'`,
		changes: ['upload_targets', 'upload_jobs'],
		map: (raw) => toDashTarget(raw as Parameters<typeof toDashTarget>[0])
	});

	status = $state.raw<StatsStatus | null>(null);
	igStatus = $state.raw<IgStatsStatus | null>(null);
	fbStatus = $state.raw<FbStatsStatus | null>(null);
	ttStatus = $state.raw<TtStatsStatus | null>(null);
	/** Every account's follower record (followers.ts). */
	followers = $state.raw<FollowerState[]>([]);
	#restAt = 0;

	get videos(): DashboardVideo[] {
		return this.#videos.list;
	}
	get reels(): DashboardReel[] {
		return this.#reels.list;
	}
	get targets(): Target[] {
		return this.#targets.list;
	}
	get loading(): boolean {
		return this.#source.loading;
	}
	get error(): string {
		return this.#source.error;
	}

	/** The brands a page shows, `[]` when it leaves; `since`: how far back it needs them before the older rows. */
	want(page: string, ids: string[], since?: number): Promise<void> {
		return this.#source.want(page, ids, { since });
	}
	refresh(): Promise<void> {
		return this.#source.refresh();
	}
	/** From here on every one of the brands' days is in; before it a day may have gaps. */
	edge = (ids: string[]): number => this.#source.edge(ids);
	/** Whether everything from `at` on is in. */
	reached = (ids: string[], at: number): boolean => this.#source.reached(ids, at);
	whole = (ids: string[]): boolean => this.#source.whole(ids);
	current = (ids: string[]): boolean => this.#source.current(ids);
	look = (brand: string, at: number, now: number): Look => this.#source.look(brand, at, now);
	lookBack = (ids: string[], at: number, now: number): Look => this.#source.lookBack(ids, at, now);
	outdated = (ids: string[], now: number): boolean => this.#source.outdated(ids, now);
	readAt = (ids: string[]): number => this.#source.readAt(ids);

	/** Puts the numbers away for the next visit. */
	keep() {
		this.#source.keep();
		if (this.#restAt === 0) return;
		const { status, igStatus, fbStatus, ttStatus, followers } = this;
		void keepLarge(REST_KEY, { status, igStatus, fbStatus, ttStatus, followers } satisfies Rest, this.#restAt);
	}

	async #readRest() {
		if (this.#restAt === 0) {
			const kept = await keptLarge<Rest>(REST_KEY);
			if (kept && this.#restAt === 0) Object.assign(this, kept.value);
		}
		if (Date.now() - this.#restAt < REST_EVERY_MS) return;
		const at = Date.now();
		// Each answers a failed read with nothing: what is held stays then.
		const followers = loadFollowerStates().then((rows) => void (this.followers = rows.length ? rows : this.followers));
		void Promise.all([
			getStatsStatus().then((s) => void (this.status = s ?? this.status), () => {}),
			getSetting<IgStatsStatus | null>('instagram_stats_status', null).then((s) => void (this.igStatus = s ?? this.igStatus)),
			getSetting<FbStatsStatus | null>('facebook_stats_status', null).then((s) => void (this.fbStatus = s ?? this.fbStatus)),
			getSetting<TtStatsStatus | null>('tiktok_stats_status', null).then((s) => void (this.ttStatus = s ?? this.ttStatus)),
			storageUsage.load(),
			followers
		]).then(() => (this.#restAt = at));
		// Every row shows its followers; how the last reads went can come after.
		await followers;
	}

	/** A record realtime sent: replaced in place, added when new, dropped when deleted. */
	putVideo(record: unknown, action: string) {
		this.#source.put('videos', record as Record<string, unknown>, action);
	}

	putReel(record: unknown, action: string) {
		this.#source.put('reels', record as Record<string, unknown>, action);
	}

	/** An account's follower record as realtime sent it, in place of the one held. */
	putFollowers(state: FollowerState) {
		const same = (s: FollowerState) => s.platform === state.platform && s.account === state.account;
		this.followers = this.followers.some(same)
			? this.followers.map((s) => (same(s) ? state : s))
			: [...this.followers, state];
	}

	/** An upload's project as just renamed here, until it is read again. */
	renameProject(job: string, product: string) {
		this.#source.patch(this.#targets, (t) => (t.job === job ? { ...t, product } : t));
	}

	/** Uploads were made, changed or deleted. */
	refreshTargets(): Promise<void> {
		return this.#source.changed('targets');
	}
}

export const dashData = new DashData();
