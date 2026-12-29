import {
	getSetting,
	getStatsStatus,
	loadDashboardReels,
	loadDashboardVideos,
	loadDashTargets,
	loadFollowerStates,
	type DashboardReel,
	type DashboardVideo
} from '../repo';
import { keepLarge, keptLarge } from '../pagecache';
import type { DashTarget } from '../dashboard';
import type { StatsStatus } from '../types';
import type { FollowerState } from '../followers';
import type { ReadRun } from '../hourviews';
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

/**
 * What the dashboard reads, kept between openings and, in this browser,
 * between visits (pagecache.ts): it opens on the last numbers at once and
 * reads fresh ones straight away (Dashboard.svelte, which also keeps them
 * current through realtime while open, and says how old they are until
 * then). Nothing is read while it is closed.
 *
 * Every field is replaced whole, never changed in place, so none is a deep
 * proxy: the samples run to megabytes, and the cache takes them as they are.
 */
const CACHE_KEY = 'dashboard';
/** An open page puts its numbers away this often, and whenever it is left. */
const KEEP_EVERY_MS = 10 * 60_000;

interface DashSnapshot {
	videos: DashboardVideo[];
	reels: DashboardReel[];
	targets: (DashTarget & { brand: string })[];
	status: StatsStatus | null;
	igStatus: IgStatsStatus | null;
	fbStatus: FbStatsStatus | null;
	ttStatus: TtStatsStatus | null;
	followers: FollowerState[];
}

class DashData {
	videos = $state.raw<DashboardVideo[]>([]);
	reels = $state.raw<DashboardReel[]>([]);
	targets = $state.raw<(DashTarget & { brand: string })[]>([]);
	status = $state.raw<StatsStatus | null>(null);
	igStatus = $state.raw<IgStatsStatus | null>(null);
	fbStatus = $state.raw<FbStatsStatus | null>(null);
	ttStatus = $state.raw<TtStatsStatus | null>(null);
	/** Every account's follower record (followers.ts). */
	followers = $state.raw<FollowerState[]>([]);
	/** There are numbers to show, fresh or from the last visit. */
	loaded = $state(false);
	/** When what is shown was read, in ms; 0 with nothing yet. */
	readAt = $state(0);
	loading = $state(false);
	error = $state('');

	#running: Promise<void> | null = null;
	#restoring: Promise<void> | null = null;
	#keptAt = 0;

	/** One read at a time; asking again meanwhile waits for the one running. */
	refresh(): Promise<void> {
		this.#restoring ??= this.#restore();
		this.#running ??= this.#read().finally(() => (this.#running = null));
		return this.#running;
	}

	/** The last visit's numbers, unless the read was quicker. */
	async #restore() {
		const kept = await keptLarge<DashSnapshot>(CACHE_KEY);
		if (!kept || this.readAt > 0) return;
		this.#show(kept.value, kept.at);
		this.#keptAt = kept.at;
	}

	#show(s: DashSnapshot, at: number) {
		this.videos = s.videos;
		this.reels = s.reels;
		this.targets = s.targets;
		this.status = s.status;
		this.igStatus = s.igStatus;
		this.fbStatus = s.fbStatus;
		this.ttStatus = s.ttStatus;
		this.followers = s.followers;
		this.readAt = at;
		this.loaded = true;
	}

	/** Puts the numbers away for the next visit, when they are newer than those kept by `every`. */
	keep(every = 0) {
		if (!this.readAt || this.readAt - this.#keptAt <= every) return;
		this.#keptAt = this.readAt;
		const { videos, reels, targets, status, igStatus, fbStatus, ttStatus, followers } = this;
		void keepLarge(CACHE_KEY, { videos, reels, targets, status, igStatus, fbStatus, ttStatus, followers } satisfies DashSnapshot, this.readAt);
	}

	async #read() {
		const at = Date.now();
		this.loading = true;
		try {
			const [videos, reels, targets, status, igStatus, fbStatus, ttStatus, followers] = await Promise.all([
				loadDashboardVideos(),
				loadDashboardReels(),
				loadDashTargets(),
				getStatsStatus().catch(() => null),
				getSetting<IgStatsStatus | null>('instagram_stats_status', null).catch(() => null),
				getSetting<FbStatsStatus | null>('facebook_stats_status', null).catch(() => null),
				getSetting<TtStatsStatus | null>('tiktok_stats_status', null).catch(() => null),
				loadFollowerStates(),
				storageUsage.load()
			]);
			// All but the videos and the uploads answer a failed read with nothing: what is held stays then.
			this.#show(
				{
					videos,
					reels: reels.length ? reels : this.reels,
					targets,
					status: status ?? this.status,
					igStatus: igStatus ?? this.igStatus,
					fbStatus: fbStatus ?? this.fbStatus,
					ttStatus: ttStatus ?? this.ttStatus,
					followers: followers.length ? followers : this.followers
				},
				at
			);
			this.keep(KEEP_EVERY_MS);
			this.error = '';
		} catch (err) {
			this.error = err instanceof Error ? err.message : String(err);
		} finally {
			this.loaded = true;
			this.loading = false;
		}
	}

	/** A row realtime sent: replaced in place, added when new, dropped when deleted. */
	putVideo(video: DashboardVideo, action: string) {
		this.videos = upsert(this.videos, video, action);
	}

	putReel(reel: DashboardReel, action: string) {
		this.reels = upsert(this.reels, reel, action);
	}

	/** An account's follower record as realtime sent it, in place of the one held. */
	putFollowers(state: FollowerState) {
		const same = (s: FollowerState) => s.platform === state.platform && s.account === state.account;
		this.followers = this.followers.some(same)
			? this.followers.map((s) => (same(s) ? state : s))
			: [...this.followers, state];
	}

	async refreshTargets() {
		this.targets = await loadDashTargets().catch(() => this.targets);
	}
}

function upsert<T extends { id: string }>(list: T[], row: T, action: string): T[] {
	if (action === 'delete') return list.filter((x) => x.id !== row.id);
	return list.some((x) => x.id === row.id) ? list.map((x) => (x.id === row.id ? row : x)) : [...list, row];
}

export const dashData = new DashData();
