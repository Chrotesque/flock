<script lang="ts">
	import { jestrOn as jestrEnabled } from '$lib/extensions';
	import { onMount, tick, untrack } from 'svelte';
	import { base } from '$app/paths';
	import { pushState } from '$app/navigation';
	import { page } from '$app/state';
	import PlatformIcon from './PlatformIcon.svelte';
	import TikTokSignin from './TikTokSignin.svelte';
	import { canRead } from '$lib/tiktoksignin';
	import { footNote } from '$lib/dashfoot';
	import DashFilter from './DashFilter.svelte';
	import ViewsCurve from './ViewsCurve.svelte';
	import RenameDialog from './RenameDialog.svelte';
	import RowMenu, { type MenuItem } from './RowMenu.svelte';
	import CoverDialog from './CoverDialog.svelte';
	import CommentDialog from './CommentDialog.svelte';
	import ProductDialog from './ProductDialog.svelte';
	import CommentIcon from './CommentIcon.svelte';
	import { commentKeys } from '$lib/videocomments';
	import { videoComments } from '$lib/stores/videocomments.svelte';
	import ReplaceDialog from './ReplaceDialog.svelte';
	import { replacingPost } from '$lib/replacepost';
	import BrandMonths from './BrandMonths.svelte';
	import NasPlayer from './NasPlayer.svelte';
	import { brands } from '$lib/stores/brands.svelte';
	import { accounts } from '$lib/stores/accounts.svelte';
	import { dashData } from '$lib/stores/dashdata.svelte';
	import OutdatedTab from './OutdatedTab.svelte';
	import type { Brand } from '$lib/types';
	import { extensionCovers, extensionSeveralBrands, extensionVideoActions, extensionVideoNotes, type ActedVideo, type VideoAction } from '$lib/extensions';
	import { general } from '$lib/stores/general.svelte';
	import { jestrCampaigns } from '$lib/stores/jestrcampaigns.svelte';
	import { hiddenVideos } from '$lib/stores/hiddenvideos.svelte';
	import { titleRequests } from '$lib/stores/titlerequests.svelte';
	import { phone } from '$lib/stores/phone.svelte';
	import { productLabel, uploadsNamed } from '$lib/product';
	import { portal } from '$lib/portal';
	import { flaggedPosts, isCampaign, type CampaignPosts } from '$lib/jestrcampaign';
	import { markAway, uploadsWithHidden } from '$lib/hiddenvideos';
	import { filterNode, handKey, ordinal, projectNodes, type PostLine, type ProjectNode, type SubmissionNode } from '$lib/projectrows';
	import { projectPlaces } from '$lib/stores/projectplaces.svelte';
	import type { MovablePost } from '$lib/moveposts';
	import MoveDialog from './MoveDialog.svelte';
	import { gonePosts } from '$lib/stores/goneposts.svelte';
	import { formatTests } from '$lib/stores/formattests.svelte';
	import { EDIT_ICON, REFRESH_ICON } from '$lib/toolicons';
	import FormatTestOverview from './FormatTestOverview.svelte';
	import { colourHex, membership, type TestLink } from '$lib/formattest';
	import { newestByPost, renameChoices, renameNotes, type RenameChoice } from '$lib/retitle';
	import { videoChanges } from '$lib/stores/videochanges.svelte';
	import { changeWord, changeNotes, PRIVATE_TIMES, privacyOffers, timeShort, timeWords, type VideoChange } from '$lib/videochanges';
	import type { ChangeAsk } from '$lib/repo';
	import { accountLabel, postAllowance } from '$lib/accounts';
	import { sizeWords } from '$lib/trialreel';
	import { storageUsage } from '$lib/stores/storageusage.svelte';
	import { LEVEL_WORDS, limitLevel, lineLevel, shortError, worstLevel, type StatusLevel } from '$lib/dashstatus';
	import {
		creditedFollowers,
		engagedOf,
		followerSource,
		stateOf,
		youtubeSkipRate,
		type FollowerGain,
		type FollowerState
	} from '$lib/followers';
	import { onTikTokAccount, tiktokRef, tiktokReportOf, tiktokStateOf } from '$lib/tiktokaccount';
	import {
		COLUMNS,
		RATIO_LINES,
		gridTemplate,
		phoneOff,
		phoneTemplate,
		ratioColumns,
		ratioOff,
		ratioTemplate,
		shownColumns,
		type ColumnId,
		type ListSize
	} from '$lib/dashcolumns';
	import {
		MIN_VIEWS,
		engagedRate,
		engagementsOf,
		isSplitKey,
		percentWords,
		platformValue,
		rateOf,
		rateWords,
		readRatioPlatforms,
		slotPlatforms,
		standing,
		toggleRatioPlatform,
		usualOf,
		viewFilter,
		vsUsual,
		type RateKind,
		type Standing,
		type Usual
	} from '$lib/ratioview';
	import { PLATFORMS, isPlatformId } from '$lib/platforms';
	import {
		deleteJob,
		listJobs,
		listTargets,
		loadVideoStat,
		requestStatsRefresh,
		subscribeReels,
		subscribeStats,
		subscribeTargets,
		toDashboardVideo
	} from '$lib/repo';
	import { UPLOADS_A_DAY, quotaToday, refreshState, resetsIn, shareWords, stopLines, stopToday, type QuotaRow } from '$lib/youtubequota';
	import { formatBytes, formatDuration, makeTime, shortCount } from '$lib/format';
	import SortMenu from './SortMenu.svelte';
	import Modal from './Modal.svelte';
	import StatBoxCard from './StatBoxCard.svelte';
	import VideoFile from './VideoFile.svelte';
	import VideoHistory from './VideoHistory.svelte';
	import { statBoxes } from '$lib/stores/statboxes.svelte';
	import { users } from '$lib/stores/users.svelte';
	import {
		boxMinWidth,
		boxName,
		boxSummary,
		creatorWords,
		isFlockBox,
		layoutFor,
		moveBox,
		placeBox,
		placedBoxes,
		unplaceBox,
		type StatBox
	} from '$lib/statbox';
	import { matchesTitle, searchWords, titleParts } from '$lib/titlesearch';
	import { KIND_LABELS } from '$lib/videokind';
	import { TREND, changeWords } from '$lib/trend';
	import { ownWords } from '$lib/owncomments';
	import { reelFacts, youtubeFacts, type FactGroup } from '$lib/videofacts';
	import { releaseStamp, type ReadRun } from '$lib/hourviews';
	import type { PlatformId, UploadJob, UploadTarget, VideoStats } from '$lib/types';
	import {
		ALL_PLATFORMS,
		PLATFORM_COLOURS,
		PLATFORM_RATE_KEYS,
		STAT_PLATFORMS,
		curve,
		isPlatformRateKey,
		filterCounts,
		inView,
		isCombined,
		isStatPlatform,
		judgeAll,
		joinSubmissions,
		linkKey,
		postsOn,
		youtubeId,
		peerGroups,
		inTimeframe,
		timeframeWords,
		overallOf,
		readFilter,
		sortRows,
		storedFilter,
		sumOf,
		visibilityOf,
		type Counter,
		type Curve,
		type DashFilter as Filter,
		type Judgement,
		type Overall,
		type PlatformRateKey,
		type Post,
		type Release,
		type SortKey,
		pooledSkipRate,
		SKIP_PLATFORMS,
		skipPosts,
		skipRateOf,
		sortWords,
		type StatPlatform
	} from '$lib/releases';

	/**
	 * The dashboard: every video and the numbers around them, opened over
	 * the content area (/stats). One element says what is looked at
	 * (platforms — all of them is the combined view — kinds and visibility);
	 * the period numbers and the list of every video follow it. Each video
	 * carries its curve from release and how it stands against the usual for
	 * its kind. The brand in view picks the channel, the Instagram account, the
	 * TikTok account and the Facebook Page, one of each — never added up across channels
	 * (YouTube's rule). The
	 * arithmetic is releases.ts; the data `dashData`, kept between openings.
	 */

	brands.load();
	accounts.load();

	/* ---- per-browser choices ---- */

	const FILTER_KEY = 'flock.dashboard.filter';
	const SORT_KEY = 'flock.dashboard.sort';
	const SORT_REVERSED_KEY = 'flock.dashboard.sortReversed';
	const SORT_PLATFORM_KEY = 'flock.dashboard.sortPlatform';
	const RATIO_KEY = 'flock.dashboard.ratioView';
	const RATIO_PLATFORMS_KEY = 'flock.dashboard.ratioPlatforms';

	function readPref(key: string): string | null {
		try {
			return localStorage.getItem(key);
		} catch {
			return null;
		}
	}

	function writePref(key: string, value: string) {
		try {
			localStorage.setItem(key, value);
		} catch {
			// Private window or blocked storage: the choice lasts the visit.
		}
	}

	function parsed(raw: string | null): unknown {
		try {
			return raw ? JSON.parse(raw) : null;
		} catch {
			return null;
		}
	}

	/** Sorted by only in Ratio View, whose headers they are. */
	const RATIO_SORTS: SortKey[] = ['likeVsUsual', 'commentVsUsual', 'skipVsUsual', ...PLATFORM_RATE_KEYS];
	const SORTS: SortKey[] = ['date', 'views', 'likes', 'comments', 'followers', 'skip', 'usual', 'engagedRate', ...RATIO_SORTS];
	let filter = $state<Filter>(readFilter(parsed(readPref(FILTER_KEY))));
	let sort = $state<SortKey>(SORTS.find((s) => s === readPref(SORT_KEY)) ?? 'date');
	$effect(() => writePref(FILTER_KEY, JSON.stringify(storedFilter(filter))));
	// A second click on the column sorted by turns it round (worst first).
	let reversed = $state(readPref(SORT_REVERSED_KEY) === '1');
	// The one platform whose numbers the column sorts by, picked on its header; null is all of them.
	let sortPlatform = $state<StatPlatform | null>(STAT_PLATFORMS.find((p) => p === readPref(SORT_PLATFORM_KEY)) ?? null);
	$effect(() => writePref(SORT_KEY, sort));
	$effect(() => writePref(SORT_PLATFORM_KEY, sortPlatform ?? ''));
	$effect(() => writePref(SORT_REVERSED_KEY, reversed ? '1' : '0'));

	/* Ratio View (ratioview.ts): every platform side by side, each with its
	 * own views and its likes and comments against them — no sums in the rows.
	 * While it is on, the filter's platforms are not in effect: `view` is the
	 * filter as every number on the page applies it. A phone has none: its
	 * switch is not there, and a choice kept in this browser waits until the
	 * window is wider again. */
	let ratioChosen = $state(readPref(RATIO_KEY) === '1');
	const ratioView = $derived(ratioChosen && !phone.current);
	// The platforms it shows, picked beside its switch: every one to begin with.
	let ratioPlatforms = $state<StatPlatform[]>(readRatioPlatforms(parsed(readPref(RATIO_PLATFORMS_KEY))));
	$effect(() => writePref(RATIO_KEY, ratioChosen ? '1' : '0'));
	$effect(() => writePref(RATIO_PLATFORMS_KEY, JSON.stringify(ratioPlatforms)));
	const view = $derived(viewFilter(filter, ratioView, ratioPlatforms));

	function toggleRatioView() {
		ratioChosen = !ratioChosen;
		// Its headers' sorts go with it, so the list goes back to newest first.
		if (!ratioChosen && RATIO_SORTS.includes(sort)) {
			sort = 'date';
			reversed = false;
		}
	}

	/** A platform added to Ratio View or taken out; a sort by one taken out goes back to newest first. */
	function pickRatioPlatform(p: StatPlatform) {
		ratioPlatforms = toggleRatioPlatform(ratioPlatforms, p);
		if (isPlatformRateKey(sort) && !ratioPlatforms.some((x) => sort.endsWith(`:${x}`))) {
			sort = 'date';
			reversed = false;
		}
	}

	/* ---- the data ---- */

	let now = $state(Date.now());
	const followerStates = $derived(dashData.followers);
	const postTime = (iso: string) => Date.parse(String(iso ?? '').replace(' ', 'T'));
	// Each post with the followers it brought: credited by the worker for
	// YouTube, Instagram and TikTok, Facebook's own count for a reel (followers.ts).
	// A YouTube video also gets its skip rate from YouTube Analytics' engaged views.
	const videos = $derived(
		dashData.videos.map((v) => ({
			...v,
			followers: creditedFollowers(stateOf(followerStates, 'youtube', v.channelId), v.video_id, postTime(v.published_at)),
			skipRate: youtubeSkipRate(engagedOf(followerStates, v.video_id), v.views),
			pulled: videoChanges.pulled.has(v.video_id)
		}))
	);
	const reels = $derived(
		dashData.reels.map((r) =>
			r.platform === 'instagram' || r.platform === 'tiktok'
				? { ...r, followers: creditedFollowers(stateOf(followerStates, r.platform, r.account), r.post_id, postTime(r.published_at)) }
				: r
		)
	);
	const igReels = $derived(reels.filter((r) => r.platform === 'instagram'));
	const fbReels = $derived(reels.filter((r) => r.platform === 'facebook'));
	const ttVideos = $derived(reels.filter((r) => r.platform === 'tiktok'));
	const status = $derived(dashData.status);
	const igStatus = $derived(dashData.igStatus);
	const fbStatus = $derived(dashData.fbStatus);
	const ttStatus = $derived(dashData.ttStatus);
	const loading = $derived(dashData.loading);
	const error = $derived(dashData.error);
	/* Opened on the last visit's numbers, or its reads failing: they are
	 * dimmed, and a tab at the top says from when they are. Fresh ones come in
	 * newest first (stores/newest.svelte.ts), and each day's light up as they do. */
	const outdated = $derived.by(() => dashData.outdated(shownBrands, now));

	/* The counters as they stood when the dashboard was opened (or Refresh was
	 * pressed), so a row that moves since shows by how much. Taken once this
	 * opening's first read is in, not from the numbers kept from last time. */
	type Counters = Record<Counter, number | null>;
	let baseline = $state<Record<string, Counters>>({});
	let based = false;
	const baseKey = (post: Post) => `${post.platform}:${post.record}`;
	type Counted = { views: number | null; likes: number | null; comments: number | null; followers?: number | null };
	const countersOf = (row: Counted): Counters => ({
		views: row.views,
		likes: row.likes,
		comments: row.comments,
		followers: row.followers ?? null
	});

	/** From the brands in view, whose rows were just read: another's may still be the last visit's. */
	function rebase(reset: boolean) {
		const read: Record<string, Counters> = {};
		for (const set of sets) {
			for (const v of set.videos) read[`youtube:${v.id}`] = countersOf(v);
			for (const r of [...set.reels, ...set.fbReels, ...set.ttVideos]) read[`${r.platform}:${r.id}`] = countersOf(r);
		}
		baseline = reset ? read : { ...read, ...baseline };
		based = true;
	}

	/** A row first seen now has nothing to be measured against yet. */
	function baseIfNew(key: string, row: Counted) {
		if (based && !baseline[key]) baseline = { ...baseline, [key]: countersOf(row) };
	}

	async function load(reset = false) {
		now = Date.now();
		await dashData.refresh();
		if (dashData.current(shownBrands)) rebase(reset);
		now = Date.now();
	}

	// The brands in view are read first, back to the filter's first day before anything older.
	$effect(() => {
		const ids = shownBrands;
		const since = Date.now() - filter.days * 24 * 3_600_000;
		void dashData.want('stats', ids, since).then(() => untrack(() => dashData.current(ids) && rebase(false)));
	});

	/* Refresh. Once the day's units stop YouTube's automatic reads (the stats
	 * budget), it also asks the worker to read every channel now. The button
	 * shows how far the day is (youtubequota.ts `refreshState`): a ring filling
	 * up to that stop, yellow after it, red and dead once a press would read
	 * nothing either. */
	let refreshing = $state(false);
	const refreshLook = $derived(refreshState(status, now));
	const refreshWords = $derived.by(() => {
		const quota = quotaToday(status, now);
		const n = (v: number | undefined) => (v ?? 0).toLocaleString();
		if (refreshLook.state === 'full') {
			const why = `YouTube is not read again today: ${n(quota?.units)} units are used. Resets in ${resetsIn(now)}`;
			return { label: `Refresh is off. ${why}`, title: why };
		}
		if (refreshLook.state === 'manual') {
			return {
				label: "Refresh: YouTube's automatic reads have stopped for today",
				title: `YouTube's automatic reads stopped at ${n(quota?.budget)} units. Press to read its numbers now, and reset the change markers`
			};
		}
		const used = refreshLook.progress === null ? '' : `. The ring: ${n(quota?.units)} of the ${n(quota?.budget)} units YouTube is read by itself with today`;
		return { label: 'Refresh', title: `Read everything again, and reset the change markers${used}` };
	});

	async function onRefresh() {
		if (stopToday(status, Date.now()) === 'auto') {
			refreshing = true;
			try {
				await requestStatsRefresh();
			} catch {
				// No device name, or PocketBase away: the page re-reads anyway.
			} finally {
				refreshing = false;
			}
		}
		await load(true);
	}

	let targetTimer: ReturnType<typeof setTimeout> | undefined;

	onMount(() => {
		const clock = setInterval(() => (now = Date.now()), 30_000);
		const timer = setInterval(() => void load(), 120_000);
		const onFocus = () => void load();
		window.addEventListener('focus', onFocus);
		// Left or put away: the numbers for the next visit.
		const onHide = () => document.visibilityState === 'hidden' && dashData.keep();
		document.addEventListener('visibilitychange', onHide);
		// The counters as the worker writes them.
		const stopStats = subscribeStats({
			onVideo: (row, action) => {
				const video = toDashboardVideo(row);
				dashData.putVideo(row, action);
				if (action !== 'delete') baseIfNew(`youtube:${video.id}`, video);
			},
			onStatus: (next) => (dashData.status = next),
			onFollowers: (state) => dashData.putFollowers(state)
		});
		void jestrCampaigns.load().catch(() => {});
		const stopMarks = jestrCampaigns.subscribe();
		void hiddenVideos.load().catch(() => {});
		const stopHidden = hiddenVideos.subscribe();
		void videoComments.load().catch(() => {});
		const stopComments = videoComments.subscribe();
		void gonePosts.load().catch(() => {});
		void projectPlaces.load().catch(() => {});
		const stopPlaces = projectPlaces.subscribe();
		const stopGone = gonePosts.subscribe();
		void formatTests.load();
		const stopTests = formatTests.subscribe();
		void statBoxes.load();
		const stopBoxes = statBoxes.subscribe();
		void titleRequests.load();
		const stopRenames = titleRequests.subscribe();
		void videoChanges.load();
		const stopChanges = videoChanges.subscribe();
		const stopReels = subscribeReels((reel, action, record) => {
			dashData.putReel(record, action);
			if (action !== 'delete') baseIfNew(`${reel.platform}:${reel.id}`, reel);
		});
		// Posts change in bursts (a confirm writes several): read them once it settles.
		const stopTargets = subscribeTargets(() => {
			clearTimeout(targetTimer);
			targetTimer = setTimeout(() => void dashData.refreshTargets(), 600);
		});
		return () => {
			clearInterval(clock);
			clearInterval(timer);
			clearTimeout(targetTimer);
			window.removeEventListener('focus', onFocus);
			document.removeEventListener('visibilitychange', onHide);
			dashData.keep();
			void dashData.want('stats', []);
			stopStats();
			stopMarks();
			stopHidden();
			stopComments();
			stopGone();
			stopPlaces();
			stopTests();
			stopBoxes();
			stopRenames();
			stopChanges();
			stopReels();
			stopTargets();
		};
	});

	/* ---- the brand in view: one channel, one Instagram account, one TikTok account, one Facebook Page ---- */

	const channel = $derived(accounts.for('youtube'));
	const igAccount = $derived(accounts.for('instagram'));
	const fbPage = $derived(accounts.for('facebook'));
	const ttAccount = $derived(accounts.for('tiktok'));
	// One brand and at most one account: nothing to choose between, so all of it.
	const loneYT = $derived(!channel && !brands.multiple && accounts.forPlatform('youtube').length <= 1);
	const loneIG = $derived(!igAccount && !brands.multiple && accounts.forPlatform('instagram').length <= 1);
	const loneFB = $derived(!fbPage && !brands.multiple && accounts.forPlatform('facebook').length <= 1);
	const loneTT = $derived(!ttAccount && !brands.multiple && accounts.forPlatform('tiktok').length <= 1);
	const myVideos = $derived(
		channel ? videos.filter((v) => v.channelId === channel.account_id) : loneYT ? videos : []
	);
	const myReels = $derived(igAccount ? igReels.filter((r) => r.account === igAccount.account_id) : loneIG ? igReels : []);
	const myFbReels = $derived(fbPage ? fbReels.filter((r) => r.account === fbPage.account_id) : loneFB ? fbReels : []);
	// By open id, or by handle where the numbers were read under another app key's (tiktokaccount.ts).
	const myTtVideos = $derived(
		ttAccount ? ttVideos.filter((r) => onTikTokAccount(r, ttAccount)) : loneTT ? ttVideos : []
	);
	// The follower records of the brand's accounts, chosen as its videos are.
	const myFollowers = $derived(
		(
			[
				['youtube', channel, loneYT],
				['instagram', igAccount, loneIG],
				['tiktok', ttAccount, loneTT],
				['facebook', fbPage, loneFB]
			] as const
		).flatMap(([p, account, lone]) =>
			account
				? [p === 'tiktok' ? tiktokStateOf(followerStates, account) : stateOf(followerStates, p, account.account_id)].filter(
						(s): s is FollowerState => Boolean(s)
					)
				: lone
					? followerStates.filter((s) => s.platform === p)
					: []
		)
	);
	const myTargets = $derived(
		brands.multiple ? dashData.targets.filter((t) => t.brand === brands.currentId) : dashData.targets
	);
	// With an extension that can (extensions.ts SeveralBrands), several brands
	// may be ticked in the selector; while they are, its groups (`scope`)
	// replace the one brand in view.
	const several = $derived(extensionSeveralBrands());
	/** Edit mode (onEditClick). */
	let editing = $state(false);
	$effect.pre(() => brands.enter('dashboard', { mode: several ? 'many' : 'one', tools: several?.Tool ? brandTools : undefined }));
	const scope = $derived(
		several && brands.several ? { label: several.label, groups: () => several.groups(brands.picked) } : undefined
	);
	const shownBrands = $derived((scope ? brands.picked : [brands.currentId]).filter(Boolean));
	const sets = $derived(
		scope
			? scope.groups().map((g) => {
					// By open id, or by handle, as for the brand in view (tiktokaccount.ts).
					const tt = g.tiktok ? tiktokRef(g.tiktok, accounts.list) : null;
					return {
						label: g.label,
						brand: g.brand,
						colour: g.colour,
						videos: g.channel ? videos.filter((v) => v.channelId === g.channel) : [],
						reels: g.instagram ? igReels.filter((r) => r.account === g.instagram) : [],
						fbReels: g.facebook ? fbReels.filter((r) => r.account === g.facebook) : [],
						ttVideos: tt ? ttVideos.filter((r) => onTikTokAccount(r, tt)) : [],
						posts: dashData.targets.filter((t) => t.brand === g.brand),
						followers: [
							stateOf(followerStates, 'youtube', g.channel ?? ''),
							stateOf(followerStates, 'instagram', g.instagram ?? ''),
							tt ? tiktokStateOf(followerStates, tt) : undefined,
							stateOf(followerStates, 'facebook', g.facebook ?? '')
						].filter((s): s is FollowerState => Boolean(s))
					};
				})
			: [
					{
						label: '',
						brand: brands.currentId,
						colour: undefined,
						videos: myVideos,
						reels: myReels,
						fbReels: myFbReels,
						ttVideos: myTtVideos,
						posts: myTargets,
						followers: myFollowers
					}
				]
	);
	const followersInView = $derived(sets.flatMap((set) => set.followers));
	const noChannel = $derived(!scope && accounts.loaded && !channel && !loneYT);

	// Each set's videos and reels pair only among themselves, and the hidden
	// ones (hiddenvideos.ts) only with each other.
	const uploads = $derived(
		sets.map((set) => {
			const mark = (r: Release) => (sets.length > 1 ? { ...r, group: set.label, tint: set.colour } : r);
			const { shown, away } = uploadsWithHidden(
				set.videos,
				set.reels,
				set.posts,
				set.fbReels,
				hiddenVideos.marks,
				set.ttVideos,
				gonePosts.posts
			);
			return { set, shown: shown.map(mark), away: away.map(mark) };
		})
	);
	// By submission: what the stat boxes, the usual and the filter's counts go by.
	const releases = $derived(
		uploads.flatMap(({ set, shown, away }) => [
			...joinSubmissions(shown, set.posts),
			...joinSubmissions(away, set.posts).map((r) => markAway(r, gonePosts.posts))
		])
	);
	// By project (projectrows.ts): what the list's rows are.
	const projects = $derived(
		uploads.map(({ set, shown, away }) => projectNodes(shown, away, set.posts, projectPlaces.places, gonePosts.posts, set.brand))
	);
	/* ---- format tests (formattest.ts) ---- */

	// The brand in view's alone: off for this profile, under a local scope
	// (several brands at once), on a phone, and without the collection.
	const testsOn = $derived(general.value.formatTests && formatTests.available && !scope && !phone.current);
	const brandTestList = $derived(formatTests.of(brands.currentId));
	const testLinks = $derived<TestLink[]>(
		myTargets.map((t) => ({ job: t.job, formatTest: t.formatTest ?? '', submission: t.submission ?? '', product: t.product ?? '' }))
	);
	const testOf = $derived(membership(testLinks));
	/** A row's running test, while the Dashboard shows them; null otherwise. */
	function rowTest(r: Release) {
		if (!testsOn || !general.value.showFormatTests) return null;
		const test = formatTests.byId(testOf(r));
		return test && test.status === 'active' && test.brand === brands.currentId ? test : null;
	}
	let testOverview = $state(false);
	const runningTests = $derived(brandTestList.filter((t) => t.status === 'active'));
	// Only running tests tint their rows: without one the switch has nothing to do.
	const testsShown = $derived(runningTests.length > 0 && general.value.showFormatTests);
	const testCounts = $derived(`${runningTests.length} running, ${brandTestList.length - runningTests.length} completed`);

	// The timeframe (the filter's days) is cut first, so the list follows it:
	// its rows and totals, the counts in the filter, and the peers "usual" is
	// the middle of. The stat boxes count the brand's every video by their own.
	// While the numbers arrive, a day is drawn once all of it is in (`edge`), and
	// what is counted over the whole timeframe waits for its first day (`counting`).
	const edge = $derived(dashData.edge(shownBrands));
	const spanStart = $derived(now - filter.days * 24 * 3_600_000);
	const counting = $derived(dashData.reached(shownBrands, spanStart));
	const spanned = $derived(releases.filter((r) => r.at >= edge && inTimeframe(r, filter, now)));
	const groups = $derived(counting ? peerGroups(spanned) : new Map<string, Post[]>());
	const spanLook = $derived(dashData.lookBack(shownBrands, spanStart, now));
	const boxLook = $derived(dashData.lookBack(shownBrands, -Infinity, now));
	/** A line is as old as the oldest post on it. */
	function lookOf(row: Row) {
		const at = Math.min(row.release.at, ...row.singles.map((post) => post.at));
		return dashData.look(brandOf(row.release), at, now);
	}
	const counts = $derived(filterCounts(spanned, view));
	// While editing, the videos hidden with the eye show too (faded), so one
	// can be shown again without the filter's Hidden; the totals and the Jestr
	// count still leave them out then (`onlyWhileEditing`), and the periods
	// read the filter itself.
	const inViewList = $derived(spanned.filter((r) => inView(r, editing ? { ...view, hidden: true } : view)));
	const onlyWhileEditing = (r: Release) => Boolean(r.hidden) && !filter.hidden;
	const combined = $derived(isCombined(view));
	const multi = $derived(view.platforms.length > 1);

	/* ---- the list ---- */

	interface Row {
		release: Release;
		/** Each platform in view's post, several of one added up. */
		posts: Post[];
		/** The same post by post. */
		singles: Post[];
		/** How it stands in its project; absent for a video hidden or gone, listed on its own. */
		place?: Place;
		views: number | null;
		likes: number | null;
		comments: number | null;
		delta: Record<Counter, number>;
		judgements: Judgement[];
		/** Every platform in view against usual at once (overallOf); `ratio` is its views over usual. */
		overall: Overall;
		ratio: number | null;
		curves: Curve[];
		/** The skip rate over the platforms in view that give one (skipRateOf). */
		skip: number | null;
		followers: number | null;
		/** Likes and comments together per view over the platforms in view, pooled by views (ratioview.ts). */
		engagedRate: number | null;
		/** Each rate against its platforms' usual, every platform together (vsUsual): what Ratio View's columns sort by. */
		vsUsual: Record<RateKind, number | null>;
		/** Each platform's own, by PlatformRateKey: Ratio View's per-platform sorts. */
		rates: Partial<Record<PlatformRateKey, number | null>>;
	}

	interface Place {
		node: ProjectNode;
		/** 0 for the project's own line, 1 and 2 under it. */
		level: 0 | 1 | 2;
		sub?: SubmissionNode;
		line?: PostLine;
		/** Lines under it, to fold. */
		kids: boolean;
	}

	/** The platforms a column's header offers: those in view with a video in the list, for Skipped the ones that give a rate. */
	const sortSlots = $derived(slotPlatforms(inViewList, view.platforms));
	function sortChoices(key: SortKey): StatPlatform[] {
		if (ratioView || !isSplitKey(key)) return [];
		const offered = key === 'skip' ? sortSlots.filter((p) => SKIP_PLATFORMS.includes(p)) : sortSlots;
		return offered.length > 1 ? offered : [];
	}
	// The picked platform as long as the column still offers it; otherwise all of them.
	const sortedOn = $derived(sortPlatform && sortChoices(sort).includes(sortPlatform) ? sortPlatform : null);

	/** How far one post's counter moved since the dashboard was opened; null when either end is unknown. */
	function postGain(post: Post, counter: Counter): number | null {
		const before = baseline[baseKey(post)]?.[counter];
		const after = post[counter];
		return before != null && after != null ? after - before : null;
	}

	function deltaOf(posts: Post[], counter: Counter): number {
		let sum = 0;
		for (const post of posts) sum += postGain(post, counter) ?? 0;
		return sum;
	}

	// Ratio View's usual: each platform's middle rate over the public videos in the
	// list with enough views — never a hidden one, as for the views' usual.
	const usuals = $derived.by(() => {
		const counted = counting ? inViewList.filter((r) => !r.hidden && (r.privacy === 'public' || r.pulled)) : [];
		return Object.fromEntries(
			STAT_PLATFORMS.map((p) => [p, usualOf(counted.flatMap((r) => postsOn(r, p)).filter((post) => !post.trial))])
		) as Record<StatPlatform, Usual>;
	});

	/* ---- the title search beside Total (titlesearch.ts) ---- */

	// Not kept: it narrows the list for a look, and goes with the page.
	// A video opened from the Dashboard comes with its title in the address.
	const sought = page.url.searchParams.get('find') ?? '';
	let titleQuery = $state(sought);
	let searchOpen = $state(sought !== '');
	let searchInput = $state<HTMLInputElement | null>(null);
	const words = $derived(searchWords(titleQuery));

	async function openSearch() {
		searchOpen = true;
		await tick();
		searchInput?.focus();
	}

	function clearSearch() {
		titleQuery = '';
		searchInput?.focus();
	}

	// Escape clears and closes it.
	function onSearchKey(event: KeyboardEvent) {
		if (event.key !== 'Escape') return;
		event.preventDefault();
		event.stopPropagation();
		titleQuery = '';
		searchOpen = false;
	}

	function onSearchBlur() {
		if (!titleQuery.trim()) {
			titleQuery = '';
			searchOpen = false;
		}
	}

	/** A project's name as shown, for a node or an upload; '' without one. */
	const nameOf = (row: Pick<Row, 'release' | 'place'>): string =>
		row.place ? productLabel(row.place.node.name) : (products.get(row.release.job) ?? '');

	/** A line's numbers. `members` are the submissions a project's is over, each held against its own kind's usual. */
	function rowOf(release: Release, place?: Place, members: Release[] = [release]): Row {
		const posts = view.platforms.map((p) => release.posts[p]).filter((p): p is Post => Boolean(p));
		const singles = view.platforms.flatMap((p) => postsOn(release, p));
		const peersOf = (post: Post, kind = release.kind) => groups.get(`${post.platform}:${kind}`) ?? [];
		const judgements = posts.map((post) =>
			judgeAll(
				members.flatMap((m) => postsOn(m, post.platform).map((one) => ({ post: one, peers: peersOf(one, m.kind) }))),
				now
			)
		);
		const overall = overallOf(judgements);
		return {
			release,
			place,
			posts,
			singles,
			views: sumOf(release, view.platforms, 'views'),
			likes: sumOf(release, view.platforms, 'likes'),
			comments: sumOf(release, view.platforms, 'comments'),
			followers: sumOf(release, view.platforms, 'followers'),
			engagedRate: engagedRate(posts),
			vsUsual: {
				likes: vsUsual(posts, usuals, 'likes'),
				comments: vsUsual(posts, usuals, 'comments'),
				skip: vsUsual(posts, usuals, 'skip')
			},
			rates: Object.fromEntries(
				STAT_PLATFORMS.flatMap((p) => {
					const post = release.posts[p];
					const j = judgements.find((x) => x.platform === p);
					return [
						[`reach:${p}`, j && j.views !== null && j.usual !== null && j.usual > 0 ? j.views / j.usual : null],
						[`likeRate:${p}`, post ? rateOf(post, 'likes') : null],
						[`commentRate:${p}`, post ? rateOf(post, 'comments') : null],
						[`skipRate:${p}`, post ? rateOf(post, 'skip') : null]
					];
				})
			),
			delta: {
				views: deltaOf(singles, 'views'),
				likes: deltaOf(singles, 'likes'),
				comments: deltaOf(singles, 'comments'),
				followers: deltaOf(singles, 'followers')
			},
			judgements,
			overall,
			ratio: overall.ratio,
			// Several submissions started at different times: their curves are on their own lines.
			curves: members.length > 1 ? [] : singles.map((post) => curve(post, peersOf(post), now)),
			skip: skipRateOf(release, view.platforms)
		};
	}

	const shownIn = $derived(editing ? { ...view, hidden: true } : view);

	// The projects in view: one of whose videos went out in the timeframe, with every submission it has.
	const nodesInView = $derived(
		projects.flatMap(({ nodes }) =>
			nodes.flatMap((node) => {
				if (!node.submissions.some((s) => s.live && s.release.at >= edge && inTimeframe(s.release, filter, now))) return [];
				const kept = filterNode(node, (r) => inView(r, shownIn));
				return kept ? [kept] : [];
			})
		)
	);
	const asideInView = $derived(
		projects
			.flatMap(({ aside }) => aside)
			.filter((r) => r.at >= edge && inTimeframe(r, filter, now) && inView(r, shownIn))
	);

	const linesOf = (sub: SubmissionNode) => sub.lines.filter((l) => view.platforms.includes(l.platform));

	/** The row of a project: its lone submission's as it always was, or every submission together. */
	function projectRow(node: ProjectNode): Row {
		const live = node.submissions.filter((s) => s.live);
		const lone = node.submissions.length === 1 ? node.submissions[0] : undefined;
		return rowOf(
			node.release,
			{ node, level: 0, sub: lone, kids: !lone || linesOf(lone).length > 0 },
			live.map((s) => s.release)
		);
	}

	// What the search leaves: a project by its name or any of its titles.
	const allRows = $derived([...nodesInView.map(projectRow), ...asideInView.map((r) => rowOf(r))]);
	const rows = $derived.by(() => {
		const list =
			words.length === 0
				? allRows
				: allRows.filter((row) =>
						(row.place ? row.place.node.submissions.map((s) => s.release) : [row.release]).some((r) =>
							matchesTitle(`${nameOf(row)} ${r.title}`, words)
						)
					);
		const key = sort;
		const platform = sortedOn;
		return sortRows(list, key, reversed, platform && isSplitKey(key) ? (row) => platformValue(row, key, platform) : undefined);
	});

	/* ---- folding: every project starts folded, until pressed ---- */

	let folded = $state<Record<string, boolean>>({});
	const isFolded = (row: Row) => folded[row.place!.node.key] ?? true;

	function toggleFold(row: Row) {
		folded = { ...folded, [row.place!.node.key]: !isFolded(row) };
	}

	/** Every line drawn: each project's, and under an open one its submissions and single posts, newest first. */
	const drawn = $derived(
		rows.flatMap((row) => {
			const place = row.place;
			if (!place?.kids || isFolded(row)) return [row];
			const { node } = place;
			const under = (sub: SubmissionNode, level: 1 | 2) =>
				linesOf(sub).map((line) => rowOf(line.release, { node, level, sub, line, kids: false }));
			if (place.sub) return [row, ...under(place.sub, 1)];
			return [
				row,
				...[...node.submissions]
					.reverse()
					.flatMap((sub) => [
						rowOf(sub.release, { node, level: 1, sub, kids: false }),
						...under(sub, 2)
					])
			];
		})
	);
	/** The videos, each once: a project's submissions, and what stands alone. */
	const videosOf = (row: Row): Release[] =>
		row.place && !row.place.sub ? row.place.node.submissions.filter((s) => s.live).map((s) => s.release) : [row.release];
	const isProject = (row: Row) => Boolean(row.place && row.place.level === 0 && !row.place.sub);

	/* ---- Jestr campaigns (jestrcampaign.ts): a column, and marks made in Edit mode, with the integration on ---- */

	const jestrOn = $derived(jestrEnabled());
	const flagged = $derived(flaggedPosts(dashData.targets));

	function campaignPosts(r: Release): CampaignPosts {
		const yt = r.posts.youtube;
		const ig = r.posts.instagram;
		return {
			youtube: yt ? { id: yt.id } : undefined,
			instagram: ig ? { id: ig.id, url: ig.url } : undefined
		};
	}

	// Apart from the rows, so a mark redraws a tick rather than every curve.
	const campaigns = $derived(
		new Set(
			[...allRows.flatMap(videosOf), ...drawn.map((row) => row.release)]
				.filter((r) => isCampaign(campaignPosts(r), jestrCampaigns.marks, flagged))
				.map((r) => r.key)
		)
	);
	// The list's count, without the videos shown only while editing.
	const editOnly = $derived(rows.filter((row) => onlyWhileEditing(row.release)).length);
	const counted = $derived(rows.length - editOnly);
	// What the list would count without the search: "3 of 58 videos".
	const unsearched = $derived(words.length === 0 ? counted : allRows.filter((row) => !onlyWhileEditing(row.release)).length);
	const campaignCount = $derived(
		rows.filter((row) => !onlyWhileEditing(row.release)).flatMap(videosOf).filter((r) => campaigns.has(r.key)).length
	);

	/* ---- the list's columns, as Settings → Dashboard arranges them (dashcolumns.ts) ---- */

	const columns = $derived(
		ratioView ? ratioColumns(general.value.dashboardColumns) : shownColumns(general.value.dashboardColumns, { jestr: jestrOn })
	);
	// Marked on the column's checkbox while editing; without the column (switched off, or Ratio View), from the row's menu.
	const marksJestr = $derived(jestrOn && columns.includes('jestr'));

	// Ratio View: a slot in every row for each platform any video in the list
	// is on — the skip rate's only for those that give one.
	const slots = $derived(slotPlatforms(inViewList, view.platforms));
	const skipSlots = $derived(slots.filter((p) => SKIP_PLATFORMS.includes(p)));
	const slotsOf = (col: ColumnId): StatPlatform[] => (col === 'skip' ? skipSlots : slots);
	const spanOf = (col: ColumnId) => Math.max(1, slotsOf(col).length);
	/**
	 * The line after a column (RATIO_LINES), as the template draws it: only
	 * where another column follows at that size, so never after the last.
	 */
	function lineOf(col: ColumnId): string | null {
		const next = columns[columns.indexOf(col) + 1];
		if (!RATIO_LINES.includes(col) || !next) return null;
		const off = (size: ListSize) => ratioOff(col, size) || ratioOff(next, size);
		return `bench${off('mid') ? ' midoff' : ''}${off('narrow') ? ' narrowoff' : ''}`;
	}
	const templateAt = (size: ListSize) =>
		ratioView
			? ratioTemplate(
					columns,
					{
						views: spanOf('views'),
						likes: spanOf('likes'),
						comments: spanOf('comments'),
						skip: spanOf('skip'),
						engaged: spanOf('engaged'),
						usual: spanOf('usual')
					},
					size
				)
			: gridTemplate(columns, size);
	const grids = $derived({
		wide: templateAt('wide'),
		mid: templateAt('mid'),
		narrow: templateAt('narrow'),
		// Never Ratio View's: a phone has none.
		phone: phoneTemplate(columns)
	});
	/** A cell's classes: its column, whether it is sized to its content, and whether the narrower lists or a phone leave it out. */
	/* The column under the pointer, lit from the header down, and the cell where
	   it crosses the hovered row lit a little more. In Ratio View a column is
	   one platform's cells under one metric. Written as a style rule rather
	   than a class on every cell, so a long list costs one rule. The thumbnail
	   and title are left out: the row's own highlight covers them. */
	let crossCol = $state<{ col: string; sub: number } | null>(null);

	function onListPointer(event: PointerEvent) {
		if (phone.current) return;
		const target = event.target as HTMLElement;
		const cell = target.closest<HTMLElement>('[class*="c-"]');
		const col = cell ? [...cell.classList].find((c) => c.startsWith('c-'))?.slice(2) : undefined;
		if (!cell || !col || col === 'thumb' || col === 'video' || !COLUMNS[col as ColumnId]) {
			if (crossCol) crossCol = null;
			return;
		}
		let sub = -1;
		if (ratioView && cell.classList.contains('pcells')) {
			const part = [...cell.children].find((child) => child.contains(target));
			sub = part ? [...cell.children].indexOf(part) : -1;
			if (sub < 0) {
				if (crossCol) crossCol = null;
				return;
			}
		}
		if (crossCol?.col !== col || crossCol.sub !== sub) crossCol = { col, sub };
	}

	const crossStyle = $derived.by(() => {
		if (!crossCol) return '';
		const cells = `.list .c-${crossCol.col}${crossCol.sub >= 0 ? ` > :nth-child(${crossCol.sub + 1})` : ''}`;
		const crossing = `.list .row:hover .c-${crossCol.col}${crossCol.sub >= 0 ? ` > :nth-child(${crossCol.sub + 1})` : ''}`;
		// A cell is shorter than its row, so the tint is a layer reaching past it
		// both ways, which each row clips at its own edges while a column is lit.
		// Solid colours (the user's): the column as the hovered row (#1e1a2b), the
		// crossing a shade lighter; under the text, over the row's own background.
		return `<style>.list .row { overflow-y: clip; isolation: isolate; } ${cells} { position: relative; } ${cells}::after { content: ''; position: absolute; inset: -60px -6px; z-index: -1; background: #1e1a2b; pointer-events: none; } ${crossing}::after { background: #2b253d; }</style>`;
	});

	function cellOf(col: ColumnId): string {
		if (ratioView) return `c-${col}${ratioOff(col, 'mid') ? ' midoff' : ''}${ratioOff(col, 'narrow') ? ' narrowoff' : ''}`;
		const def = COLUMNS[col];
		return `c-${col}${def.width === 'content' ? ' fit' : ''}${def.mid === null ? ' midoff' : ''}${def.narrow === null ? ' narrowoff' : ''}${phoneOff(col) ? ' phoneoff' : ''}`;
	}

	/* ---- on a phone (stores/phone.svelte.ts) ---- */

	// Each flock upload's product (the game), as the Calendar shows it: a
	// phone's row leads its title with it.
	const products = $derived(
		new Map(dashData.targets.filter((t) => t.product?.trim()).map((t) => [t.job, productLabel(t.product ?? '')]))
	);

	/** What a row is called: "Project - Title", a project of several by its name, a single video without one by its title. */
	function shownTitle(row: Row): string {
		const name = nameOf(row);
		if (isProject(row)) return name || row.release.title;
		return name && !row.place?.level ? `${name} - ${row.release.title}` : row.release.title;
	}

	/** The header's marks on a phone, in place of the words. */
	const HEAD_ICONS: Partial<Record<ColumnId | 'date', string>> = {
		date: 'M3 5.2A1.7 1.7 0 0 1 4.7 3.5h6.6A1.7 1.7 0 0 1 13 5.2v6.6a1.7 1.7 0 0 1-1.7 1.7H4.7A1.7 1.7 0 0 1 3 11.8ZM3 6.8h10M5.8 2.3v2.2M10.2 2.3v2.2',
		followers: 'M6.3 7.6a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8ZM1.8 13.4c.4-2.4 2.2-3.8 4.5-3.8s4.1 1.4 4.5 3.8M12.6 5.4v4M10.6 7.4h4',
		views: 'M1.6 8S4 3.8 8 3.8 14.4 8 14.4 8 12 12.2 8 12.2 1.6 8 1.6 8ZM8 10.1a2.1 2.1 0 1 0 0-4.2 2.1 2.1 0 0 0 0 4.2Z',
		likes: 'M5.2 7 7.6 2.3c.9 0 1.6.8 1.5 1.7L8.8 6h3.6a1.4 1.4 0 0 1 1.4 1.7l-1 4.6a1.4 1.4 0 0 1-1.4 1.1H5.2ZM5.2 7H2.6v6.4h2.6',
		comments: 'M2.5 4.2A1.7 1.7 0 0 1 4.2 2.5h7.6a1.7 1.7 0 0 1 1.7 1.7v5.2a1.7 1.7 0 0 1-1.7 1.7H7l-3 2.4v-2.4h0a1.7 1.7 0 0 1-1.5-1.7Z',
		skip: 'M2.8 3.6 8.4 8l-5.6 4.4ZM8.4 3.6 14 8l-5.6 4.4ZM14 3.4v9.2',
		engaged: 'M8 13.6S2.2 10.2 2.2 6.1A3 3 0 0 1 8 4.6a3 3 0 0 1 5.8 1.5c0 4.1-5.8 7.5-5.8 7.5Z'
	};

	// The list's header sticks to the top once scrolled past, and then draws a
	// line under itself. Ratio View in a window too narrow for it scrolls the
	// list sideways (`sideways`), and inside a scroll container nothing sticks
	// to the page: there the header is moved down by hand (`headShift`).
	let listEl = $state<HTMLElement | null>(null);
	let headEl = $state<HTMLElement | null>(null);
	let stuck = $state(false);
	let sideways = $state(false);
	let headShift = $state(0);

	$effect(() => {
		const list = listEl;
		const head = headEl;
		const scroller = list?.closest<HTMLElement>('main');
		if (!list || !head || !scroller) return;
		const place = () => {
			// The header is as wide as the columns, whatever the list shows of them.
			sideways = ratioView && !phone.current && head.offsetWidth > list.clientWidth + 1;
			const past = scroller.getBoundingClientRect().top - list.getBoundingClientRect().top;
			stuck = past > 1;
			headShift = sideways ? Math.max(0, Math.min(past - list.clientTop, list.clientHeight - head.offsetHeight)) : 0;
		};
		place();
		scroller.addEventListener('scroll', place, { passive: true });
		const sizes = new ResizeObserver(place);
		sizes.observe(list);
		sizes.observe(head);
		return () => {
			scroller.removeEventListener('scroll', place);
			sizes.disconnect();
		};
	});

	/**
	 * On a phone a row shows only the sums: a tap on one opens what each
	 * platform holds of it (`cell`), a tap anywhere else in the row opens the
	 * row. `at` is where the popup stands, from the tapped number's box.
	 */
	type CellCol = 'followers' | 'views' | 'likes' | 'comments' | 'skip' | 'engaged';
	const CELL_COLS: CellCol[] = ['followers', 'views', 'likes', 'comments', 'skip', 'engaged'];
	const CELL_WORDS: Record<CellCol, string> = {
		followers: 'Followers',
		views: 'Views',
		likes: 'Likes',
		comments: 'Comments',
		skip: 'Skipped',
		engaged: 'Engaged'
	};
	// The total row's key: no release key has brackets.
	const TOTAL = '(total)';
	const DELTAS: Record<Counter, 'dViews' | 'dLikes' | 'dComments' | 'dFollowers'> = {
		views: 'dViews',
		likes: 'dLikes',
		comments: 'dComments',
		followers: 'dFollowers'
	};
	let cell = $state<{ key: string; col: CellCol; at: Record<'top' | 'bottom' | 'left', string> } | null>(null);
	/** The popup's width: known before it is drawn, so it can be kept inside the screen. */
	const POP_WIDTH = 220;

	$effect(() => {
		if (!phone.current) {
			cell = null;
			return;
		}
		const list = listEl;
		const scroller = list?.closest<HTMLElement>('main');
		if (!list || !scroller) return;
		const onScroll = () => {
			cell = null;
		};
		// Before the row's own click, which would open the row. A tap that only
		// closed the popup does nothing else.
		const onTap = (event: MouseEvent) => {
			// Letting go after holding a row is no tap.
			if (Date.now() - heldAt < 600) {
				event.preventDefault();
				event.stopPropagation();
				return;
			}
			const target = (event.target as HTMLElement).closest<HTMLElement>('[data-col]');
			const key = target?.closest<HTMLElement>('[data-key]')?.dataset.key;
			const col = target?.dataset.col as CellCol | undefined;
			const onSum = Boolean(target && key && col && CELL_COLS.includes(col));
			if (!onSum && Date.now() - dismissedAt > 600) return;
			event.preventDefault();
			event.stopPropagation();
			if (onSum) openCell(target!, key!, col!);
		};
		scroller.addEventListener('scroll', onScroll, { passive: true });
		list.addEventListener('click', onTap, true);
		return () => {
			scroller.removeEventListener('scroll', onScroll);
			list.removeEventListener('click', onTap, true);
		};
	});

	/* ---- on a phone: holding a row opens its menu ---- */

	const HOLD_MS = 500;
	/** A finger that moved this far is scrolling. */
	const HOLD_SLOP = 10;
	/** When the finger that opened a menu was last seen down. */
	let heldAt = 0;

	$effect(() => {
		const list = listEl;
		if (!list || !phone.current) return;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let from = { x: 0, y: 0 };
		let held = false;
		const stop = () => clearTimeout(timer);
		const onDown = (event: PointerEvent) => {
			stop();
			held = false;
			const key = (event.target as HTMLElement).closest('button.row')?.closest<HTMLElement>('[data-key]')?.dataset.key;
			if (!key || !event.isPrimary || event.button !== 0) return;
			from = { x: event.clientX, y: event.clientY };
			timer = setTimeout(() => {
				held = openSheet(key);
				if (!held) return;
				heldAt = Date.now();
				navigator.vibrate?.(12);
			}, HOLD_MS);
		};
		const onMove = (event: PointerEvent) => {
			if (Math.hypot(event.clientX - from.x, event.clientY - from.y) > HOLD_SLOP) stop();
		};
		// Without this the phone would press whatever of the menu is under the finger by now.
		const onLift = (event: TouchEvent) => {
			stop();
			if (!held) return;
			held = false;
			heldAt = Date.now();
			if (event.cancelable) event.preventDefault();
		};
		list.addEventListener('pointerdown', onDown);
		list.addEventListener('pointermove', onMove);
		list.addEventListener('pointerup', stop);
		list.addEventListener('pointercancel', stop);
		list.addEventListener('touchend', onLift, { passive: false });
		return () => {
			stop();
			list.removeEventListener('pointerdown', onDown);
			list.removeEventListener('pointermove', onMove);
			list.removeEventListener('pointerup', stop);
			list.removeEventListener('pointercancel', stop);
			list.removeEventListener('touchend', onLift);
		};
	});

	function openCell(target: HTMLElement, key: string, col: CellCol) {
		if (cell?.key === key && cell.col === col) {
			cell = null;
			return;
		}
		const box = target.getBoundingClientRect();
		const below = box.bottom + 220 < innerHeight;
		cell = {
			key,
			col,
			at: {
				top: below ? `${box.bottom + 6}px` : '',
				bottom: below ? '' : `${innerHeight - box.top + 6}px`,
				// Its right edge under the number's, 8px inside the screen either way.
				left: `${Math.max(8, Math.min(box.right - POP_WIDTH, innerWidth - POP_WIDTH - 8))}px`
			}
		};
	}

	/* ---- the views' gain on hover: which platforms the new views came from ---- */

	let gain = $state<{ key: string; x: number; y: number } | null>(null);
	let gainW = $state(0);
	let gainH = $state(0);

	function onGainMove(event: PointerEvent, key: string) {
		if (phone.current || event.pointerType === 'touch') return;
		gain = { key, x: event.clientX, y: event.clientY };
	}

	const endGain = () => (gain = null);

	/** The views gained since opening, each platform's part of it. */
	const gainInfo = $derived.by(() => {
		if (!gain) return null;
		const row = gain.key === TOTAL ? null : drawn.find((r) => r.release.key === gain!.key);
		if (gain.key !== TOTAL && !row) return null;
		const change = row ? row.delta.views : totals.dViews;
		if (!change) return null;
		const posts = row ? row.singles : rows.filter((r) => !onlyWhileEditing(r.release)).flatMap((r) => r.singles);
		const lines = view.platforms
			.filter((p) => posts.some((post) => post.platform === p))
			.map((p) => {
				let sum = 0;
				let known = false;
				for (const post of posts) {
					if (post.platform !== p) continue;
					const g = postGain(post, 'views');
					if (g !== null) {
						sum += g;
						known = true;
					}
				}
				return { platform: p, change: known ? sum : null };
			});
		return { title: row ? shownTitle(row) : 'Every video in the list', change, lines };
	});

	/** Beside the pointer, turned to its left or above it near the screen's edges. */
	const gainAt = $derived.by(() => {
		if (!gain) return { left: 0, top: 0 };
		const w = gainW || 180;
		const h = gainH || 90;
		const left = gain.x + 14 + w > innerWidth - 8 ? gain.x - 14 - w : gain.x + 14;
		const top = gain.y + 18 + h > innerHeight - 8 ? gain.y - 10 - h : gain.y + 18;
		return { left: Math.max(8, left), top: Math.max(8, top) };
	});

	const signedGain = (n: number) => (n > 0 ? `+${whole.format(n)}` : n < 0 ? `−${whole.format(-n)}` : '0');

	// When a press last closed the popup: its click is not passed on to the row.
	let dismissedAt = 0;

	function onWindowPointer(event: PointerEvent) {
		const target = event.target as HTMLElement;
		if (statusPinned && !target.closest('.status')) statusPinned = false;
		if (picking && !target.closest('.boxpicker, .addbox')) picking = false;
		if (sortMenu && !target.closest('.sortmenu, [data-sorthead]')) {
			sortMenu = null;
			dismissedAt = Date.now();
		}
		if (cell && !target.closest('.cellpop, [data-col]')) {
			cell = null;
			dismissedAt = Date.now();
		}
	}

	// Escape closes the popup.
	function onWindowKey(event: KeyboardEvent) {
		if (event.key !== 'Escape' || !cell) return;
		event.preventDefault();
		cell = null;
	}

	/** The status popup kept open by a click, so the TikTok sign-in in it is easy to reach. */
	let statusPinned = $state(false);
	/** What YouTube's units went on, under its line in the popup: folded until asked for. */
	let costsOpen = $state(false);

	/** One platform's part of a sum, or of the total row's sum. */
	function cellPart(posts: Post[], col: CellCol, p: StatPlatform): string {
		const mine = posts.filter((post) => post.platform === p);
		if (col === 'skip') {
			const rate = pooledSkipRate(mine);
			return rate === null ? '—' : skipShown(rate);
		}
		if (col === 'engaged') return percent(engagedRate(mine));
		const known = mine.map((post) => post[col]).filter((n): n is number => n != null);
		return known.length === 0 ? '—' : whole.format(known.reduce((a, b) => a + b, 0));
	}

	/** What the open popup says: the column, its sum, and each platform's part. */
	const cellInfo = $derived.by(() => {
		if (!cell) return null;
		const col = cell.col;
		const counted = rows.filter((row) => !onlyWhileEditing(row.release));
		const row = cell.key === TOTAL ? null : drawn.find((r) => r.release.key === cell!.key);
		if (cell.key !== TOTAL && !row) return null;
		const posts = row
			? col === 'skip'
				? skipPosts(row.release, view.platforms)
				: row.posts
			: counted.flatMap((r) => (col === 'skip' ? skipPosts(r.release, view.platforms) : r.posts));
		const platforms = (col === 'skip' ? skipInView : view.platforms).filter((p) => posts.some((post) => post.platform === p));
		let sum: string;
		let change = 0;
		if (col === 'skip') {
			const rate = row ? row.skip : pooledSkip;
			sum = rate === null ? '—' : skipShown(rate);
		} else if (col === 'engaged') {
			sum = percent(row ? row.engagedRate : engagedTotal);
		} else {
			const value = row ? row[col] : totals[col];
			sum = value == null ? '—' : whole.format(value);
			change = row ? row.delta[col] : totals[DELTAS[col]];
		}
		return {
			label: CELL_WORDS[col],
			title: row ? shownTitle(row) : 'Every video in the list',
			sum,
			change,
			lines: platforms.map((p) => ({ platform: p, value: cellPart(posts, col, p) }))
		};
	});

	/* ---- followers (followers.ts) ---- */

	const FOLLOWER_WORDS: Record<StatPlatform, [string, string]> = {
		youtube: ['subscriber', 'subscribers'],
		instagram: ['follower', 'followers'],
		tiktok: ['follower', 'followers'],
		facebook: ['follower', 'followers']
	};
	const followerWord = (p: StatPlatform, n: number) => FOLLOWER_WORDS[p][Math.abs(n) === 1 ? 0 : 1];
	const signed = (n: number) => (n > 0 ? `+${whole.format(n)}` : n < 0 ? `−${whole.format(-n)}` : '0');
	const onDay = (iso: string) => new Date(postTime(iso)).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

	/** The accounts' counts now, for the column's tooltip. */
	const followerCounts = $derived(
		followersInView
			.filter((s) => view.platforms.includes(s.platform))
			.map((s) => `${s.name || PLATFORMS[s.platform].label} (${PLATFORMS[s.platform].label}) ${whole.format(s.count)} ${followerWord(s.platform, s.count)}`)
	);
	const followersAbout = $derived(
		`${view.platforms.includes('youtube') ? 'Followers and subscribers' : 'Followers'} each video brought. ` +
			'Facebook counts the follows from a reel itself, and YouTube Analytics the subscribers from a video (gained less lost, about two days late). ' +
			"Instagram and TikTok only say how many an account has, so flock credits each rise in that count to the videos gaining views at the moment — in proportion to those views, or to the newest video when none was — which is flock's estimate, not a platform figure; it also stands in for YouTube's newest days." +
			(followerCounts.length ? `\n\nNow: ${followerCounts.join(' · ')}` : '')
	);

	/** One video's followers in words, a line per platform. */
	function followersTitle(row: Row): string {
		return row.posts
			.map((post) => {
				const label = PLATFORMS[post.platform].label;
				const state = followersInView.find((s) => s.platform === post.platform);
				if (post.platform === 'facebook') {
					return post.followers === null
						? `${label}: not read yet (needs read_insights)`
						: `${label}: ${whole.format(post.followers)}, Facebook's own count of follows from this reel`;
				}
				if (post.platform === 'youtube' && state && post.followers !== null && followerSource(state, post.at) === 'analytics') {
					return `${label}: ${whole.format(post.followers)}, YouTube Analytics' count (gained less lost, through ${onDay(state.analyticsThrough)})`;
				}
				if (post.followers === null) {
					return state
						? `${label}: not known — it came out before flock began reading ${FOLLOWER_WORDS[post.platform][1]} on ${onDay(state.since)}`
						: `${label}: not read yet`;
				}
				const since = state && post.at < postTime(state.since) ? `, counted since ${onDay(state.since)}` : '';
				return `${label}: ${whole.format(post.followers)}, credited from when the count rose${since}`;
			})
			.join('\n');
	}

	/* ---- Edit mode ----
	 *
	 * The list opens read-only. Editing renames videos on the platforms
	 * (retitle.ts) — and with the integration marks Jestr campaigns — so, as
	 * in the Calendar, the button arms on the first press and only unlocks on
	 * a second within 2s.
	 */
	let editArmed = $state(false);
	let editTimer: ReturnType<typeof setTimeout> | undefined;

	function disarmEdit() {
		editArmed = false;
		clearTimeout(editTimer);
	}

	function onEditClick() {
		if (editing) {
			editing = false;
			renaming = null;
			covering = null;
			commenting = null;
			naming = null;
			lastHidden = null;
			disarmEdit();
			return;
		}
		if (editArmed) {
			disarmEdit();
			editing = true;
			return;
		}
		editArmed = true;
		clearTimeout(editTimer);
		editTimer = setTimeout(() => (editArmed = false), 2000);
	}

	/** The video being renamed, and what each of its platforms offers — taken when Rename was picked. */
	let renaming = $state<{ release: Release; choices: RenameChoice[] } | null>(null);
	const newestRenames = $derived(newestByPost(titleRequests.rows));

	function openRename(r: Release) {
		renaming = { release: r, choices: renameChoices(r, videos, reels) };
	}

	/* What a post that is out can be changed to (videochanges.ts), for a row or line with one post on the platform. */

	/** The video whose cover is being replaced. */
	let covering = $state<{ ask: ChangeAsk; record: string; upright: boolean; acted: ActedVideo } | null>(null);

	/** One asked for already: nothing to ask again until the worker answered. */
	const asked = (id: string, kind: VideoChange['kind']) => videoChanges.rows.some((c) => c.video_id === id && c.kind === kind && c.status === 'pending' && !c.due);

	function youtubeItems(row: Row): MenuItem[] {
		const r = row.release;
		const list = postsOn(r, 'youtube');
		// Several are changed one by one, each from its own line.
		const post = list.length === 1 ? list[0] : undefined;
		const video = post && videos.find((v) => v.id === post.record);
		if (!post || !video || r.gone) return [];
		const target = dashData.targets.find((t) => t.platform === 'youtube' && t.remote_url && youtubeId(t.remote_url) === post.id);
		// Released from the Calendar. The post stays `scheduled` in flock once YouTube has put it out.
		const held = video.privacy === 'private' && target?.status === 'scheduled' && postTime(target.scheduled_at) > now;
		const ask: ChangeAsk = { videoId: post.id, account: video.channelId ?? '', title: video.title || r.title, job: target?.job ?? '' };
		const items: MenuItem[] = [];
		if (!asked(post.id, 'cover')) {
			items.push({
				group: 'YouTube',
				label: 'Replace Cover',
				title: 'On YouTube: a later cover, the one from the upload or a new picture',
				act: () => {
					const acted = actedVideo(row);
					covering = {
						ask,
						record: post.record,
						upright: r.kind === 'short',
						// Only this video's own upload, where a submission has several.
						acted: { ...acted, uploads: ask.job ? [{ job: ask.job, product: '', titles: [ask.title] }] : [], posts: [{ platform: 'youtube', id: post.id }] }
					};
				}
			});
		}
		if (!held && !asked(post.id, 'privacy')) {
			for (const to of privacyOffers(video.privacy || 'public')) {
				items.push({
					group: 'YouTube',
					label: to === 'private' ? 'Make Private' : 'Make Public',
					// Back to public by itself only for one that was public.
					...(to === 'private' && video.privacy === 'public'
						? {
								choices: PRIVATE_TIMES.map((minutes) => ({
									label: timeShort(minutes),
									words: timeWords(minutes),
									title: minutes ? `Private for ${timeWords(minutes)}, then the worker makes it public again` : 'Private until you make it public',
									act: () => void askChange(() => videoChanges.setPrivacy(ask, 'private', minutes))
								}))
							}
						: { confirm: [`Make it ${to}? Press again`] }),
					title: to === 'private' ? 'Nobody can watch it on YouTube then; it stays in this list and counts on' : 'Anyone can watch it on YouTube then',
					act: () => void askChange(() => videoChanges.setPrivacy(ask, to))
				});
			}
		}
		return items;
	}

	/** Deleting, where the account's sign-in allows it (the worker asks Meta). */
	function instagramItems(row: Row): MenuItem[] {
		const r = row.release;
		const list = postsOn(r, 'instagram');
		const post = list.length === 1 ? list[0] : undefined;
		const reel = post && igReels.find((x) => x.post_id === post.id);
		if (!post || !reel || r.gone || asked(post.id, 'delete')) return [];
		if (accounts.forPlatform('instagram').find((a) => a.account_id === reel.account)?.details?.canDelete !== true) return [];
		const link = linkKey('instagram', post.url);
		const target = link ? dashData.targets.find((t) => t.platform === 'instagram' && linkKey('instagram', t.remote_url) === link) : undefined;
		const ask: ChangeAsk = { videoId: post.id, account: reel.account, title: r.title, job: target?.job ?? '' };
		return [
			{
				group: 'Instagram',
				label: 'Delete',
				confirm: ['Delete it for good? Press again', 'No way back. Press once more'],
				title: 'Deletes the post from Instagram for good, with its likes and comments',
				act: () => void askChange(() => videoChanges.deleteInstagram(ask))
			}
		];
	}

	async function askChange(send: () => Promise<unknown>) {
		try {
			await send();
		} catch (err) {
			clearTimeout(answerTimer);
			answer = { ok: false, message: `Not asked: ${err instanceof Error ? err.message : String(err)}` };
			answerTimer = setTimeout(() => (answer = null), 10_000);
		}
	}

	/** The video being commented on. */
	let commenting = $state<{ title: string; keys: string[] } | null>(null);

	/** The project being renamed: its uploads, and its submissions, whose single posts follow. */
	let naming = $state<{ jobs: string[]; submissions: string[]; name: string; title: string; brand: string } | null>(null);

	function openNaming(row: Row) {
		const subs = row.place?.node.submissions ?? [];
		const ids = new Set(subs.map((s) => s.id));
		const own = brandOf(row.release);
		const jobs = row.place
			? dashData.targets.filter((t) => t.brand === own && ids.has(t.submission || t.job)).map((t) => t.job)
			: [row.release.job];
		naming = {
			jobs: [...new Set(jobs.filter(Boolean))],
			submissions: [...ids],
			name: row.place?.node.name ?? '',
			title: row.release.title,
			brand: own
		};
	}

	/** The posts being put elsewhere (MoveDialog). */
	let moving = $state<{ title: string; brand: string; posts: MovablePost[]; project: string; submission: string } | null>(null);

	function openMove(row: Row) {
		const brand = brandOf(row.release);
		const place = row.place!;
		const subs = place.sub ? [place.sub] : place.node.submissions;
		const singles = place.line
			? [{ post: place.line.release.posts[place.line.platform]!, title: place.line.release.title }]
			: subs.flatMap((s) => [
					...s.uploads.flatMap((r) => Object.values(r.posts).flatMap((post) => (post ? [{ post, title: r.title }] : []))),
					...s.lines.filter((l) => l.gone).map((l) => ({ post: l.release.posts[l.platform]!, title: l.release.title }))
				]);
		const found = singles.map(({ post, title }): MovablePost => {
			const link = linkKey(post.platform, post.url);
			const t = link ? dashData.targets.find((x) => x.platform === post.platform && linkKey(x.platform, x.remote_url) === link) : undefined;
			return { key: handKey(post), platform: post.platform, id: post.id, target: t?.id ?? '', job: t?.job ?? '', title, at: post.at };
		});
		// The uploads' other posts — not out yet, or on a platform with no numbers — go along when a whole upload does.
		const jobs = new Set(found.map((p) => p.job).filter(Boolean));
		const known = new Set(found.map((p) => p.target));
		const rest = place.line
			? []
			: dashData.targets
					.filter((t) => jobs.has(t.job) && !known.has(t.id) && t.status !== 'cancelled' && !projectPlaces.placeOf(t.id))
					.map((t): MovablePost => ({ key: `t:${t.id}`, platform: t.platform, id: '', target: t.id, job: t.job, title: t.title || t.jobTitle, at: Date.parse(t.scheduled_at) || 0 }));
		moving = {
			title: place.line ? `${PLATFORMS[place.line.platform].label} · ${place.line.release.title}` : shownTitle(row),
			brand,
			posts: [...found, ...rest],
			project: place.node.name,
			submission: place.sub?.id ?? ''
		};
	}

	const brandOf = (r: Release) => sets.find((s) => s.label === (r.group ?? ''))?.brand ?? brands.currentId;

	/** A row's right-click menu (RowMenu), by the row's key so it follows Edit mode and live changes. */
	let rowMenu = $state<{ key: string; x: number; y: number; sheet?: boolean } | null>(null);
	const menuRow = $derived(rowMenu ? drawn.find((row) => row.release.key === rowMenu!.key) : undefined);

	function openMenu(event: MouseEvent, r: Release) {
		event.preventDefault();
		// A phone's own long press: holding a row is timed above, the same on every phone.
		if (phone.current) return;
		const row = drawn.find((x) => x.release.key === r.key);
		if (row && menuItems(row).length > 0) {
			rowMenu = { key: r.key, x: event.clientX, y: event.clientY };
			return;
		}
		// Nothing to choose from: the Edit button alone says where it all is.
		rowMenu = null;
		clearTimeout(callTimer);
		calling = true;
		callTimer = setTimeout(() => (calling = false), 3000);
	}

	/** The same menu from the bottom edge; false when the row has nothing to offer. */
	function openSheet(key: string): boolean {
		const row = drawn.find((x) => x.release.key === key);
		if (!row || menuItems(row).length === 0 || page.state.rowMenu) return false;
		cell = null;
		rowMenu = { key, x: 0, y: 0, sheet: true };
		pushState('', { rowMenu: true });
		return true;
	}

	/** One step back per sheet: a second press while it goes must not leave the page. */
	let menuClosing = false;

	function closeMenu() {
		rowMenu = null;
		if (menuClosing || !page.state.rowMenu) return;
		menuClosing = true;
		history.back();
	}

	$effect(() => {
		const open = page.state.rowMenu;
		const shown = Boolean(rowMenu && menuRow);
		untrack(() => {
			if (!open) {
				menuClosing = false;
				if (rowMenu?.sheet) rowMenu = null;
			} else if (!shown) closeMenu();
		});
	});

	/** The Edit button pulses with no menu open. */
	let calling = $state(false);
	let callTimer: ReturnType<typeof setTimeout> | undefined;

	/** What can be done with a row right now, and nothing else; outside Edit mode only what extensions add. A phone has no Edit mode: all of it. */
	function menuItems(row: Row): MenuItem[] {
		const extension = extensionVideoActions().map((action) => ({
			group: action.group ?? '',
			label: action.label,
			title: action.title,
			act: () => void runAction(action, row)
		}));
		const line = Boolean(row.place?.line);
		if (!editing && !phone.current) return line ? [] : extension;
		const r = row.release;
		const several = isProject(row);
		const items: MenuItem[] = [];
		if (!several) {
			// The dialog renames on Facebook too; without a YouTube video it is Facebook's alone.
			const renames = line ? '' : r.posts.youtube ? 'YouTube' : r.posts.facebook ? 'Facebook' : '';
			if (renames) items.push({ group: renames, label: 'Rename', act: () => openRename(r) });
			items.push(...youtubeItems(row), ...instagramItems(row));
		}
		// Only what was uploaded through flock has a project's name to change.
		if (!line && (several ? videosOf(row).some((v) => v.job) : r.job)) {
			items.push({
				group: 'Project',
				label: 'Rename',
				title: 'Changes it for the whole project. Only in flock: no platform sees it',
				act: () => openNaming(row)
			});
		}
		if (!line && !several) {
			const keys = commentKeys(r);
			items.push({
				group: 'Project',
				label: videoComments.of(keys) ? 'Edit Comment' : 'Add Comment',
				act: () => (commenting = { title: r.title, keys })
			});
		}
		if (row.place) {
			items.push({
				group: 'Project',
				label: 'Move Project/Submission',
				title: 'Puts it into another submission or project. Only in flock: no platform sees it',
				act: () => openMove(row)
			});
		}
		if (!several && !r.gone) {
			items.push({ group: 'Project', label: r.hidden ? 'Show Again' : 'Hide', title: eyeTitle(row), act: () => void toggleHidden(row) });
		}
		if (!line && !several && jestrOn && (phone.current || !marksJestr) && markable(r)) {
			items.push({
				group: 'Jestr',
				label: campaigns.has(r.key) ? 'Unmark as Campaign' : 'Mark as Campaign',
				act: () => toggleCampaign(r)
			});
		}
		return line ? items : [...items, ...extension];
	}

	/** What an extension's menu line (extensions.ts VideoAction) answered; `ok` null while it works. */
	let answer = $state<{ ok: boolean | null; message: string; open?: { label: string; href: string } } | null>(null);
	let answerTimer: ReturnType<typeof setTimeout> | undefined;

	/** A row's video as the extensions are handed it. */
	function actedVideo(row: Row): ActedVideo {
		const list = videosOf(row);
		const jobs = [...new Set(row.place && !row.place.line ? list.flatMap((r) => r.job ? uploadsNamed(dashData.targets, r.job) : []).map((u) => u.job) : [row.release.job].filter(Boolean))];
		return {
			brand: brandOf(row.release),
			title: row.release.title,
			uploads: jobs.length > 0 ? jobs.map((job) => uploadsNamed(dashData.targets, job).find((u) => u.job === job)!) : [{ job: '', product: row.place?.node.name ?? '', titles: list.map((r) => r.title) }],
			campaign: list.some((r) => campaigns.has(r.key)),
			posts: row.singles.map((p) => ({ platform: p.platform, id: p.id }))
		};
	}
	/** Apart from their words, which follow the clock; a project's go on its own line, not on each of its videos. */
	const actedVideos = $derived(new Map(phone.current ? [] : rows.map((row) => [row.release.key, actedVideo(row)])));

	async function runAction(action: VideoAction, row: Row) {
		clearTimeout(answerTimer);
		answer = { ok: null, message: `${action.label}…` };
		try {
			const said = await action.act(actedVideo(row));
			answer = said.message ? said : null;
		} catch (err) {
			answer = { ok: false, message: `That did not work: ${err instanceof Error ? err.message : String(err)}` };
		}
		answerTimer = setTimeout(() => (answer = null), 10_000);
	}

	function renameNote(r: Release) {
		const posts = Object.values(r.posts).filter((p): p is Post => Boolean(p));
		return renameNotes(posts, newestRenames, now);
	}

	/** Whether a video can be a Jestr submission: it has a YouTube or Instagram post (Facebook is not one). */
	function markable(r: Release): boolean {
		return Boolean(r.posts.youtube || r.posts.instagram);
	}

	function toggleCampaign(r: Release) {
		if (!markable(r)) return;
		void jestrCampaigns.set(campaignPosts(r), !campaigns.has(r.key), r.title);
	}

	/*
	 * Hiding (hiddenvideos.ts): the menu's Hide hides a row's posts on the platforms
	 * in view — every post in the combined view, so the whole video; with
	 * one platform chosen only that platform's, which is how a test reel
	 * paired by time with a real Short comes off it. The row goes unless the
	 * filter shows hidden ones, so the last hide can be undone from the
	 * banner.
	 */
	let lastHidden = $state<{ posts: Post[]; title: string } | null>(null);

	async function toggleHidden(row: Row) {
		const { singles: posts, release } = row;
		// A post gone from its platform cannot be shown again from here.
		if (release.gone) return;
		const hide = !release.hidden;
		lastHidden = null;
		// Offered only once it is saved: a refused hide puts the row back by itself.
		if ((await hiddenVideos.set(posts, hide, release.title)) && hide) lastHidden = { posts, title: release.title };
	}

	/* A reel posted by hand that replaces a flock upload's (replacepost.ts). */
	let replacing = $state<{ post: NonNullable<ReturnType<typeof replacingPost>>; title: string; group?: string } | null>(
		null
	);

	function openReplace(r: Release) {
		const post = replacingPost(r);
		if (post) replacing = { post, title: r.title, group: r.group };
	}

	function undoHide() {
		if (!lastHidden) return;
		void hiddenVideos.set(lastHidden.posts, false, lastHidden.title);
		lastHidden = null;
	}

	function eyeTitle(row: Row): string {
		const r = row.release;
		const all = Object.keys(r.posts).length;
		const where = row.posts.map((p) => PLATFORMS[p.platform].label).join(' and ');
		if (r.hidden) return `Hidden — show it in Stats again${row.posts.length < all ? ` (on ${where}, the platforms in view)` : ''}`;
		return row.posts.length < all
			? `Hide its ${where} post from Stats — only the platforms in view; the rest stays`
			: 'Hide this video from Stats: from the list, the totals, the stat boxes and the usual';
	}

	/** What the comment numbers leave out, a line per platform that has something to say. */
	function ownTitle(posts: Post[]): string {
		return posts.map((p) => ownWords(p, PLATFORMS[p.platform].label)).filter(Boolean).join('\n');
	}

	const COMMENTS_ABOUT =
		"Other people's comments: your own are left out on YouTube and Instagram. Facebook and TikTok do not say who wrote a comment, so there your own still count.";

	const totals = $derived.by(() => {
		// Followers stay unknown (—) until some video's are known.
		const sum = { views: 0, likes: 0, comments: 0, followers: null as number | null, dViews: 0, dLikes: 0, dComments: 0, dFollowers: 0 };
		for (const row of rows) {
			if (onlyWhileEditing(row.release)) continue;
			sum.views += row.views ?? 0;
			sum.likes += row.likes ?? 0;
			sum.comments += row.comments ?? 0;
			if (row.followers !== null) sum.followers = (sum.followers ?? 0) + row.followers;
			sum.dViews += row.delta.views;
			sum.dLikes += row.delta.likes;
			sum.dComments += row.delta.comments;
			sum.dFollowers += row.delta.followers;
		}
		return sum;
	});

	const skipAbout =
		'The share of views dropped at the start. Instagram: skipped within the first 3 seconds, its own estimate. ' +
		'YouTube: plays that never became an engaged view (YouTube Analytics, about two days behind; YouTube does not say where that line is, so it is not quite the same 3 seconds). ' +
		'Facebook and TikTok give none.';

	/* ---- Ratio View: a heatmap against each platform's usual (ratioview.ts) ---- */

	/** A share of the views: 1.09%, in the browser's decimal mark (the normal list's Engaged). */
	const percent = (rate: number | null) => (rate === null ? '—' : percentWords(rate));

	type RatioCol = 'usual' | 'likes' | 'comments' | 'skip';
	/** Each column's header: what it sorts by, every platform together and one platform's mark under it, and what it says. */
	const RATIO_HEADS: Record<RatioCol, { sort: SortKey; kind: 'reach' | 'likeRate' | 'commentRate' | 'skipRate'; label: string; what: string; about: string }> = {
		usual: {
			sort: 'usual',
			kind: 'reach',
			label: 'Reach vs usual',
			what: 'views against usual',
			about:
				"Each platform's views against the middle of its videos of the kind at the same age, up to the first week; within a fifth either way is about usual. Sorted by every platform together; the marks under it sort by one platform's."
		},
		likes: {
			sort: 'likeVsUsual',
			kind: 'likeRate',
			label: 'Likes per view',
			what: 'likes per view',
			about:
				"Each platform's likes per view, coloured against its usual — the middle of its videos in the list with 100+ views; within a fifth either way is about usual. Sorted by every platform together against its usual; the marks under it sort by one platform's."
		},
		comments: {
			sort: 'commentVsUsual',
			kind: 'commentRate',
			label: 'Comments per view',
			what: 'comments per view',
			about:
				"Each platform's comments per view, coloured against its usual — the middle of its videos in the list with 100+ views; within a fifth either way is about usual. Sorted by every platform together against its usual; the marks under it sort by one platform's."
		},
		skip: {
			sort: 'skipVsUsual',
			kind: 'skipRate',
			label: 'Skipped',
			what: 'skip rate',
			about: `${skipAbout} Coloured against each platform's usual, fewer being better; within a tenth either way is about usual. The marks under it sort by one platform's.`
		}
	};
	const isRatioCol = (col: ColumnId): col is RatioCol => col in RATIO_HEADS;

	const STANDING_WORDS: Record<Standing, string> = { up: 'better than usual', usual: 'about usual', down: 'worse than usual' };
	const RATE_NOUNS: Record<'likes' | 'comments', [string, string]> = { likes: ['like', 'likes'], comments: ['comment', 'comments'] };

	/** A reach cell's colour: the platform's verdict on its views. */
	function reachTone(j: Judgement | undefined): Standing | 'none' {
		return !j?.verdict ? 'none' : j.verdict === 'ahead' ? 'up' : j.verdict === 'behind' ? 'down' : 'usual';
	}

	/** A reach cell in words: the verdict's own, and the views now. */
	function reachTitle(j: Judgement | undefined, post: Post, release: Release): string {
		const label = PLATFORMS[post.platform].label;
		const now = post.views === null ? '' : `\n${label} now: ${whole.format(post.views)} ${post.views === 1 ? 'view' : 'views'}`;
		return `${j ? judgementTitle(j, release) : `${label}: nothing to compare with`}${now}`;
	}

	/** A rate cell in words: what it is made of, and how it stands against the platform's usual. */
	function rateTitle(post: Post, kind: RateKind): string {
		const p = post.platform;
		const label = PLATFORMS[p].label;
		const views = post.views;
		if (views === null) return `${label}: views not read yet`;
		if (views < MIN_VIEWS) return `${label}: ${whole.format(views)} ${views === 1 ? 'view' : 'views'} — under ${MIN_VIEWS}, too few to say`;
		const rate = rateOf(post, kind);
		let what: string;
		if (kind === 'skip') what = rate === null ? (SKIP_UNKNOWN[p] ?? 'no skip rate') : `${rateWords(rate)} ${SKIP_WORDS[p] ?? 'skipped'}`;
		else {
			const n = post[kind];
			const [one, many] = RATE_NOUNS[kind];
			what = n === null ? `its ${many} are not read yet` : `${whole.format(n)} ${n === 1 ? one : many} on ${whole.format(views)} views: ${rate === null ? '—' : rateWords(rate)}`;
		}
		const usual = usuals[p][kind];
		const st = standing(rate, usual, kind);
		const against = usual === null ? `No usual on ${label} yet` : `Usual on ${label}: ${rateWords(usual)}${st ? `, so ${STANDING_WORDS[st]}` : ''}`;
		const own = kind === 'comments' ? ownTitle([post]) : '';
		return `${label}: ${what}\n${against}${own ? `\n${own}` : ''}`;
	}

	/** The usual row's cell in words. */
	function usualTitle(p: StatPlatform, col: RatioCol): string {
		const label = PLATFORMS[p].label;
		if (col === 'usual') return `${label}: each video's views are measured against the middle of ${label}'s videos of its kind at the same age`;
		return `${label}'s usual ${RATIO_HEADS[col].what}: the middle of its public videos in this list with ${MIN_VIEWS}+ views — the filter decides which`;
	}

	const ENGAGED_ABOUT =
		"Engagement rate by views: engagements — likes and comments, the two every platform reports — over views × 100; 15 likes and 5 comments on 529 views is 3.78%. On top every platform in view together, pooled by views, and under it each platform's own.";

	/** A video's engagement rate in words, a line per platform, and together where there are several. */
	function engagedRows(row: Row): string {
		if (row.posts.length === 0) return 'Nothing in view';
		const lines = row.posts.map((post) => engagedTitle(post.platform, post));
		if (row.posts.length > 1 && row.engagedRate !== null) lines.push(`Together: ${percent(row.engagedRate)}, pooled by views`);
		return lines.join('\n');
	}

	/** One platform's engagement rate in words: what it is made of. */
	function engagedTitle(p: StatPlatform, post: Pick<Post, 'likes' | 'comments' | 'views'>, total = false): string {
		const label = PLATFORMS[p].label;
		const n = engagementsOf(post);
		if (n === null) return `${label}: ${post.likes === null ? 'likes' : 'comments'} not read yet`;
		const parts = `${whole.format(post.likes ?? 0)} ${post.likes === 1 ? 'like' : 'likes'} + ${whole.format(post.comments ?? 0)} ${post.comments === 1 ? 'comment' : 'comments'}`;
		const rate = engagedRate([post]);
		const of = rate === null || post.views === null ? ', no views read yet' : ` on ${whole.format(post.views)} ${post.views === 1 ? 'view' : 'views'}: ${percent(rate)}`;
		return `${label}: ${whole.format(n)} ${n === 1 ? 'engagement' : 'engagements'} (${parts})${of}${total ? ' — every video together, each counted where both were read' : ''}`;
	}

	/** A platform against its usual as a difference (+34%, like the ratios beside it), or nothing with no usual. */
	function judgedWords(j: Judgement | undefined): string {
		return j && j.views !== null && j.usual !== null && j.usual > 0 ? againstUsual(j.views / j.usual).replace(/\s%$/, '%') : '';
	}

	// Every video's likes and comments against its views, on every platform in view, pooled by views.
	const engagedTotal = $derived(engagedRate(rows.filter((row) => !onlyWhileEditing(row.release)).flatMap((row) => row.posts)));

	// Of every view on the videos in the list on a platform that gives a skip
	// rate (SKIP_PLATFORMS), the share skipped: each rate weighted by its views.
	const skipInView = $derived(SKIP_PLATFORMS.filter((p) => view.platforms.includes(p)));
	const pooledSkip = $derived(
		pooledSkipRate(rows.filter((row) => !onlyWhileEditing(row.release)).flatMap((row) => skipPosts(row.release, view.platforms)))
	);
	const skipShown = (rate: number) => `${rate.toLocaleString('en-GB', { maximumFractionDigits: 1 })} %`;
	const SKIP_WORDS: Partial<Record<StatPlatform, string>> = {
		instagram: 'of its views skipped within the first 3 seconds (Instagram’s estimate)',
		youtube: 'of its plays never became an engaged view (YouTube Analytics)'
	};
	const SKIP_UNKNOWN: Partial<Record<StatPlatform, string>> = {
		instagram: 'not given yet',
		youtube: 'not known yet — YouTube Analytics runs about two days behind'
	};
	function skipTitle(r: Release): string {
		if (skipInView.length === 0) return 'Neither YouTube nor Instagram is in view';
		const posts = skipPosts(r, view.platforms);
		if (posts.length === 0) return `No ${skipInView.map((p) => PLATFORMS[p].label).join(' or ')} post`;
		const lines = posts.map(
			(p) =>
				`${PLATFORMS[p.platform].label}: ${p.skipRate == null ? SKIP_UNKNOWN[p.platform] : `${skipShown(p.skipRate)} ${SKIP_WORDS[p.platform]}`}`
		);
		const pooled = skipRateOf(r, view.platforms);
		if (posts.filter((p) => p.skipRate != null).length > 1 && pooled != null) {
			lines.push(`Together: ${skipShown(pooled)}, each weighted by its views`);
		}
		return lines.join('\n');
	}

	let openKey = $state<string | null>(null);
	/** What the opened row's player found out about its file. */
	let playing = $state<{ key: string; length: number; size: number } | null>(null);

	// A TikTok cover's address lives a few hours (worker/ttstats.mjs renews the
	// newest ones), so one that no longer loads shows the platform's mark.
	let deadThumbs = $state(new Set<string>());
	function markDead(url: string) {
		if (!deadThumbs.has(url)) deadThumbs = new Set([...deadThumbs, url]);
	}

	/** Whether month over month is open (BrandMonths), for the brands in view. */
	let monthsOpen = $state(false);
	let fullRows = $state<Record<string, VideoStats | 'loading' | 'failed'>>({});

	function fullRow(post: Post): VideoStats | null {
		const row = fullRows[post.record];
		return typeof row === 'object' ? row : null;
	}

	/** An opened row's facts: YouTube's once its whole item is read, a reel's at once. */
	function factsFor(post: Post): FactGroup[] | null {
		if (post.platform === 'youtube') {
			const full = fullRow(post);
			return full ? youtubeFacts(full, ago, engagedOf(followerStates, post.id), post) : null;
		}
		const reel = reels.find((x) => x.id === post.record);
		return reel ? reelFacts(reel, ago) : null;
	}

	/** When a post's numbers were read (hourviews.ts): YouTube's by the pass, the others' by account. */
	function runsOf(post: Post): ReadRun[] {
		if (post.platform === 'youtube') return status?.runs ?? [];
		const reel = reels.find((x) => x.id === post.record);
		if (!reel) return [];
		if (post.platform === 'instagram') return igStatus?.accounts?.[reel.account]?.runs ?? [];
		if (post.platform === 'facebook') return fbStatus?.pages?.[reel.account]?.runs ?? [];
		return tiktokReportOf(ttStatus?.accounts, { account_id: reel.account, handle: reel.handle })?.runs ?? [];
	}

	/** The post whose facts are open in a popup, from an opened row's Info button. */
	let info = $state<{ key: string; platform: StatPlatform; record: string } | null>(null);
	const infoRow = $derived(info ? drawn.find((x) => x.release.key === info!.key) : undefined);
	const infoPost = $derived(info ? infoRow?.singles.find((post) => post.record === info!.record) : undefined);

	/**
	 * The opened row's thumbnail at its largest, for the player to stand on
	 * until it is started. Only YouTube's 16:9 sizes (maxres, else the list's
	 * medium): the 4:3 ones carry black bars that an upright crop would show.
	 */
	function posterOf(r: Release): string {
		const yt = r.posts.youtube;
		return (yt && fullRow(yt)?.data?.snippet?.thumbnails?.maxres?.url) || r.thumb;
	}

	/** Where a video with no copy on the NAS can still be watched. */
	function watchOf(r: Release): { label: string; url: string } | null {
		const p = ALL_PLATFORMS.find((x) => r.links[x]);
		return p ? { label: `Watch on ${PLATFORMS[p].label}`, url: r.links[p] ?? '' } : null;
	}

	async function toggle(row: Row, event: MouseEvent) {
		const release = row.release;
		if ((event.target as Element).closest('.fold') || isProject(row)) {
			toggleFold(row);
			return;
		}
		// Every post of it deleted: nothing to open but the lines under it.
		if (row.posts.length === 0) return;
		if (editing && marksJestr && (event.target as Element).closest('.jcell')) {
			toggleCampaign(release);
			return;
		}
		openKey = openKey === release.key ? null : release.key;
		const yt = release.posts.youtube;
		if (openKey && yt && !fullRows[yt.record]) {
			fullRows = { ...fullRows, [yt.record]: 'loading' };
			try {
				const row = await loadVideoStat(yt.record);
				fullRows = { ...fullRows, [yt.record]: row };
			} catch {
				fullRows = { ...fullRows, [yt.record]: 'failed' };
			}
		}
	}

	/* ---- the stat boxes (statbox.ts) ----
	 *
	 * Each box counts the brand in view's videos through its own timeframe,
	 * platforms and kinds — never the filter, which is the list's. Which are
	 * shown, and in what order, is this profile's; they are placed, moved and
	 * taken off in Edit mode, as many as fit in a row.
	 */

	const nowDate = $derived(new Date(now));
	/* Moving a box: its grip is dragged over the others (or moved with the
	   arrow keys); the row follows the pointer and is saved on release. */
	let dragId = $state<string | null>(null);
	let dragOrder = $state<string[] | null>(null);
	// Each brand (or a local scope) has its own row: a brand that never had one shows the row every brand starts from.
	const layoutKey = $derived(scope ? `scope:${scope.label}` : brands.currentId);
	const layoutName = $derived(scope ? scope.label : (brands.current?.name ?? 'the brand'));
	const layout = $derived(layoutFor(general.value.dashboardBoxes, layoutKey));
	const placed = $derived(placedBoxes(dragOrder ?? layout, statBoxes.all));
	/** The row's width, for what still fits. */
	let stripWidth = $state(0);
	const usedWidth = $derived(placed.reduce((sum, b) => sum + boxMinWidth(b), 0));
	/** Whether a box fits beside those placed: the row holds what its width holds. */
	const fits = (b: Pick<StatBox, 'metrics'>) => stripWidth === 0 || usedWidth + boxMinWidth(b) <= stripWidth;
	const unplaced = $derived(statBoxes.all.filter((b) => !layout.includes(b.id)));
	// The + shows while a two-number box would still fit.
	const canPlace = $derived(fits({ metrics: ['views', 'likes'] }));
	let picking = $state(false);
	/** The + in the left half of the screen: its picker opens to the right, clear of the sidebar. */
	let pickRight = $state(false);

	function setLayout(next: string[]) {
		general.setDashboardBoxes(layoutKey, next, statBoxes.names, layoutName);
	}

	function place(id: string) {
		setLayout(placeBox(layout, id));
		picking = false;
	}

	function onGripDown(event: PointerEvent, id: string) {
		if (event.button !== 0) return;
		event.preventDefault();
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		dragId = id;
		dragOrder = [...layout];
	}

	function onGripMove(event: PointerEvent) {
		if (!dragId || !dragOrder) return;
		const under = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-box]');
		const over = under?.dataset.box;
		if (!under || !over || over === dragId) return;
		const rect = under.getBoundingClientRect();
		const others = dragOrder.filter((id) => id !== dragId);
		const at = others.indexOf(over) + (event.clientX > rect.left + rect.width / 2 ? 1 : 0);
		const next = moveBox(dragOrder, dragId, at);
		if (next.join() !== dragOrder.join()) dragOrder = next;
	}

	function onGripUp() {
		if (dragOrder && dragOrder.join() !== layout.join()) setLayout(dragOrder);
		dragId = null;
		dragOrder = null;
	}

	function onGripKey(event: KeyboardEvent, id: string) {
		const by = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
		if (!by) return;
		event.preventDefault();
		setLayout(moveBox(layout, id, layout.indexOf(id) + by));
		void tick().then(() => document.querySelector<HTMLElement>(`[data-grip="${CSS.escape(id)}"]`)?.focus());
	}

	// Escape closes the picker.
	function onPickerKey(event: KeyboardEvent) {
		if (event.key !== 'Escape' || !picking) return;
		event.preventDefault();
		picking = false;
	}

	$effect(() => {
		if (!editing) picking = false;
	});

	/* ---- side notes: when each platform was read, and what is left of the day ---- */

	// A scope is no one brand: the pass's own read, and no account named.
	const noteChannel = $derived(scope ? null : channel);
	const noteInstagram = $derived(scope ? null : igAccount);
	const noteFacebook = $derived(scope ? null : fbPage);
	const noteTikTok = $derived(scope ? null : ttAccount);

	// YouTube's units are the Cloud project's, one pool for every channel, so
	// its line is all brands together: the newest read, any channel's error
	// (named), and what the day's units went on.
	const ytBeat = $derived.by(() => {
		if (!status) return null;
		const quota = quotaToday(status, now);
		if (!quota) return null;
		const failing = Object.values(status.channels ?? {}).filter((c) => c?.error);
		const named = (c: { title: string; error: string }, text: string) => (c.title ? `${c.title}: ${text}` : text);
		return {
			polledAt: status.polledAt,
			error: status.error ? shortError(status.error) : failing[0] ? named(failing[0], shortError(failing[0].error)) : '',
			detail: status.error || failing.map((c) => named(c, c.error)).join('\n'),
			quota,
			stop: stopToday(status, now)
		};
	});
	const igBeat = $derived(noteInstagram ? igStatus?.accounts?.[noteInstagram.account_id] : undefined);
	const fbBeat = $derived(noteFacebook ? fbStatus?.pages?.[noteFacebook.account_id] : undefined);
	const ttBeat = $derived(noteTikTok ? tiktokReportOf(ttStatus?.accounts, noteTikTok) : undefined);
	const allowance = $derived(postAllowance(noteInstagram));

	interface StatusLine {
		platform: StatPlatform;
		/** Whose numbers: the account, or every brand for YouTube's shared units. */
		who: string;
		level: StatusLevel;
		read: string;
		/** The error as one line, and as the worker wrote it (the line's tooltip). */
		error: string;
		detail: string;
		limit: { used: number; total: number; words: string } | null;
		/** The limit's share in words instead of a bar: YouTube's, whose line is long. */
		share?: string;
		note: string;
		/** YouTube's only: what the day's units went on, and the uploads' own count. */
		costs?: { rows: QuotaRow[]; uploads: number | null };
		/** TikTok's only: offer a sign-in from the page (TikTokSignin). */
		signin?: boolean;
	}

	/** The status icon's popup: a line per platform read, each with its level. */
	const statusLines = $derived.by(() => {
		const lines: StatusLine[] = [];
		const inView = (p: StatPlatform) => view.platforms.includes(p);
		if (ytBeat && inView('youtube')) {
			const { quota } = ytBeat;
			// Until a stop holds, the row itself says when the day starts over.
			const words = `used today${ytBeat.stop ? '' : `, resets in ${resetsIn(now)}`}`;
			const limit = { used: quota.units, total: quota.ceiling, words };
			lines.push({
				platform: 'youtube',
				who: brands.multiple ? 'All Brands' : accountOf('youtube'),
				level: lineLevel({ error: ytBeat.error, ...limit }),
				read: ago(ytBeat.polledAt),
				error: ytBeat.error,
				detail: ytBeat.detail,
				limit,
				share: shareWords(quota.units, quota.ceiling),
				note: stopLines(ytBeat.stop, quota, now).join('\n'),
				costs: { rows: quota.rows, uploads: quota.uploads }
			});
		}
		if (noteInstagram && inView('instagram')) {
			const limit = allowance ? { used: allowance.used, total: allowance.total, words: 'posts in the last 24 h' } : null;
			lines.push({
				platform: 'instagram',
				who: accountOf('instagram'),
				level: lineLevel({ error: igBeat?.error, ...limit }),
				read: ago(igBeat?.polledAt),
				error: shortError(igBeat?.error),
				detail: igBeat?.error ?? '',
				limit,
				note: ''
			});
		}
		if (noteTikTok && inView('tiktok')) {
			const missing = ttBeat?.missing ?? [];
			const counts = ttBeat?.counts;
			lines.push({
				platform: 'tiktok',
				who: accountOf('tiktok'),
				// Red while the sign-in cannot read the numbers (the user's call,
				// 4 Nov 2026): the line then carries the sign-in itself.
				level: canRead(ttBeat) ? lineLevel({ error: ttBeat?.error }) : 'bad',
				read: ago(ttBeat?.polledAt),
				error: shortError(ttBeat?.error),
				detail: ttBeat?.error ?? '',
				limit: null,
				signin: true,
				note: !ttBeat
					? 'Not read yet: sign the account in for its videos and followers'
					: missing.length === 2
						? 'Not read: its sign-in does not allow video.list and user.info.stats'
						: missing.length === 1
							? `Partly read: its sign-in does not allow ${missing[0]}`
							: counts
								? [
										counts.followers != null ? `${whole.format(counts.followers)} ${followerWord('tiktok', counts.followers)}` : '',
										counts.likes != null ? `${big(counts.likes)} ${counts.likes === 1 ? 'like' : 'likes'}` : '',
										counts.videos != null ? `${whole.format(counts.videos)} ${counts.videos === 1 ? 'video' : 'videos'}` : ''
									]
										.filter(Boolean)
										.join(' · ')
								: ''
			});
		}
		if (noteFacebook && inView('facebook')) {
			lines.push({
				platform: 'facebook',
				who: accountOf('facebook'),
				level: lineLevel({ error: fbBeat?.error, partial: Boolean(fbBeat?.views) }),
				read: ago(fbBeat?.polledAt),
				error: shortError(fbBeat?.error),
				detail: fbBeat?.error ?? '',
				limit: null,
				note: fbBeat?.views ? `Views not read: ${shortError(fbBeat.views)}` : ''
			});
		}
		return lines;
	});
	/**
	 * The online storage Instagram fetches some reels from (worker/storage.mjs),
	 * every brand's alike: what it holds and the month's requests, each
	 * against flock's own limit. Null without one.
	 */
	const storageLine = $derived.by(() => {
		const usage = storageUsage.value;
		if (!usage?.ready || !view.platforms.includes('instagram')) return null;
		const limits = [
			{ used: usage.held, total: usage.limitBytes, words: `${sizeWords(usage.held)} of ${sizeWords(usage.limitBytes)} stored` },
			{ used: usage.requests, total: usage.limitRequests, words: `${big(usage.requests)} of ${big(usage.limitRequests)} requests this month` }
		];
		const level = worstLevel(limits.map((limit) => lineLevel({ error: usage.error, ...limit })));
		return { usage, limits, level };
	});
	const statusLevel = $derived(worstLevel([...statusLines.map((line) => line.level), ...(storageLine ? [storageLine.level] : [])]));

	/** The account a platform's numbers are read from, for the status lines: YouTube by channel name, a Page by its name, Instagram and TikTok by handle. */
	function accountOf(p: StatPlatform): string {
		const account = p === 'youtube' ? noteChannel : p === 'facebook' ? noteFacebook : p === 'tiktok' ? noteTikTok : noteInstagram;
		if (!account) return '';
		return p === 'instagram' || p === 'tiktok' ? accountLabel(account) : account.name || accountLabel(account);
	}

	/* ---- words and numbers ---- */

	const whole = new Intl.NumberFormat();
	const compact = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });
	const num = (n: number | null | undefined) => (n == null ? '—' : whole.format(n));
	/** Big, but readable: 12,345 up to five digits, 123.4K past them. */
	const big = (n: number) => (n >= 100_000 ? compact.format(n) : whole.format(n));
	/** The list's counts, shortened the same way; `exact` puts the whole figure on hover. */
	const count = (n: number | null | undefined) => (n == null ? '—' : shortCount(n));
	const exact = (n: number | null | undefined) => (n != null && Math.abs(n) >= 1000 ? whole.format(n) : undefined);

	function ago(iso: string | undefined | null): string {
		const t = Date.parse(String(iso ?? '').replace(' ', 'T'));
		if (!Number.isFinite(t)) return 'never';
		return `${span(now - t)} ago`;
	}

	function span(ms: number): string {
		const s = Math.max(0, Math.round(ms / 1000));
		if (s < 60) return `${s} s`;
		const m = Math.round(s / 60);
		if (m < 60) return `${m} min`;
		const h = Math.round(m / 60);
		if (h < 48) return `${h} h`;
		const d = Math.round(h / 24);
		if (d < 90) return `${d} days`;
		if (d < 730) return `${Math.round(d / 30)} months`;
		return `${Math.round(d / 365)} years`;
	}

	function ageWords(ms: number): string {
		if (ms >= 7 * 86_400_000 - 60_000) return 'in its first week';
		return `${span(ms)} after release`;
	}

	function released(at: number): string {
		const date = new Date(at);
		const sameYear = date.getFullYear() === nowDate.getFullYear();
		return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
	}

	/** With its time, as a row says it: "Dec 28, 14:00". */
	/** A phone's: "28.12, 14:00", short enough for the platforms beside it. */
	const phoneDate = (at: number) => {
		const d = new Date(at);
		const pad = (n: number) => String(n).padStart(2, '0');
		return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}, ${makeTime(d.getHours(), d.getMinutes())}`;
	};
	const releasedAt = (at: number) => `${released(at)}, ${makeTime(new Date(at).getHours(), new Date(at).getMinutes())}`;

	const KIND_ONE: Record<string, string> = { short: 'Short', long: 'Long form', live: 'Live stream', other: 'Other' };
	function judgementTitle(j: Judgement, release: Release): string {
		const kind = release.kind;
		const label = PLATFORMS[j.platform].label;
		const plural = kind === 'short' ? 'Shorts' : (KIND_LABELS[kind as keyof typeof KIND_LABELS] ?? 'videos').toLowerCase();
		const post = release.posts[j.platform];
		// Never read at all: Facebook's views before read_insights is granted.
		if (j.views === null && post && post.views === null && post.samples.length === 0)
			return `${label}: its views are not read yet.`;
		if (post?.trial)
			return `${label}: ${num(j.views)} views ${ageWords(j.age)}. A trial reel, shown to non-followers only, so it is not held against the usual.`;
		if (j.posts && j.views === null) return `${label}: ${j.posts} posts, none with a usual to compare yet.`;
		if (j.views === null) return `${label}: flock was not reading this video ${ageWords(j.age)}.`;
		if (j.posts)
			return `${label}: ${j.posts} posts, ${num(j.views)} views together where as many videos usually add up to ${num(Math.round(j.usual ?? 0))}, each at its own age (${againstUsual(j.usual ? j.views / j.usual : 1)}).`;
		if (j.usual === null)
			return `${label}: ${num(j.views)} views ${ageWords(j.age)}. Too few other ${plural} were read at that age to say what is usual (${j.peers} of 3).`;
		return `${label}: ${num(j.views)} views ${ageWords(j.age)}. The ${plural} on ${label} usually had ${num(Math.round(j.usual))} by then (the middle of ${j.peers}).`;
	}

	/** Views over usual as a difference: +34 %, −12 %, ±0 %. */
	const againstUsual = (ratio: number) => changeWords(ratio);

	const VERDICT_WORDS = { ahead: 'Ahead of usual', usual: 'About usual', behind: 'Behind usual' };

	function overallTitle(row: Row): string {
		const o = row.overall;
		const names = (list: StatPlatform[]) => list.map((p) => PLATFORMS[p].label).join(', ');
		if (row.judgements.length === 0) return 'Nothing in view to compare';
		if (o.ratio === null || o.verdict === null) return `Nothing to compare yet: ${names(o.left)} — no usual, or no views at that age`;
		const lines = [
			`${VERDICT_WORDS[o.verdict]}, every platform together: ${num(o.views)} views where the usual adds up to ${num(Math.round(o.usual))} (${againstUsual(o.ratio)}) — ${names(o.counted)}`
		];
		if (o.left.length > 0) lines.push(`Left out, with nothing to compare: ${names(o.left)}`);
		lines.push("Each platform at the video's own age, up to its first week; within a fifth either way is about usual.");
		return lines.join('\n');
	}

	/** A platform the filter shows: the others' marks and links stay off the Dashboard. */
	function shownPlatform(p: PlatformId): boolean {
		return (view.platforms as readonly string[]).includes(p);
	}

	function matchWords(release: Release): string {
		if (release.matched === 'job') return 'Same flock upload';
		if (release.matched === 'time') return 'Paired by time: posted within two hours of each other';
		return '';
	}

	/** A new column sorts best first; the one already sorted by turns round. */
	function sortBy(key: SortKey, platform: StatPlatform | null = null) {
		if (sort === key && sortedOn === platform) reversed = !reversed;
		else {
			sort = key;
			reversed = false;
		}
		sortPlatform = platform;
	}

	/** The open header popup (SortMenu): which column, and the header it hangs on. */
	let sortMenu = $state.raw<{ key: SortKey; label: string; anchor: HTMLElement } | null>(null);

	/** A column with several platforms' numbers asks which to sort by; the others sort at once. */
	function onHead(event: MouseEvent, key: SortKey, label: string) {
		if (sortChoices(key).length === 0) {
			sortMenu = null;
			sortBy(key);
		} else sortMenu = sortMenu?.key === key ? null : { key, label, anchor: event.currentTarget as HTMLElement };
	}

	function sortTitle(key: SortKey, label: string): string {
		if (sortChoices(key).length > 0) {
			const by = sortedOn ? ` by ${PLATFORMS[sortedOn].label}` : '';
			return sort === key ? `Sorted${by}, ${sortWords(key, reversed)} — click to change` : `Sort by ${label.toLowerCase()}: all or one platform`;
		}
		return sort === key
			? `Sorted ${sortWords(key, reversed)} — click for ${sortWords(key, !reversed)}`
			: `Sort by ${label.toLowerCase()}, ${sortWords(key, false)}`;
	}

	/* ---- stored on the NAS ---- */

	let nasOpen = $state(false);
	let jobs = $state<UploadJob[]>([]);
	let jobTargets = $state<UploadTarget[]>([]);
	let nasLoading = $state(false);
	let nasError = $state('');
	let armed = $state<string | null>(null);
	let armTimer: ReturnType<typeof setTimeout> | undefined;
	let deleting = $state<string | null>(null);

	async function loadNas() {
		nasLoading = true;
		try {
			[jobs, jobTargets] = await Promise.all([listJobs(), listTargets()]);
			nasError = '';
		} catch (err) {
			nasError = err instanceof Error ? err.message : String(err);
		} finally {
			nasLoading = false;
		}
	}

	function onNasToggle(event: Event) {
		nasOpen = (event.currentTarget as HTMLDetailsElement).open;
		if (nasOpen) void loadNas();
	}

	const nasBytes = $derived(jobs.reduce((sum, job) => sum + (job.video_size ?? 0), 0));

	/** Two presses within two seconds, like the upload's confirm tick. */
	async function remove(job: UploadJob) {
		if (armed !== job.id) {
			armed = job.id;
			clearTimeout(armTimer);
			armTimer = setTimeout(() => (armed = null), 2000);
			return;
		}
		armed = null;
		deleting = job.id;
		try {
			await deleteJob(job.id);
			await loadNas();
		} catch (err) {
			nasError = err instanceof Error ? err.message : String(err);
		} finally {
			deleting = null;
		}
	}
</script>

{#snippet counter(value: number | null, change: number, cls: string, col: Counter)}
	{@const pops = col === 'views' && change !== 0 && !phone.current}
	<!-- svelte-ignore a11y_no_static_element_interactions (the hover popup only repeats what the numbers say) -->
	<span
		class="num cell {cls}"
		class:up={change > 0}
		class:down={change < 0}
		title={pops ? undefined : exact(value)}
		data-col={col}
		onpointermove={pops ? (e) => onGainMove(e, TOTAL) : undefined}
		onpointerleave={pops ? endGain : undefined}
	>
		{count(value)}{#if change}<span class="delta">{change > 0 ? '+' : ''}{count(change)}</span>{/if}
	</span>
{/snippet}

<!-- A counter over the platforms in view, and each platform's own under it (on a phone, a tap on it). -->
{#snippet stacked(row: Row, key: Counter, cls: string, main = false, title = '')}
	{@const change = row.delta[key]}
	<!-- The views' gain opens a popup by the pointer instead of the tooltips. -->
	{@const pops = key === 'views' && change !== 0 && !phone.current}
	<!-- svelte-ignore a11y_no_static_element_interactions (the hover popup only repeats what the numbers say) -->
	<span
		class="num cell stack {cls}"
		class:main
		class:some={key === 'comments' && (row.comments ?? 0) > 0}
		class:up={change > 0}
		class:down={change < 0}
		title={pops ? undefined : title || undefined}
		data-col={key}
		onpointermove={pops ? (e) => onGainMove(e, row.release.key) : undefined}
		onpointerleave={pops ? endGain : undefined}
	>
		<span title={pops ? undefined : [exact(row[key]), key === 'comments' ? ownTitle(row.posts) : ''].filter(Boolean).join('\n') || undefined}>{count(row[key])}{#if change}<span class="delta">{change > 0 ? '+' : ''}{count(change)}</span>{/if}</span>
		{#if multi && row.posts.length > 1}
			<span class="parts">
				{#each row.posts as post (post.platform)}
					<span title={pops ? undefined : post[key] == null ? PLATFORMS[post.platform].label : `${PLATFORMS[post.platform].label}: ${whole.format(post[key])}${key === 'comments' && ownTitle([post]) ? `\n${ownTitle([post])}` : ''}`}
						><i style:background={PLATFORM_COLOURS[post.platform]}></i>{count(post[key])}</span
					>
				{/each}
			</span>
		{:else if main && multi && row.posts.length === 1 && !row.place?.line}
			<span class="parts only">{PLATFORMS[row.posts[0].platform].label} only</span>
		{/if}
	</span>
{/snippet}

{#snippet sortHead(key: SortKey, label: string, cls = '', about = '', span = 1, icon = '')}
	<button
		class="colhead {cls}"
		class:on={sort === key}
		style:grid-column={span > 1 ? `span ${span}` : undefined}
		onclick={(event) => onHead(event, key, label)}
		aria-haspopup={sortChoices(key).length > 0 ? 'menu' : undefined}
		aria-expanded={sortChoices(key).length > 0 ? sortMenu?.key === key : undefined}
		data-sorthead
		title={about ? `${about}\n\n${sortTitle(key, label)}` : sortTitle(key, label)}
		aria-label={icon ? label : undefined}
	>
		<!-- On a phone the mark stands in for the word. -->
		<span class="hname">{label}</span>{#if icon}<svg class="hicon" viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"
				><path d={icon} /></svg
			>{/if}{#if sort === key}{#if sortedOn}<span class="sortmark"><PlatformIcon platform={sortedOn} size={11} /></span>{/if}<span class="arrow" aria-hidden="true">{reversed ? '↑' : '↓'}</span>{/if}
	</button>
{/snippet}

<!-- The list's cells, one snippet per row kind, drawn in the order Settings → Dashboard gives (dashcolumns.ts). -->
{#snippet headCell(col: ColumnId)}
	{#if col === 'thumb'}
		<span class={cellOf(col)}></span>
	{:else if col === 'video'}
		{@render sortHead('date', 'Video', `left ${cellOf(col)}`)}
	{:else if col === 'jestr'}
		<span class="colhead plain jcell {cellOf(col)}" title="Jestr campaign videos">Jestr</span>
	{:else if col === 'followers'}
		{@render sortHead('followers', 'Followers', cellOf(col), followersAbout, 1, HEAD_ICONS.followers)}
	{:else if col === 'views'}
		{@render sortHead('views', 'Views', cellOf(col), '', 1, HEAD_ICONS.views)}
	{:else if col === 'likes'}
		{@render sortHead('likes', 'Likes', cellOf(col), '', 1, HEAD_ICONS.likes)}
	{:else if col === 'comments'}
		{@render sortHead('comments', 'Comments', cellOf(col), COMMENTS_ABOUT, 1, HEAD_ICONS.comments)}
	{:else if col === 'skip'}
		{@render sortHead('skip', 'Skipped', cellOf(col), skipAbout, 1, HEAD_ICONS.skip)}
	{:else if col === 'engaged'}
		{@render sortHead('engagedRate', 'Engaged', cellOf(col), ENGAGED_ABOUT, 1, HEAD_ICONS.engaged)}
	{:else if col === 'curve'}
		<span class="colhead {cellOf(col)}" title="Views from release, up to its first week; dashed: the usual for its kind">From release</span>
	{:else if col === 'usual'}
		{@render sortHead(
			'usual',
			'vs usual',
			cellOf(col),
			"Views against the usual for the kind at the same age. On top every platform in view together — their views added up against their usuals added up — and under it each platform's own. Within a fifth either way is about usual."
		)}
	{/if}
{/snippet}

<!-- A magnifier beside Total (and Your usual): pressed, a field for a word or
     two of a title; open while it holds any. Closed, the button takes the
     field's room, so a press anywhere there opens it, and a hover outlines it. -->
{#snippet titleSearch()}
	{#if searchOpen || titleQuery}
		<span class="tsearch">
			<svg viewBox="0 0 16 16" width="12" height="12" fill="none" aria-hidden="true">
				<circle cx="7" cy="7" r="4.6" stroke="currentColor" stroke-width="1.6" />
				<path d="m10.6 10.6 3 3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
			</svg>
			<input
				bind:this={searchInput}
				bind:value={titleQuery}
				type="search"
				placeholder="Search the titles…"
				aria-label="Search the titles"
				spellcheck="false"
				autocomplete="off"
				onkeydown={onSearchKey}
				onblur={onSearchBlur}
			/>
			{#if titleQuery}
				<button class="tclear" onclick={clearSearch} aria-label="Clear the search" title="Clear the search">×</button>
			{/if}
		</span>
	{:else}
		<button class="tsearchbtn" onclick={openSearch} title="Search the titles" aria-label="Search the titles">
			<svg viewBox="0 0 16 16" width="12" height="12" fill="none" aria-hidden="true">
				<circle cx="7" cy="7" r="4.6" stroke="currentColor" stroke-width="1.6" />
				<path d="m10.6 10.6 3 3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
			</svg>
			<span class="tsearchhint" aria-hidden="true">Search the titles…</span>
		</button>
	{/if}
{/snippet}

{#snippet totalCell(col: ColumnId)}
	{#if col === 'video'}
		<span class="vid {cellOf(col)}">
			<span class="vhead"><span class="vtitle">Total</span>{@render titleSearch()}</span>
			<span class="vmeta"
				>{#if words.length > 0}{counted} of {unsearched}{:else}{counted}{/if}
				{unsearched === 1 ? 'project' : 'projects'}{#if editOnly}&nbsp;· {editOnly} hidden{/if}</span
			>
		</span>
	{:else if col === 'jestr'}
		<span class="jcell num cell {cellOf(col)}" title="Jestr campaign videos among them">{campaignCount}</span>
	{:else if col === 'followers'}
		{@render counter(totals.followers, totals.dFollowers, cellOf(col), col)}
	{:else if col === 'views'}
		{@render counter(totals.views, totals.dViews, cellOf(col), col)}
	{:else if col === 'likes'}
		{@render counter(totals.likes, totals.dLikes, cellOf(col), col)}
	{:else if col === 'comments'}
		{@render counter(totals.comments, totals.dComments, cellOf(col), col)}
	{:else if col === 'skip'}
		<span
			data-col="skip"
			class="num cell skip {cellOf(col)}"
			title={pooledSkip === null
				? 'No skip rate among the videos in view'
				: `Of all the ${skipInView.map((p) => PLATFORMS[p].label).join(' and ')} views on these videos, ${skipShown(pooledSkip)} were skipped at the start (each video's rate weighted by its views)`}
			>{#if skipInView.length === 1}<i style:background={PLATFORM_COLOURS[skipInView[0]]}></i>{/if}{pooledSkip === null
				? '—'
				: skipShown(pooledSkip)}</span
		>
	{:else if col === 'engaged'}
		<span
			data-col="engaged"
			class="num cell eng {cellOf(col)}"
			class:none={engagedTotal === null}
			title={engagedTotal === null
				? 'No likes, comments and views read among the videos in view'
				: `Every video's likes and comments together against every video's views, on every platform in view: ${percent(engagedTotal)}`}
			>{percent(engagedTotal)}</span
		>
	{:else}
		<span class={cellOf(col)}></span>
	{/if}
{/snippet}

<!-- A name with the search's words marked. -->
{#snippet marked(text: string)}
	{#each titleParts(text, words) as part, i (i)}{#if part.hit}<mark>{part.text}</mark>{:else}{part.text}{/if}{/each}
{/snippet}

<!-- A commented video's mark; the text on hover, and whole in the opened row. -->
{#snippet commentMark(r: Release)}
	{@const comment = videoComments.of(commentKeys(r))}
	{#if comment}
		<span class="cmark" role="img" aria-label="Comment: {comment.text}" title={comment.text}><CommentIcon size={15} /></span>
	{/if}
{/snippet}

<!-- A project's arrow: its lines under it, open or folded. -->
{#snippet foldMark(row: Row)}
	<span class="fold" class:shut={isFolded(row)} title={isFolded(row) ? 'Show what is in it' : 'Fold it'}
		><svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M3.5 6 8 10.5 12.5 6" /></svg></span
	>
{/snippet}

<!-- What a line under a project is: its submission, or the one post on a platform. -->
{#snippet lineMark(row: Row)}
	{@const place = row.place}
	{#if place?.line}<span class="lmark"><PlatformIcon platform={place.line.platform} size={12} /></span>
	{:else if place?.level === 1 && place.sub}<span class="lmark nth">{ordinal(place.sub.n)}</span>{/if}
{/snippet}

{#snippet rowCell(col: ColumnId, row: Row)}
	{@const r = row.release}
	{#if col === 'thumb'}
		{#if r.thumb && !deadThumbs.has(r.thumb)}
			<img class="thumb {cellOf(col)}" src={r.thumb} alt="" loading="lazy" onerror={() => markDead(r.thumb)} />
		{:else}
			<span class="thumb blank {cellOf(col)}"
				><PlatformIcon
					platform={r.posts.youtube ? 'youtube' : r.posts.instagram ? 'instagram' : r.posts.tiktok ? 'tiktok' : r.posts.facebook ? 'facebook' : 'youtube'}
					size={16}
				/></span
			>
		{/if}
	{:else if col === 'video'}
		{@const visibility = visibilityOf(r, view.platforms)}
		{@const note = renameNote(r)}
		{@const change = isProject(row) ? { waiting: [], refused: [] } : changeNotes([...postsOn(r, 'youtube'), ...postsOn(r, 'instagram')], videoChanges.rows, now)}
		{@const product = nameOf(row)}
		{@const place = row.place}
		<span class="vid {cellOf(col)}">
			<span class="vtitle" title={shownTitle(row)}
				>{#if place?.kids}{@render foldMark(row)}{/if}{@render commentMark(r)}{@render lineMark(row)}{#if isProject(row)}<span class="pname">{@render marked(product || r.title)}</span><span class="pill">{place!.node.submissions.length} submissions</span>{:else}{#if product && !place?.level}<span class="pname">{@render marked(product)}</span><span class="psep">{' - '}</span>{/if}{@render marked(r.title)}{/if}</span
			>
			<span class="vmeta">
				{#if note.waiting.length > 0}
					<span
						class="rnote wait"
						title="Asked: {note.waiting.map((n) => `${PLATFORMS[n.platform]?.label ?? n.platform} “${n.title}”`).join(', ')} — waiting for the worker"
						>renaming…</span
					><span class="dot">·</span>
				{/if}
				{#if note.refused.length > 0}
					<span class="rnote bad" title={note.refused.map((n) => `${PLATFORMS[n.platform]?.label ?? n.platform}: ${n.error}`).join('\n')}
						>not renamed</span
					><span class="dot">·</span>
				{/if}
				{#each change.waiting as c (c.id)}
					<span class="rnote wait" title={c.due ? `The worker makes it public again then. Make Public in Edit mode’s right-click menu does it now.${c.error ? `\nLast try: ${c.error}` : ''}` : `Asked of ${PLATFORMS[c.platform]?.label ?? c.platform} — waiting for the worker`}>{changeWord(c, now).waiting}</span><span class="dot">·</span>
				{/each}
				{#each change.refused as c (c.id)}
					<span class="rnote bad" title={c.error}>{changeWord(c).refused}</span><span class="dot">·</span>
				{/each}
				<span title={new Date(r.at).toLocaleString()}>{isProject(row) ? 'Newest: ' : ''}{releasedAt(r.at)} · {span(now - r.at)} ago</span>
				{#if !isProject(row) && !place?.line && !ratioView}
					<span class="dot">·</span>{KIND_ONE[r.kind]}{#if r.duration > 0}&nbsp;{formatDuration(r.duration)}{/if}
				{/if}
				{#if visibility !== 'public'}
					<span class="dot">·</span><span class="priv {visibility}">{visibility}</span>
				{/if}
				{#if r.posts.instagram?.trial && shownPlatform('instagram')}
					<span class="dot">·</span><span class="trial" title="An Instagram trial reel: shown to non-followers only until it is shared with everyone. Its numbers count, but it is not held against the usual, nor part of it">trial</span>
				{/if}
				{#if r.gone}
					<span class="dot">·</span><span class="hid" title="Gone from its platform (deleted there, or on TikTok no longer public): its last numbers, never counted">deleted</span>
				{:else if r.hidden}
					<span class="dot">·</span><span class="hid" title="Hidden in Edit mode: shown only while the filter's Hidden is on, and never part of the usual">hidden</span>
				{/if}
				<!-- A single post's line starts with its mark already. -->
				{#if !place?.line}
					<span class="dot">·</span>
					<span class="marks" title={multi ? matchWords(r) : ''}>
						{#each ALL_PLATFORMS.filter((p) => r.links[p] && shownPlatform(p)) as p (p)}
							<span class="mark" class:unread={!isStatPlatform(p)}><PlatformIcon platform={p} size={11} /></span>
						{/each}
					</span>
				{/if}
				{#if !r.job && !isProject(row)}<span class="dot">·</span><span title="Not uploaded through flock">non-flock-upload</span>{/if}
				{#if r.group && !place?.level}<span class="dot">·</span><span class="group" style:color={r.tint}>{r.group}</span>{/if}
				{#each actedVideos.has(r.key) ? extensionVideoNotes(actedVideos.get(r.key)!, now) : [] as own, i (i)}
					<span class="dot">·</span><span class="own" title={own.title}>
						{#if own.icon}
							<svg class="ownicon" viewBox={own.icon.viewBox} width="11" height="11" role="img" aria-label={own.title}><path d={own.icon.path} /></svg>
						{/if}
						{#if own.text}<span class:faint={own.faint}>{own.text}</span>{/if}
						{#if own.sign === 'unknown'}
							<span class="ownask" aria-hidden="true">?</span>
						{:else if own.sign}
							<svg class="ownsign {own.sign}" viewBox="0 0 16 16" width="10" height="10" aria-hidden="true">
								<path d={own.sign === 'ok' ? 'M2.8 8.6 6.3 12 13.2 4.4' : 'M3.5 3.5l9 9M12.5 3.5l-9 9'} />
							</svg>
						{/if}
					</span>
				{/each}
				{#if !place?.line && rowTest(r)}{@const ft = rowTest(r)!}<span class="dot">·</span><span
						class="ftag"
						style:--ftint={colourHex(ft.colour)}
						title="Part of the format test “{ft.name}”{ft.description ? `: ${ft.description}` : ''}">{ft.name}</span
					>{/if}
			</span>
		</span>
	{:else if col === 'jestr'}
		{@const campaign = campaigns.has(r.key)}
		{@const marking = editing && marksJestr && !isProject(row) && !row.place?.line}
		<span
			class="jcell {cellOf(col)}"
			class:on={campaign}
			class:marking={marking && markable(r)}
			title={marking && markable(r) ? (campaign ? 'A Jestr campaign video: press to unmark it' : 'Press to mark it as a Jestr campaign video') : campaign ? 'A Jestr campaign video' : marking ? 'Facebook only: not a Jestr submission' : ''}
		>
			{#if marking && markable(r)}
				<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
					<rect x="1.5" y="1.5" width="13" height="13" rx="3.5" class="box" />
					{#if campaign}<path d="M4.5 8.2 7 10.6l4.6-5" class="tick" />{/if}
				</svg>
			{:else if campaign}
				<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2.8 8.6 6.3 12 13.2 4.4" class="tick" /></svg>
			{/if}
		</span>
	{:else if col === 'followers'}
		{@render stacked(row, 'followers', cellOf(col), false, followersTitle(row))}
	{:else if col === 'views'}
		{@render stacked(row, 'views', cellOf(col), true)}
	{:else if col === 'likes'}
		{@render stacked(row, 'likes', cellOf(col))}
	{:else if col === 'comments'}
		{@render stacked(row, 'comments', cellOf(col))}
	{:else if col === 'skip'}
		<!-- One platform: its rate behind its dot; two: the rate over both, each under it as the counters have. -->
		{@const posts = skipPosts(r, view.platforms)}
		<span class="num cell stack skip {cellOf(col)}" class:none={row.skip === null} title={skipTitle(r)} data-col="skip">
			{#if posts.length > 1}
				<span>{row.skip === null ? '—' : skipShown(row.skip)}</span>
				<span class="parts">
					{#each posts as post (post.platform)}
						<span><i style:background={PLATFORM_COLOURS[post.platform]}></i>{post.skipRate == null ? '—' : skipShown(post.skipRate)}</span>
					{/each}
				</span>
			{:else}
				<span class="one"
					>{#if posts.length === 1}<i style:background={PLATFORM_COLOURS[posts[0].platform]}></i>{/if}{row.skip === null
						? '—'
						: skipShown(row.skip)}</span
				>
			{/if}
		</span>
	{:else if col === 'engaged'}
		<!-- Every platform in view together, and each one under it behind its square, as the counters have. -->
		<span class="num cell stack eng {cellOf(col)}" class:none={row.engagedRate === null} title={engagedRows(row)} data-col="engaged">
			<span>{percent(row.engagedRate)}</span>
			{#if multi && row.posts.length > 1}
				<span class="parts">
					{#each row.posts as post (post.platform)}
						<span><i style:background={PLATFORM_COLOURS[post.platform]}></i>{percent(engagedRate([post]))}</span>
					{/each}
				</span>
			{/if}
		</span>
	{:else if col === 'curve'}
		<span class="spark {cellOf(col)}">{#if !isProject(row)}<ViewsCurve curves={row.curves} />{/if}</span>
	{:else if col === 'usual'}
		<!-- Every platform together on top, each one under it behind its square, as the counters have. -->
		{@const overall = row.overall}
		<span class="num cell stack verdicts {cellOf(col)}" class:waiting={!counting}>
			<span class="judged overall {overall.verdict ?? 'none'}" title={overallTitle(row)}>
				<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
					<path d={TREND[overall.verdict ?? 'none']} />
				</svg>
				{#if overall.ratio !== null}<span class="against">{againstUsual(overall.ratio)}</span>{/if}
			</span>
			{#if row.judgements.length > 1}
				<span class="parts">
					{#each row.judgements as j (j.platform)}
						<span class="judged {j.verdict ?? 'none'}" title={judgementTitle(j, r)}>
							<i style:background={PLATFORM_COLOURS[j.platform]}></i>
							<svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true">
								<path d={TREND[j.verdict ?? 'none']} />
							</svg>
						</span>
					{/each}
				</span>
			{/if}
		</span>
	{/if}
{/snippet}

<!-- Ratio View's cells, a heatmap: each column a subgrid over a track per platform
     (dashcolumns.ts), each cell that platform's own number coloured by how it stands against
     the platform's usual (ratioview.ts), and lines after the reach, the likes and the comments. -->
{#snippet line(col: ColumnId)}
	{@const cls = lineOf(col)}
	{#if cls}<span class={cls} aria-hidden="true"></span>{/if}
{/snippet}

{#snippet ratioHead(col: ColumnId)}
	{#if !isRatioCol(col)}
		{@render headCell(col)}
	{:else}
		<!-- The column's name, sorting by every platform together, and under it a sort per platform, over its cells. -->
		{@const head = RATIO_HEADS[col]}
		<span class="pcells phead {cellOf(col)}" style:grid-column="span {spanOf(col)}">
			{@render sortHead(head.sort, head.label, 'pgroup', head.about)}
			{#each slotsOf(col) as p (p)}
				{@const key = `${head.kind}:${p}` as PlatformRateKey}
				{@const what = `${PLATFORMS[p].label}'s ${head.what}`}
				<button
					class="psort"
					class:on={sort === key}
					onclick={() => sortBy(key)}
					aria-label="Sort by {what}"
					title={sort === key
						? `Sorted by ${what}, ${sortWords(key, reversed)} — click for ${sortWords(key, !reversed)}`
						: `Sort by ${what}, ${sortWords(key, false)}`}
				>
					<PlatformIcon platform={p} size={12} />
					{#if sort === key}<span class="arrow" aria-hidden="true">{reversed ? '↑' : '↓'}</span>{/if}
				</button>
			{/each}
		</span>
		{@render line(col)}
	{/if}
{/snippet}

<!-- In place of a total: each platform's usual, what the colours below are measured against. -->
{#snippet ratioUsual(col: ColumnId)}
	{#if col === 'thumb'}
		<span class={cellOf(col)}></span>
	{:else if col === 'video'}
		<span class="vid {cellOf(col)}">
			<span class="vhead"><span class="vtitle">Your usual</span>{@render titleSearch()}</span>
			<span class="vmeta"
				>{#if words.length > 0}{counted} of {unsearched} {unsearched === 1 ? 'project' : 'projects'}<span class="dot">·</span
					>{/if}middle of {MIN_VIEWS}+ views</span
			>
		</span>
	{:else if isRatioCol(col)}
		<span class="pcells {cellOf(col)}" style:grid-column="span {spanOf(col)}">
			{#each slotsOf(col) as p (p)}
				{@const value = col === 'usual' ? null : usuals[p][col]}
				<span class="hcell base" title={usualTitle(p, col)}>{value === null ? '—' : rateWords(value)}</span>
			{/each}
		</span>
		{@render line(col)}
	{/if}
{/snippet}

{#snippet ratioCell(col: ColumnId, row: Row)}
	{#if !isRatioCol(col)}
		{@render rowCell(col, row)}
	{:else}
		<span class="pcells {cellOf(col)}" style:grid-column="span {spanOf(col)}">
			{#each slotsOf(col) as p (p)}{@render ratioSlot(col, row, p)}{/each}
		</span>
		{@render line(col)}
	{/if}
{/snippet}

<!-- One platform's cell; an empty one where the video is not on it, so the rest line up. -->
{#snippet ratioSlot(col: RatioCol, row: Row, p: StatPlatform)}
	{@const post = row.release.posts[p]}
	{#if !post}
		<span class="hcell absent"></span>
	{:else if col === 'usual'}
		{@const j = row.judgements.find((x) => x.platform === p)}
		<span class="hcell {reachTone(j)}" title={reachTitle(j, post, row.release)}>{judgedWords(j) || '—'}</span>
	{:else if post.views !== null && post.views < MIN_VIEWS}
		<span class="hcell few" title={rateTitle(post, col)}>·</span>
	{:else}
		{@const rate = rateOf(post, col)}
		<span class="hcell {standing(rate, usuals[p][col], col) ?? 'none'}" title={rateTitle(post, col)}
			>{rate === null ? '—' : rateWords(rate)}</span
		>
	{/if}
{/snippet}

<!-- On each brand's row in the selector (BrandPicker): what the extension adds. -->
{#snippet brandTools(brand: Brand)}
	{#if several?.Tool}<several.Tool brand={brand.id} />{/if}
{/snippet}

<div class="page">
	<OutdatedTab old={outdated} what="Numbers" readAt={dashData.readAt(shownBrands)} {now} updating={loading} />
	<!-- One row: what is looked at, for which brand, as which accounts — and when each was read. -->
	<h1 class="hidden">Stats</h1>
	<div class="toolbar">
		<DashFilter bind:filter {counts} overridden={ratioView} />
		{#if !phone.current}
			<button class="monthsbtn" title="Month over month" onclick={() => (monthsOpen = true)}>
				<svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
					<path d="M2.5 13.5h11M4.5 11V8M8 11V3.5M11.5 11V6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
				</svg>
				Month over month
			</button>
		{/if}
		{#if monthsOpen && !phone.current}
			<BrandMonths ids={brands.picked} onclose={() => (monthsOpen = false)} />
		{/if}
		{#if editing}
			<!-- Edit mode in a line, between the brands and Ratio View. -->
			<p class="editbar" role="status">
				<strong>EDIT MODE ACTIVE</strong> —
				{#if marksJestr}Tick Jestr campaigns;{/if}
				Right-click a row to rename, move, hide or comment; Rearrange and remove Stat boxes (create new in Settings)
				{#if lastHidden}
					<span class="undo">Hid “{lastHidden.title}” <button onclick={undoHide}>Undo</button></span>
				{/if}
				{#if jestrCampaigns.error}<span class="bad">Not saved: {jestrCampaigns.error}</span>{/if}
				{#if hiddenVideos.error}<span class="bad">Not saved: {hiddenVideos.error}</span>{/if}
			</p>
		{/if}
		{#if testOverview}
			<FormatTestOverview
				bind:open={testOverview}
				brand={brands.currentId}
				brandName={brands.current?.name ?? ''}
				{releases}
				links={testLinks}
				onchanged={() => void dashData.refreshTargets()}
			/>
		{/if}
		<div class="aside">
			<!-- Format tests, built like Ratio View's box: the switch tints the running
			     tests' videos, the dots are their colours, the pencil opens the overview.
			     Left out while editing, when its line takes that room. -->
			{#if testsOn && !editing}
				<div class="ratiobox" class:on={testsShown}>
					<button
						class="ratioswitch"
						role="switch"
						aria-checked={testsShown}
						disabled={runningTests.length === 0}
						title={runningTests.length === 0
							? 'No format test is running for this brand. The pencil makes one'
							: `${testsShown ? "Take the format tests' colours off their videos" : "Tint each format test's videos in its colour"} (${testCounts})`}
						onclick={() => general.setShowFormatTests(!general.value.showFormatTests)}
					>
						<span class="track" aria-hidden="true"><span class="knob"></span></span>
						Format Test
						{#if runningTests.length > 0}
							<span class="ftdots" aria-hidden="true">
								{#each runningTests.slice(0, 4) as t (t.id)}
									<i style:background={colourHex(t.colour)}></i>
								{/each}
							</span>
						{/if}
					</button>
					<button
						class="ftedit"
						class:on={testOverview}
						aria-haspopup="dialog"
						aria-label="Format tests: overview"
						title={brandTestList.length
							? `Format tests: compare, make and edit them (${testCounts})`
							: 'Make a format test: videos made differently on purpose, compared with the rest'}
						onclick={() => (testOverview = true)}
					>
						<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
							<path d={EDIT_ICON} />
						</svg>
					</button>
				</div>
			{/if}
			<!-- Ratio View: a switch, and once it is on, beside it in the same box, the
			     platforms it shows — each added or taken out with a click. The box grows
			     to the left; its right edge stays where it is. -->
			<div class="ratiobox" class:on={ratioView}>
				<button
					class="ratioswitch"
					role="switch"
					aria-checked={ratioView}
					onclick={toggleRatioView}
					title={ratioView
						? "The platforms picked beside the switch, side by side, with the likes and comments per view. Switch off to go back to the filter's platforms"
						: "Every platform side by side, each with its own views, likes and comments and their share of the views. The filter's platforms are set aside meanwhile"}
				>
					<span class="track" aria-hidden="true"><span class="knob"></span></span>
					Ratio View
				</button>
				<div class="ratioplats" role="group" aria-label="The platforms Ratio View shows" inert={!ratioView}>
					{#each STAT_PLATFORMS as p (p)}
						{@const shown = ratioPlatforms.includes(p)}
						<button
							class="ratioplat"
							class:on={shown}
							aria-pressed={shown}
							aria-label={PLATFORMS[p].label}
							title={shown
								? ratioPlatforms.length === 1
									? `${PLATFORMS[p].label}: at least one platform stays`
									: `Take ${PLATFORMS[p].label} out`
								: `Add ${PLATFORMS[p].label}`}
							onclick={() => pickRatioPlatform(p)}
						>
							<PlatformIcon platform={p} size={14} dim={!shown} />
						</button>
					{/each}
				</div>
			</div>
			<button
				class="btn icon edit"
				class:armed={editArmed}
				class:on={editing}
				class:called={(Boolean(menuRow) || calling) && !editing}
				aria-pressed={editing}
				aria-label={editing ? 'Stop editing' : editArmed ? 'Press again to edit' : 'Edit'}
				onclick={onEditClick}
				onblur={disarmEdit}
				title={editing
					? 'Stop editing'
					: editArmed
						? 'Press again to edit'
						: `Rename, hide or comment on videos with a right-click${marksJestr ? ', mark Jestr campaigns' : ''} (press twice)`}
			>
				{#if editing}
					<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect class="fill" x="3.5" y="3.5" width="9" height="9" rx="1.5" /></svg>
				{:else if editArmed}
					<span class="ask" aria-hidden="true">?</span>
				{:else}
					<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
						<path d={EDIT_ICON} />
					</svg>
				{/if}
			</button>
			<!-- When each platform was read and what is left of the day, behind one
			     icon coloured by the worst of it; hover or focus shows the lines. -->
			{#if statusLines.length > 0}
				<div class="status" class:pinned={statusPinned}>
					<button
						class="btn icon info {statusLevel}"
						aria-label="Status: {LEVEL_WORDS[statusLevel]}"
						aria-describedby="dash-status"
						aria-expanded={statusPinned}
						onclick={() => (statusPinned = !statusPinned)}
					>
						<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
							<circle cx="8" cy="8" r="6.5" />
							<path d="M8 7.2v4.3" />
							<circle class="dot" cx="8" cy="4.9" r="0.95" />
						</svg>
					</button>
					<div class="pop" id="dash-status" role="group" aria-label="How each platform's numbers are read">
						{#each statusLines as line (line.platform)}
							{@const account = line.who}
							<div class="sline {line.level}">
								<span class="sicon"><PlatformIcon platform={line.platform} size={13} /></span>
								<div class="sbody">
									<p class="shead">
										<strong>{PLATFORMS[line.platform].label}</strong>{#if account}<em>{account}</em>{/if}
										<span class="sread">read {line.read}</span>
									</p>
									{#if line.error}
										<p class="serror" title={line.detail}>{line.error}</p>
									{/if}
									{#if line.limit}
										{@const level = limitLevel(line.limit.used, line.limit.total)}
										{#if line.share}
											<p>
												{big(line.limit.used)} of {big(line.limit.total)} units
												<span class="share {level}">({line.share})</span>
												{line.limit.words}
											</p>
										{:else}
											<p class="slimit">
												<span class="meter {level}"
													><i style:width="{Math.min(100, (line.limit.used / line.limit.total) * 100)}%"></i></span
												>
												{big(line.limit.used)} of {big(line.limit.total)} {line.limit.words}
											</p>
										{/if}
									{/if}
									{#if line.note}
										<p class="snote">{line.note}</p>
									{/if}
									{#if line.signin}
										<TikTokSignin />
									{/if}
									{#if line.costs}
										<!-- What the day's units went on, folded behind the arrow in the line. The press
										     takes no focus, or the popup would stay open once the pointer leaves. -->
										<button
											class="costfold"
											aria-expanded={costsOpen}
											aria-controls="dash-costs"
											aria-label={costsOpen ? 'Hide what the units went on' : 'Show what the units went on'}
											title={costsOpen ? 'Hide what the units went on' : 'Show what the units went on'}
											onmousedown={(e) => e.preventDefault()}
											onclick={() => (costsOpen = !costsOpen)}
										>
											<svg viewBox="0 0 10 6" width="10" height="6" aria-hidden="true"><path d={costsOpen ? 'M5 0 10 6H0Z' : 'M0 0h10L5 6Z'} /></svg>
										</button>
										{#if costsOpen}
											<div class="costs" id="dash-costs" role="table" aria-label="What today's units went on">
												<div class="crow chead" role="row">
													<span role="columnheader">Spent on</span>
													<span role="columnheader">Costs</span>
													<span role="columnheader">Today</span>
												</div>
												{#each line.costs.rows as row (row.kind)}
													<div class="crow" class:none={row.units === 0} role="row">
														<span role="cell">{row.label}</span>
														<span role="cell">{row.cost}</span>
														<span role="cell">{whole.format(row.units)}</span>
													</div>
												{/each}
												{#if line.costs.uploads !== null}
													<div class="crow uploads" class:none={line.costs.uploads === 0} role="row">
														<span role="cell">Uploading a video</span>
														<span role="cell">own allowance</span>
														<span role="cell">{whole.format(line.costs.uploads)} of {UPLOADS_A_DAY}</span>
													</div>
												{/if}
											</div>
										{/if}
									{/if}
								</div>
							</div>
						{/each}
						{#if storageLine}
							<div class="sline {storageLine.level}" title="Instagram fetches trial reels and reels with the Paid partnership label from here; each is deleted once it has it. flock uploads nothing past these limits.">
								<span class="sicon">
									<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true">
										<path d="M4.6 12.8a3.1 3.1 0 0 1-.4-6.2 4 4 0 0 1 7.7.9 2.7 2.7 0 0 1-.3 5.3Z" />
									</svg>
								</span>
								<div class="sbody">
									<p class="shead">
										<strong>Cloudflare R2 Storage</strong>{#if brands.multiple}<em>All Brands</em>{/if}
										<span class="sread">checked {ago(storageLine.usage.checkedAt)}</span>
									</p>
									{#if storageLine.usage.error}
										<p class="serror">{shortError(storageLine.usage.error)}</p>
									{/if}
									{#each storageLine.limits as limit (limit.words)}
										<p class="slimit">
											<span class="meter {limitLevel(limit.used, limit.total)}"
												><i style:width="{Math.min(100, (limit.used / limit.total) * 100)}%"></i></span
											>
											{limit.words}
										</p>
									{/each}
								</div>
							</div>
						{/if}
					</div>
				</div>
			{/if}
			<button
				class="btn icon refresh {refreshLook.state}"
				class:ringed={refreshLook.progress !== null}
				class:spinning={loading || refreshing}
				onclick={onRefresh}
				disabled={loading || refreshing || refreshLook.state === 'full'}
				aria-label={refreshWords.label}
				title={refreshWords.title}
			>
				{#if refreshLook.progress !== null}
					<!-- The day's units, filling clockwise from the top up to the automatic reads' stop. -->
					<svg class="ring" viewBox="0 0 32 32" aria-hidden="true">
						<circle cx="16" cy="16" r="14.5" />
						<circle class="used" cx="16" cy="16" r="14.5" pathLength="100" stroke-dasharray="{refreshLook.progress * 100} 200" />
					</svg>
				{/if}
				<svg class="glyph" viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
					<path d={REFRESH_ICON} />
				</svg>
			</button>
		</div>
	</div>

	{#if error}
		<p class="banner bad">Could not reach PocketBase — {error}</p>
	{/if}

	<!-- The stat boxes this profile placed (statbox.ts), each counting by its own
	     settings; in Edit mode moved by their grips, taken off with ×, and added
	     with + while another fits. -->
	{#if placed.length > 0 || editing}
		<section
			class="card periods"
			class:editingboxes={editing}
			class:old={boxLook === 'old'}
			class:lit={boxLook === 'lit'}
			aria-label="Stat boxes"
			bind:clientWidth={stripWidth}
		>
			{#each placed as b, i (b.id)}
				<StatBoxCard
					box={b}
					{releases}
					followers={followersInView}
					now={nowDate}
					waiting={!dashData.whole(shownBrands)}
					leftward={i >= placed.length - 2 && i > 0}
				>
					{#snippet head()}
						{#if editing}
							<span class="boxtools" class:dragging={dragId === b.id}>
								<button
									class="boxtool grip"
									type="button"
									data-grip={b.id}
									aria-label="Move {boxName(b)} (arrow keys)"
									title="Drag to move it"
									onpointerdown={(e) => onGripDown(e, b.id)}
									onpointermove={onGripMove}
									onpointerup={onGripUp}
									onpointercancel={onGripUp}
									onkeydown={(e) => onGripKey(e, b.id)}
								>
									<svg viewBox="0 0 16 16" aria-hidden="true">
										<circle cx="6" cy="4" r="1.1" /><circle cx="10" cy="4" r="1.1" /><circle cx="6" cy="8" r="1.1" /><circle
											cx="10"
											cy="8"
											r="1.1"
										/><circle cx="6" cy="12" r="1.1" /><circle cx="10" cy="12" r="1.1" />
									</svg>
								</button>
								<button
									class="boxtool"
									type="button"
									aria-label="Take {boxName(b)} off Stats"
									title="Take it off Stats (it stays among the stat boxes)"
									onclick={() => setLayout(unplaceBox(layout, b.id))}
								>
									<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" /></svg>
								</button>
							</span>
						{/if}
					{/snippet}
				</StatBoxCard>
			{/each}
			{#if editing && (canPlace || placed.length === 0)}
				<div class="addslot">
					<button
						class="addbox"
						type="button"
						aria-haspopup="menu"
						aria-expanded={picking}
						onclick={(e) => {
							const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
							pickRight = r.left + r.width / 2 < window.innerWidth / 2;
							picking = !picking;
						}}
						onkeydown={onPickerKey}
					>
						<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg>
						{placed.length === 0 ? 'Add a stat box' : 'Add'}
					</button>
					{#if picking}
						<div class="boxpicker" class:rightward={pickRight} role="menu" aria-label="Stat boxes to add" tabindex="-1" onkeydown={onPickerKey}>
							{#if unplaced.length === 0}
								<p class="pickempty">Every stat box is in Stats already.</p>
							{/if}
							{#each unplaced as b (b.id)}
								{@const room = fits(b)}
								<button
									type="button"
									role="menuitem"
									disabled={!room}
									title={room ? boxSummary(b) : 'Too wide for the room left in the row: take a box off first'}
									onclick={() => place(b.id)}
								>
									<span class="pickname">{boxName(b)}</span>
									<span class="pickby" class:flock={isFlockBox(b)}>by {creatorWords(b, users.list)}</span>
									<span class="picksum">{boxSummary(b)}</span>
								</button>
							{/each}
							<a class="picknew" href="{base}/settings?section=dashboard&tab=boxes">Make a new stat box…</a>
						</div>
					{/if}
				</div>
			{/if}
		</section>
	{/if}

	{#if noChannel}
		<p class="banner">
			{brands.multiple ? `${brands.current?.name ?? 'This brand'} has` : 'There is'} no YouTube channel chosen.
			<a href="{base}/settings?section=brands">Choose one in Settings → Brands</a>.
		</p>
	{/if}

	{#if ratioView}
		<p class="ratiolegend">
			<span><span class="hcell up" aria-hidden="true"></span>Better than your usual on that platform</span>
			<span><span class="hcell down" aria-hidden="true"></span>Worse</span>
			<span><span class="hcell" aria-hidden="true"></span>About the same</span>
			<span><span class="hcell few" aria-hidden="true"></span>Under {MIN_VIEWS} views: too few to say</span>
			<span class="hint">Hover a cell for its numbers</span>
		</p>
	{/if}

	<!-- The cells follow the layout set under Settings → Dashboard (dashcolumns.ts);
	     each carries its column's class, so the narrower lists can leave some out. -->
	<!-- On a phone (`.mline`, `.mdate`, drawn only there) a row is two lines: the
	     thumbnail, product and title across the whole width, and under them the
	     release and its platforms where the title column stands, beside the sums. -->
	<section
		class="card list"
		class:ratio={ratioView}
		class:editing
		class:uold={spanLook === 'old'}
		class:ulit={spanLook === 'lit'}
		class:stuck
		class:sideways
		class:nothumb={!columns.includes('thumb')}
		aria-label="Every video"
		bind:this={listEl}
		style:--cols={grids.wide}
		style:--cols-mid={grids.mid}
		style:--cols-narrow={grids.narrow}
		style:--cols-phone={grids.phone}
		onpointermove={onListPointer}
		onpointerleave={() => (crossCol = null)}
	>
		{@html crossStyle}
		<div class="row cols" bind:this={headEl} style:transform={headShift ? `translateY(${headShift}px)` : undefined}>
			{@render sortHead('date', 'Video', 'left mdate', '', 1, HEAD_ICONS.date)}
			{#each columns as col (col)}{@render (ratioView ? ratioHead : headCell)(col)}{/each}
		</div>
		<!-- On a phone, Total, its search and the count take the first line, the sums the second. -->
		<div class="row total" class:old={spanLook === 'old'} class:lit={spanLook === 'lit'} class:waiting={!counting} data-key={TOTAL}>
			<span class="mdate" aria-hidden="true"></span>
			{#each columns as col (col)}{@render (ratioView ? ratioUsual : totalCell)(col)}{/each}
		</div>

		{#each drawn as row (`${row.place?.level ?? ''}${row.release.key}`)}
			{@const r = row.release}
			{@const level = row.place?.level ?? 0}
			{@const product = nameOf(row)}
			{@const visibility = visibilityOf(r, view.platforms)}
			{@const look = lookOf(row)}
			<div
				class="item"
				class:old={look === 'old'}
				class:lit={look === 'lit'}
				class:open={openKey === r.key}
				class:tinted={Boolean(r.tint)}
				class:hiddenvideo={r.hidden}
				class:ftest={!row.place?.line && Boolean(rowTest(r))}
				class:nested={level > 0}
				class:onepost={Boolean(row.place?.line)}
				class:nested2={level === 2}
				class:deletedpost={level > 0 && r.gone}
				style:--tint={r.tint}
				style:--ftint={rowTest(r) ? colourHex(rowTest(r)!.colour) : undefined}
				data-key={r.key}
			>
				<!-- The swap button sits over the row, not in it: a button cannot hold another. -->
				<div class="line" class:swappable={editing && !row.place?.line && replacingPost(r)}>
					<button
						class="row"
						onclick={(event) => toggle(row, event)}
						oncontextmenu={(event) => openMenu(event, r)}
						aria-expanded={isProject(row) ? !isFolded(row) : openKey === r.key}
					>
						<span class="mline">
							{#if r.thumb && !row.place?.line && !deadThumbs.has(r.thumb)}
								<img class="mthumb" src={r.thumb} alt="" loading="lazy" onerror={() => markDead(r.thumb)} />
							{/if}
							<!-- The product alone; a video with none (not through flock) shows its title. -->
							<span class="mtext"
								>{#if row.place?.kids}{@render foldMark(row)}{/if}{@render lineMark(row)}{#if product && level === 0}<span class="mproduct">{product}</span>{#if isProject(row)}<span class="pill">{row.place!.node.submissions.length}</span>{/if}{:else}<span class="vtitle"
										>{#if words.length > 0}{#each titleParts(r.title, words) as part, i (i)}{#if part.hit}<mark
													>{part.text}</mark
												>{:else}{part.text}{/if}{/each}{:else}{r.title}{/if}</span
									>{/if}</span
							>
							{#if phone.current}{@render commentMark(r)}{/if}
							{#if visibility !== 'public'}<span class="mnote priv {visibility}">{visibility}</span>{/if}
							{#if r.hidden}<span class="mnote hid">hidden</span>{/if}
						</span>
						<span
							class="mdate cell"
							title="{new Date(r.at).toLocaleString()} · {span(now - r.at)} ago{r.group ? ` · ${r.group}` : ''}"
							>{phoneDate(r.at)} -
							<span class="micons"
								>{#each view.platforms.filter((p) => r.posts[p]) as p (p)}<PlatformIcon platform={p} size={12} />{/each}</span
							></span
						>
						{#each columns as col (col)}{@render (ratioView ? ratioCell : rowCell)(col, row)}{/each}
					</button>
					{#if editing}
						{#if !row.place?.line && replacingPost(r)}
							<button
								class="swap"
								onclick={() => openReplace(r)}
								title="Replaces the reel of a flock upload — posted here by hand after the first was archived"
								aria-label="“{r.title}” replaces a flock upload’s reel"
							>
								<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
									<path d="M3 5.5h9l-2.5-2.5M13 10.5H4l2.5 2.5" />
								</svg>
							</button>
						{/if}
					{/if}
				</div>

				{#if openKey === r.key && !isProject(row)}
					{@const comment = videoComments.of(commentKeys(r))}
					<div class="details">
						{#if comment}<p class="ctext"><CommentIcon size={15} /><span>{comment.text}</span></p>{/if}
						<div class="lead" class:upright={r.kind === 'short'}>
							<NasPlayer
								job={r.job}
								title={r.title}
								poster={posterOf(r)}
								upright={r.kind === 'short'}
								duration={r.duration}
								watch={watchOf(r)}
								onfile={(file) => (playing = { key: r.key, ...file })}
							/>
							<div class="chart">
								<h4>
									From release
									<span class="sub">
										{#each new Set(row.curves.map((c) => c.platform)) as p (p)}
											<span><i style:background={PLATFORM_COLOURS[p]}></i>{PLATFORMS[p].label}</span>
										{/each}
										<span class="dash">usual for its kind, dashed</span>
									</span>
								</h4>
								<ViewsCurve curves={row.curves} big tall={r.kind === 'short'} />
								<VideoFile job={r.job} seconds={playing?.key === r.key && playing.length ? playing.length : r.duration} size={playing?.key === r.key ? playing.size : 0} />
							</div>
						</div>
						<VideoHistory
							posts={row.singles}
							{runsOf}
							{now}
							oninfo={(post) => (info = { key: r.key, platform: post.platform, record: post.record })}
						/>
					</div>
				{/if}
			</div>
		{/each}

		{#if !counting}
			<p class="empty">{rows.length === 0 ? 'Reading…' : 'Reading older days…'}</p>
		{:else if rows.length === 0}
			<p class="empty">
				{releases.length === 0
					? 'No videos read yet. They appear once the worker has read the channel.'
					: spanned.length === 0
						? `Nothing went out in the timeframe (${timeframeWords(filter)}). Choose a longer one in the filter.`
						: words.length > 0 && inViewList.length > 0
							? `No title in view holds “${titleQuery.trim()}”.`
							: 'Nothing to show with these choices.'}
			</p>
		{/if}
	</section>

	<details class="card nas" ontoggle={onNasToggle}>
		<summary>
			<h2>Stored on the NAS</h2>
			{#if nasOpen && jobs.length > 0}
				<span class="sub">{jobs.length} newest uploads · {formatBytes(nasBytes)}</span>
			{:else}
				<span class="sub">The newest uploads and their posts; delete one to free its space</span>
			{/if}
		</summary>
		{#if nasError}
			<p class="banner bad">{nasError}</p>
		{:else if nasLoading && jobs.length === 0}
			<p class="none">Reading…</p>
		{:else if jobs.length === 0}
			<p class="none">No uploads stored yet.</p>
		{:else}
			<ul class="jobs">
				{#each jobs as job (job.id)}
					<li>
						<div class="jobhead">
							<a class="jtitle" href="{base}/log/upload?job={encodeURIComponent(job.id)}">{job.title || '(untitled)'}</a>
							<span class="jmeta">
								{#if brands.multiple && (job.brand || job.brand_name)}
									{brands.byId(job.brand ?? '')?.name ?? job.brand_name}<span class="dot">·</span>
								{/if}
								{job.video_name || 'no file'}{#if job.video_size}<span class="dot">·</span>{formatBytes(job.video_size)}{/if}
							</span>
							<span class="jposts">
								{#each jobTargets.filter((t) => t.job === job.id) as t (t.id)}
									<span class="jpost {t.status}" title="{t.platform}: {t.status}{t.error ? ` — ${t.error}` : ''}"
										>{#if isPlatformId(t.platform)}<PlatformIcon platform={t.platform} size={13} />{:else}{t.platform}{/if}</span
									>
								{/each}
							</span>
							<button
								class="del"
								class:armed={armed === job.id}
								onclick={() => remove(job)}
								disabled={deleting === job.id}
								title={armed === job.id ? 'Press again to delete it' : 'Delete this upload from the NAS (press twice)'}
								aria-label="Delete this upload"
							>
								{#if armed === job.id}Delete?{:else}
									<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"
										><path
											d="M3 4.5h10M6.5 4.5V3.2h3v1.3M4.4 4.5l.5 8h6.2l.5-8"
											fill="none"
											stroke="currentColor"
											stroke-width="1.4"
											stroke-linecap="round"
											stroke-linejoin="round"
										/></svg
									>
								{/if}
							</button>
						</div>
					</li>
				{/each}
			</ul>
		{/if}
	</details>

	<p class="foot">{footNote(view.platforms, combined || multi).join(' ')}</p>

	<!-- A phone's tap on a sum: each platform's part of it, under the number. -->
	{#if cell && cellInfo}
		<div
			class="cellpop"
			role="dialog"
			aria-label="{cellInfo.label} by platform"
			style:top={cell.at.top || undefined}
			style:bottom={cell.at.bottom || undefined}
			style:left={cell.at.left}
			style:width="{POP_WIDTH}px"
		>
			<p class="cptitle">{cellInfo.title}</p>
			<p class="cphead">
				<span>{cellInfo.label}</span>
				<strong>{cellInfo.sum}</strong>
			</p>
			{#if cellInfo.change}
				<p class="cpchange" class:down={cellInfo.change < 0}>
					{cellInfo.change > 0 ? '+' : ''}{whole.format(cellInfo.change)} since opened
				</p>
			{/if}
			{#each cellInfo.lines as line (line.platform)}
				<p class="cpline">
					<i style:background={PLATFORM_COLOURS[line.platform]}></i>
					<span class="cpname">{PLATFORMS[line.platform].label}</span>
					<span class="cpval">{line.value}</span>
				</p>
			{:else}
				<p class="cpline none">No platform in view has it</p>
			{/each}
			{#if cell.col === 'comments'}<p class="cpline none">{COMMENTS_ABOUT}</p>{/if}
		</div>
	{/if}
	<!-- An opened row's Info: everything the platform reports about its post. -->
	{#if info && infoRow && infoPost}
		{@const p = info.platform}
		{@const facts = factsFor(infoPost)}
		<div use:portal>
			<Modal
				bind:open={() => info !== null, (open) => { if (!open) info = null; }}
				title={PLATFORMS[p].label}
				subtitle="{shownTitle(infoRow)} · {releaseStamp(infoPost.at)}"
				width="620px"
			>
				{#if facts}
					<div class="groups">
						{#each facts as group (group.title)}
							<section>
								<h5>{group.title}</h5>
								<dl>
									{#each group.rows as [label, value] (label)}
										<dt>{label}</dt>
										<dd>{value}</dd>
									{/each}
								</dl>
							</section>
						{/each}
					</div>
					{@const full = p === 'youtube' ? fullRow(infoPost) : null}
					{#if full}
						<details class="raw">
							<summary>Everything the API returned</summary>
							<pre>{JSON.stringify(full.data, null, 2)}</pre>
						</details>
					{/if}
				{:else}
					<p class="none">{fullRows[infoPost.record] === 'failed' ? 'Could not read it.' : 'Reading…'}</p>
				{/if}
			</Modal>
		</div>
	{/if}
	<!-- A header's choice of what to sort by: every platform, or one. -->
	{#if sortMenu}
		{@const { key, label, anchor } = sortMenu}
		{#key key}
			<SortMenu
				{label}
				platforms={sortChoices(key)}
				current={sort === key ? sortedOn : undefined}
				{reversed}
				words={(p) => sortWords(key, sort === key && sortedOn === p ? !reversed : false)}
				{anchor}
				pick={(p) => {
					// Closed last: key and anchor are read from it.
					anchor.focus({ preventScroll: true });
					sortBy(key, p);
					sortMenu = null;
				}}
				close={() => (sortMenu = null)}
			/>
		{/key}
	{/if}
	<!-- Hovering a views gain: where the new views came from, beside the pointer. -->
	{#if gain && gainInfo}
		<div class="gainpop" style:left="{gainAt.left}px" style:top="{gainAt.top}px" bind:offsetWidth={gainW} bind:offsetHeight={gainH} aria-hidden="true">
			<p class="gptitle">{gainInfo.title}</p>
			<p class="gphead" class:down={gainInfo.change < 0}>
				<strong>{signedGain(gainInfo.change)}</strong> views since opened
			</p>
			{#each gainInfo.lines as line (line.platform)}
				<p class="gpline" class:up={(line.change ?? 0) > 0} class:down={(line.change ?? 0) < 0} class:zero={!line.change}>
					<i style:background={PLATFORM_COLOURS[line.platform]}></i>
					<span class="gpname">{PLATFORMS[line.platform].label}</span>
					<span class="gpval">{line.change === null ? 'new' : signedGain(line.change)}</span>
				</p>
			{/each}
		</div>
	{/if}
</div>

<svelte:window onpointerdown={onWindowPointer} onkeydown={onWindowKey} onwheel={endGain} />

{#if replacing}
	<ReplaceDialog post={replacing.post} title={replacing.title} releases={releases.filter((x) => x.group === replacing?.group)} onclose={() => (replacing = null)} />
{/if}

{#if rowMenu && menuRow && menuItems(menuRow).length > 0}
	{#key rowMenu}
		<RowMenu
			title={shownTitle(menuRow)}
			items={menuItems(menuRow)}
			x={rowMenu.x}
			y={rowMenu.y}
			sheet={rowMenu.sheet}
			close={closeMenu}
		/>
	{/key}
{/if}

{#if answer}
	<div class="answer" class:bad={answer.ok === false} role="status" use:portal>
		<span>{answer.message}</span>
		{#if answer.open}<a href="{base}{answer.open.href}">{answer.open.label}</a>{/if}
		<button aria-label="Close" onclick={() => (answer = null)}>×</button>
	</div>
{/if}

{#if naming}
	<ProductDialog {...naming} onclose={() => (naming = null)} />
{/if}

{#if moving}
	<MoveDialog {...moving} onmoved={() => {
			void projectPlaces.load(true).catch(() => {});
			void dashData.refresh();
		}} onclose={() => (moving = null)} />
{/if}

{#if covering}
	{@const acted = covering.acted}
	<CoverDialog ask={covering.ask} record={covering.record} upright={covering.upright} waiting={() => extensionCovers(acted)} onclose={() => (covering = null)} />
{/if}

{#if commenting}
	<CommentDialog title={commenting.title} keys={commenting.keys} onclose={() => (commenting = null)} />
{/if}

{#if renaming}
	<RenameDialog
		name={renaming.release.title}
		choices={renaming.choices}
		job={renaming.release.job}
		onclose={() => (renaming = null)}
	/>
{/if}

<style>
	/* As wide as the Upload page's content: the layout's own padding is the
	   only margin. */
	.page {
		width: 100%;
		max-width: none;
		margin: 0;
	}

	/* ---- the one row on top: filter, brands, accounts, read times ---- */

	.hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	.toolbar {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 10px 16px;
		margin-bottom: 14px;
		position: relative;
		z-index: 5;
	}

	/* Numbers from the last visit stand back until the fresh ones are in
	   (OutdatedTab says how old) — the counts and curves only, never a
	   platform's mark, which their brands forbid fading. */
	.row:not(.cols) .num.cell:not(.jcell),
	.row:not(.cols) .c-curve,
	.periods :global(.bignum) {
		transition: opacity 0.35s;
	}

	.item.old .num.cell:not(.jcell, .verdicts),
	.item.old .c-curve,
	.row.total.old .num.cell:not(.jcell),
	.uold .item .verdicts,
	.periods.old :global(.bignum) {
		opacity: 0.45;
	}

	/* A day read again lights up and cools down, as Settings → Other → Loading
	   says (app.css); what hangs on the whole timeframe does once that is in. */
	.item.lit .num.cell:not(.jcell, .verdicts),
	.row.total.lit .num.cell:not(.jcell),
	.ulit .item .verdicts {
		border-radius: 6px;
		animation: var(--glow-font), var(--glow-back);
	}

	.item.lit .c-curve,
	.periods.lit :global(.holdnum) {
		border-radius: 6px;
		animation: var(--glow-back);
	}

	.periods.lit :global(.bignum) {
		animation: var(--glow-font);
	}

	/* Not worked out from half a timeframe: three dots until all of it is in. */
	.total.waiting .num.cell,
	.total.waiting .vmeta,
	.verdicts.waiting {
		position: relative;
		visibility: hidden;
	}

	.total.waiting .num.cell::after,
	.verdicts.waiting::after {
		content: '…';
		position: absolute;
		inset: 0;
		visibility: visible;
		color: var(--text-faint);
	}

	/* As tall as the filter beside it. */
	.monthsbtn {
		flex: none;
		display: inline-flex;
		align-items: center;
		gap: 8px;
		height: 36px;
		padding: 0 13px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--bg-elev);
		font-size: 12.5px;
		font-weight: 560;
		color: var(--text-dim);
		transition: border-color 0.14s, color 0.14s;
	}

	.monthsbtn:hover {
		border-color: var(--pink-soft);
		color: var(--text);
	}

	.aside {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-left: auto;
	}

	/* Ratio View's box (Format Test's too), as tall as the icon buttons beside it: the switch, and
	   once on, the platforms after it — the box grows, its right edge staying. */
	.ratiobox {
		flex: none;
		display: flex;
		align-items: center;
		height: 32px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		transition: border-color 0.14s;
	}

	.ratiobox:hover,
	.ratiobox.on {
		border-color: var(--pink);
	}

	.ratioswitch {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		height: 30px;
		padding: 0 11px 0 8px;
		font: inherit;
		font-size: 12.5px;
		font-weight: 560;
		color: var(--text-dim);
		white-space: nowrap;
	}

	.ratioswitch:hover,
	.ratiobox.on .ratioswitch {
		color: var(--text);
	}

	.ratioplats {
		display: flex;
		align-items: center;
		gap: 3px;
		max-width: 0;
		overflow: hidden;
		opacity: 0;
		transition:
			max-width 0.16s,
			opacity 0.16s,
			padding 0.16s;
	}

	.ratiobox.on .ratioplats {
		max-width: 140px;
		padding: 0 4px 0 7px;
		border-left: 1px solid var(--border-strong);
		opacity: 1;
	}

	/* A platform shown is framed in pink; one taken out has a dashed frame, its
	   mark greyed only where its brand allows (PlatformIcon's `dim`). */
	.ratioplat {
		flex: none;
		display: grid;
		place-items: center;
		width: 26px;
		height: 24px;
		border: 1px dashed var(--border-strong);
		border-radius: 6px;
		transition:
			border-color 0.14s,
			background 0.14s;
	}

	.ratioplat:hover {
		border-color: var(--pink-soft);
	}

	.ratioplat.on {
		border-style: solid;
		border-color: var(--pink);
		background: var(--accent-grad-soft);
	}

	.track {
		position: relative;
		flex: none;
		width: 30px;
		height: 17px;
		border-radius: 999px;
		background: var(--surface-3);
		border: 1px solid var(--border-strong);
		transition:
			background 0.16s,
			border-color 0.16s;
	}

	.knob {
		position: absolute;
		top: 2px;
		left: 2px;
		width: 11px;
		height: 11px;
		border-radius: 999px;
		background: var(--text-dim);
		transition:
			transform 0.16s,
			background 0.16s;
	}

	.ratiobox.on .track {
		background: var(--accent-grad);
		border-color: transparent;
	}

	.ratiobox.on .knob {
		transform: translateX(13px);
		background: #fff;
	}

	@media (prefers-reduced-motion: reduce) {
		.ratiobox,
		.ratioplats,
		.ratioplat,
		.track,
		.knob {
			transition: none;
		}
	}

	/* Square icon buttons: the status, Edit and Refresh. */
	.icon {
		flex: none;
		width: 32px;
		height: 32px;
		padding: 0;
		border-radius: var(--radius-sm);
		color: var(--text-dim);
	}

	.icon:hover:not(:disabled) {
		color: var(--text);
	}

	.icon svg path,
	.icon svg circle {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.icon svg .dot,
	.icon svg .fill {
		fill: currentColor;
		stroke: none;
	}

	.ask {
		font-size: 16px;
		font-weight: 800;
		line-height: 1;
	}

	.refresh.spinning .glyph {
		animation: spin 0.9s linear infinite;
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.refresh.spinning .glyph {
			animation: none;
		}
	}

	/* The status colours: green all good, yellow a limit half used, orange
	   nearly used (or something to look at), red an error or a limit used up. */
	.info.ok,
	.sline.ok,
	.meter.ok {
		--level: var(--ok);
	}

	.info.half,
	.sline.half,
	.meter.half,
	.share.half {
		--level: #facc15;
	}

	.info.close,
	.sline.close,
	.meter.close,
	.share.close {
		--level: #fb923c;
	}

	.info.bad,
	.sline.bad,
	.meter.bad,
	.share.bad {
		--level: #ef4444;
	}

	.info,
	.info:hover:not(:disabled) {
		color: var(--level);
	}

	.info {
		border-color: color-mix(in srgb, var(--level) 40%, var(--border-strong));
	}

	.info:hover:not(:disabled),
	.status:focus-within .info {
		border-color: var(--level);
	}

	.status {
		position: relative;
	}

	.pop {
		position: absolute;
		top: calc(100% + 8px);
		right: 0;
		z-index: 30;
		display: grid;
		gap: 12px;
		width: min(410px, calc(100vw - 40px));
		padding: 12px 14px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface);
		box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
		font-size: 12px;
		color: var(--text-dim);
		font-variant-numeric: tabular-nums;
		opacity: 0;
		visibility: hidden;
		transform: translateY(-4px);
		transition:
			opacity 0.14s,
			transform 0.14s,
			visibility 0s 0.14s;
	}

	/* Bridges the gap to the icon, so the pointer can move onto the popup. */
	.pop::before {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		top: -9px;
		height: 9px;
	}

	.status:hover .pop,
	.status:focus-within .pop,
	.status.pinned .pop {
		opacity: 1;
		visibility: visible;
		transform: none;
		transition:
			opacity 0.14s,
			transform 0.14s;
	}

	.sline {
		display: grid;
		grid-template-columns: 13px minmax(0, 1fr);
		gap: 9px;
		align-items: start;
	}

	.sicon {
		display: flex;
		padding-top: 2px;
	}

	.sbody {
		display: grid;
		gap: 4px;
		min-width: 0;
	}

	.sbody p {
		margin: 0;
	}

	.shead {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 2px 6px;
	}

	.shead strong {
		color: var(--text);
		font-weight: 600;
	}

	.shead em {
		font-style: normal;
		color: var(--text-faint);
	}

	.sread {
		margin-left: auto;
		padding-left: 10px;
		font-size: 11px;
		color: var(--text-faint);
	}

	.serror,
	.snote {
		/* A stop's lines, one under the other. */
		white-space: pre-line;
		color: var(--level);
		line-height: 1.45;
	}

	.slimit {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.meter {
		flex: none;
		width: 64px;
		height: 5px;
		border-radius: 3px;
		background: var(--border);
		overflow: hidden;
	}

	.meter i {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: var(--level);
	}

	/* The share of a limit, coloured once it is worth a look, as the bars are. */
	.share.half,
	.share.close,
	.share.bad {
		color: var(--level);
	}

	/* The line above the costs, broken in the middle by the arrow that unfolds them. */
	.costfold {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		height: 16px;
		padding: 0;
		color: var(--text-faint);
	}

	.costfold::before,
	.costfold::after {
		content: '';
		flex: 1;
		height: 1px;
		background: var(--border);
	}

	.costfold svg {
		flex: none;
		fill: currentColor;
	}

	.costfold:hover {
		color: var(--text);
	}

	/* YouTube's units by what they went on: one grid, the rows its contents. */
	.costs {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto auto;
		gap: 2px 14px;
		font-size: 11.5px;
	}

	.crow {
		display: contents;
	}

	.crow span:nth-child(n + 2) {
		text-align: right;
		white-space: nowrap;
	}

	.chead span {
		font-size: 10.5px;
		color: var(--text-faint);
	}

	.crow.none span {
		color: var(--text-faint);
	}

	.crow.uploads span {
		padding-top: 5px;
	}

	/* The automatic reads have stopped: only a press reads YouTube now. */
	.refresh.manual {
		color: var(--warn);
		border-color: var(--warn);
		background: color-mix(in srgb, var(--warn) 12%, transparent);
	}

	.refresh.manual:hover:not(:disabled) {
		color: #fcd34d;
	}

	/* Nothing reads YouTube until the reset, so there is nothing to press. */
	.refresh.full,
	.refresh.full:disabled {
		color: #ef4444;
		border-color: #ef4444;
		background: color-mix(in srgb, #ef4444 12%, transparent);
		opacity: 1;
		cursor: not-allowed;
	}

	/* The ring takes the border's place, and the arrows make room for it. */
	.refresh.ringed {
		position: relative;
		border-color: transparent;
		background: none;
	}

	.refresh.ringed .glyph {
		width: 12px;
		height: 12px;
	}

	.refresh .ring {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		transform: rotate(-90deg);
	}

	/* On the circles: the icons' own stroke is set on every svg here. */
	.refresh .ring circle {
		fill: none;
		stroke: var(--border-strong);
		stroke-width: 2;
	}

	.refresh .ring .used {
		stroke: var(--text-dim);
		transition: stroke-dasharray 0.4s ease;
	}

	.banner {
		margin: 0 0 14px;
		padding: 11px 14px;
		border-radius: var(--radius);
		background: var(--surface);
		border: 1px solid var(--border);
		font-size: 12.5px;
		color: var(--text-dim);
	}

	.banner.bad {
		color: var(--danger);
		border-color: rgba(248, 113, 113, 0.4);
	}

	.banner a {
		color: var(--pink-soft);
	}

	.split span,
	.parts span,
	.sub span {
		display: inline-flex;
		align-items: center;
		gap: 5px;
	}

	i {
		display: inline-block;
		flex: none;
		width: 8px;
		height: 8px;
		border-radius: 2px;
	}

	/* ---- the period numbers ---- */

	h2 {
		margin: 0 0 8px;
		font-size: 11px;
		font-weight: 650;
		letter-spacing: 0.09em;
		text-transform: uppercase;
		color: var(--text-faint);
	}

	.sub {
		margin-left: 6px;
		font-size: 11px;
		font-weight: 500;
		letter-spacing: 0;
		text-transform: none;
		color: var(--text-faint);
	}

	/* The stat boxes: a row of them, each as wide as its numbers want, wrapping
	   only when the window is narrower than when they were placed. */
	.periods {
		position: relative;
		display: flex;
		flex-wrap: wrap;
		row-gap: 14px;
		margin-bottom: 14px;
		padding: 14px 0;
	}

	.periods.editingboxes {
		border-color: color-mix(in oklab, var(--pink) 45%, var(--border));
	}

	.boxtools {
		display: inline-flex;
		flex: none;
		gap: 2px;
		margin: -3px -6px 0 0;
	}

	.boxtool {
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		padding: 0;
		border: 1px solid transparent;
		border-radius: 6px;
		background: none;
		color: var(--text-faint);
		cursor: pointer;
	}

	.boxtool.grip {
		cursor: grab;
		touch-action: none;
	}

	.dragging .grip {
		cursor: grabbing;
		border-color: var(--pink);
		color: var(--text);
	}

	.boxtool:hover,
	.boxtool:focus-visible {
		border-color: var(--border-strong);
		background: var(--surface-2);
		color: var(--text);
	}

	.boxtool svg {
		width: 13px;
		height: 13px;
		fill: currentColor;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linecap: round;
	}

	.grip svg {
		stroke: none;
	}

	.addslot {
		position: relative;
		display: flex;
		flex: 0 0 auto;
		align-items: center;
		padding: 0 18px;
	}

	.addbox {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 34px;
		padding: 0 14px 0 10px;
		border: 1px dashed var(--border-strong);
		border-radius: 999px;
		background: var(--surface-2);
		color: var(--text-dim);
		font: inherit;
		font-size: 12.5px;
		cursor: pointer;
	}

	.addbox:hover,
	.addbox:focus-visible,
	.addbox[aria-expanded='true'] {
		border-style: solid;
		border-color: var(--pink);
		color: var(--text);
	}

	.addbox svg {
		width: 14px;
		height: 14px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
	}

	.boxpicker {
		position: absolute;
		top: calc(100% + 6px);
		right: 18px;
		z-index: 40;
		display: grid;
		gap: 2px;
		width: 340px;
		max-height: min(420px, 60vh);
		overflow-y: auto;
		padding: 6px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface);
		box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
	}

	.boxpicker.rightward {
		right: auto;
		left: 18px;
	}

	.boxpicker button {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 2px 10px;
		padding: 7px 10px;
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		color: var(--text);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}

	.boxpicker button:hover:not(:disabled),
	.boxpicker button:focus-visible {
		background: var(--surface-2);
	}

	.boxpicker button:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	.pickname {
		font-size: 13px;
		font-weight: 600;
	}

	.pickby {
		font-size: 11px;
		color: var(--warn);
	}

	.pickby.flock {
		color: var(--text-faint);
	}

	.picksum {
		grid-column: 1 / -1;
		font-size: 11px;
		line-height: 1.4;
		color: var(--text-faint);
	}

	.pickempty {
		margin: 6px 10px;
		font-size: 12px;
		color: var(--text-faint);
	}

	.picknew {
		margin-top: 4px;
		padding: 7px 10px;
		border-top: 1px solid var(--border);
		font-size: 12.5px;
		color: var(--pink);
		text-decoration: none;
	}

	.picknew:hover {
		text-decoration: underline;
	}


	.none {
		margin: 0;
		font-size: 12.5px;
		color: var(--text-faint);
	}

	/* ---- the list ---- */

	/* One grid for the whole list, which every row takes up as a subgrid, so a
	   column sized to its content is as wide as its widest cell in any row. */
	.list {
		/* The thumbnail's column, which the swap button in Edit mode sits beside. */
		--thumbcol: 64px;
		display: grid;
		/* Built from the layout (dashcolumns.ts): "vs usual" holds four platforms' marks. */
		grid-template-columns: var(--cols);
		column-gap: 12px;
		/* clip, not hidden: no scroll container, so the header sticks to the page's. */
		overflow: clip;
		padding: 0 16px;
	}

	.item,
	.line,
	.row {
		grid-column: 1 / -1;
		display: grid;
		grid-template-columns: subgrid;
	}

	/* A row reaches the card's edges; its padding puts the cells back on the list's grid. */
	.row {
		align-items: center;
		margin-inline: -16px;
		padding: 7px 16px;
		border: 0;
		border-top: 1px solid var(--border);
		background: none;
		color: inherit;
		font: inherit;
		text-align: left;
	}

	button.row {
		cursor: pointer;
	}

	button.row:hover,
	.item.open > .line > .row {
		background: var(--surface-2);
	}

	.jcell {
		display: flex;
		align-items: center;
		justify-content: center;
		text-align: center;
	}

	/* The product before a title, apart from it by colour. */
	.pname {
		color: #b7a3f7;
	}

	/* How many submissions a project's numbers are over. */
	.pill {
		margin-left: 8px;
		padding: 1px 8px;
		border: 1px solid var(--border-strong);
		border-radius: 999px;
		font-size: 11px;
		font-weight: 560;
		color: var(--text-dim);
	}

	.fold {
		display: inline-grid;
		place-items: center;
		width: 20px;
		height: 20px;
		margin: -2px 4px -2px -4px;
		border-radius: 5px;
		vertical-align: -4px;
		color: var(--text-dim);
	}

	.fold:hover {
		background: var(--surface-3);
		color: var(--text);
	}

	.fold svg {
		transition: transform 0.15s;
	}

	.fold.shut svg {
		transform: rotate(-90deg);
	}

	.fold path {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.lmark {
		display: inline-block;
		margin-right: 7px;
		vertical-align: -2px;
	}

	.lmark.nth {
		font-weight: 650;
		color: #b7a3f7;
		vertical-align: baseline;
	}

	/* A project's lines: set in, on a ground of their own, no border between a submission and its posts. */
	.item.nested > .line > .row {
		padding-block: 5px;
		background: var(--bg-elev);
	}

	.item.nested .vtitle {
		font-weight: 480;
	}

	.item.nested .vid {
		padding-left: 14px;
	}

	.item.nested2 .vid {
		padding-left: 34px;
	}

	.item.nested img.thumb,
	.item.nested span.thumb {
		width: 48px;
		height: 27px;
		margin-left: 16px;
	}

	.item.onepost .thumb {
		visibility: hidden;
	}

	.item.onepost > .line > .row {
		border-top-color: transparent;
	}

	.item.deletedpost .vtitle,
	.item.deletedpost .cell {
		color: var(--text-faint);
		text-decoration: line-through;
	}

	.item.deletedpost .fold,
	.item.deletedpost .lmark {
		text-decoration: none;
	}

	.psep {
		color: var(--text-faint);
	}

	.cmark {
		display: inline-flex;
		flex: none;
		color: var(--pink-soft);
	}

	/* In front of the product name, on the title's line. */
	.vtitle .cmark {
		margin-right: 6px;
		vertical-align: -3px;
	}

	.ctext {
		display: flex;
		gap: 9px;
		margin: 0 0 14px;
		color: var(--pink-soft);
		font-size: 13px;
		line-height: 1.5;
	}

	.ctext span {
		color: var(--text);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.ctext :global(svg) {
		flex: none;
		margin-top: 2px;
	}

	.jcell svg .box {
		fill: none;
		stroke: var(--border-strong);
		stroke-width: 1.4;
	}

	.jcell.on svg .box {
		fill: rgba(52, 211, 153, 0.16);
		stroke: rgba(52, 211, 153, 0.7);
	}

	.jcell svg .tick {
		fill: none;
		stroke: var(--ok);
		stroke-width: 1.9;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	/* The whole cell marks, not only the box in it. */
	.jcell.marking {
		position: relative;
	}

	.jcell.marking::before {
		content: '';
		position: absolute;
		inset: -14px -6px;
	}

	.jcell.marking:hover svg .box {
		stroke: var(--pink);
	}

	/* Edit mode looks as the Calendar's does: the button pink while armed, the
	   accent once on, and the banner in pink above the list. */
	.edit.armed {
		background: var(--pink-hot);
		border-color: transparent;
		color: #fff;
		box-shadow: 0 0 0 3px rgba(255, 46, 138, 0.25);
	}

	/* 20px clear on both sides (with the row's 8px gap): Ratio View before it, the status after. */
	.icon.edit {
		margin: 0 12px;
	}

	.edit.on {
		background: var(--accent-grad);
		border-color: transparent;
		color: #fff;
	}

	/* Pulses while a row's right-click menu is open outside Edit mode: it swells and fills pink
	   as a ring runs out from it. Without motion it stays filled. */
	/* What an extension's menu line answered. */
	.answer {
		position: fixed;
		right: 24px;
		bottom: calc(24px + var(--phone-bar));
		z-index: 90;
		display: flex;
		align-items: baseline;
		gap: 14px;
		max-width: min(520px, calc(100vw - 48px));
		padding: 12px 14px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface-3);
		box-shadow: var(--shadow);
		font-size: 13px;
		line-height: 1.45;
	}

	.answer.bad {
		border-color: var(--warn);
	}

	.answer a {
		flex: none;
		font-weight: 600;
		color: var(--pink-soft);
	}

	.answer button {
		padding: 0 4px;
		border: 0;
		background: none;
		color: var(--text-dim);
		font-size: 16px;
		cursor: pointer;
	}

	.edit.called {
		position: relative;
		z-index: 2;
		border-color: var(--pink);
		background: var(--pink-hot);
		color: #fff;
		box-shadow: 0 0 0 4px color-mix(in srgb, var(--pink-hot) 45%, transparent);
	}

	@media (prefers-reduced-motion: no-preference) {
		.edit.called {
			animation: edit-call 1.1s ease-out infinite;
		}
	}

	@keyframes edit-call {
		0% {
			transform: scale(1);
			box-shadow: 0 0 0 0 color-mix(in srgb, var(--pink-hot) 85%, transparent);
		}
		25% {
			transform: scale(1.22);
		}
		70% {
			transform: scale(1);
			box-shadow: 0 0 0 18px transparent;
		}
		100% {
			transform: scale(1);
			box-shadow: 0 0 0 18px transparent;
		}
	}

	.editbar {
		flex: 1 1 0;
		min-width: 0;
		/* 50px to the brands and to Ratio View: the toolbar's 16px gap and the rest. */
		margin: 0 34px;
		padding: 6px 14px;
		border-radius: var(--radius);
		background: var(--pink);
		color: var(--bg);
		font-size: 12.5px;
		font-weight: 500;
		line-height: 1.35;
	}

	.editbar strong {
		font-weight: 800;
		letter-spacing: 0.04em;
	}

	.editbar .bad {
		margin-left: 8px;
		padding: 1px 7px;
		border-radius: 6px;
		background: var(--bg);
		color: var(--danger);
	}

	/* Holds the swap button, over the row rather than in it. */
	.line {
		position: relative;
	}

	.editing .line.swappable .vid {
		padding-left: 32px;
	}

	.swap {
		position: absolute;
		top: 50%;
		left: calc(var(--thumbcol) + 12px);
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		transform: translateY(-50%);
		border: 1px solid var(--border-strong);
		border-radius: 7px;
		background: var(--surface);
		color: var(--text-dim);
	}

	.nothumb .swap {
		left: 0;
	}

	.swap:hover {
		border-color: var(--pink);
		color: var(--text);
	}

	.swap svg path {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.4;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.nothumb .details {
		padding-left: 16px;
	}

	.editbar .undo {
		margin-left: 8px;
		padding: 1px 4px 1px 8px;
		border-radius: 6px;
		background: var(--bg);
		color: var(--text);
	}

	.editbar .undo button {
		margin-left: 4px;
		padding: 0 4px;
		font: inherit;
		font-weight: 700;
		color: var(--pink-soft);
	}

	.rnote {
		font-weight: 650;
	}

	.rnote.wait {
		color: var(--pink-soft);
	}

	.rnote.bad {
		color: var(--warn);
	}

	/* A running format test's colour washes its videos' rows, at 8 % (formattest.ts). */
	.item.ftest > .line > .row {
		background: color-mix(in srgb, var(--ftint) 8%, transparent);
	}

	.item.ftest > .line > button.row:hover,
	.item.ftest.open > .line > .row {
		background: color-mix(in srgb, var(--ftint) 14%, var(--surface-2));
	}

	.ftag {
		color: var(--ftint);
		font-weight: 560;
	}

	.ftedit {
		flex: none;
		display: grid;
		place-items: center;
		width: 31px;
		height: 30px;
		border-left: 1px solid var(--border-strong);
		color: var(--text-dim);
	}

	.ftedit:hover,
	.ftedit.on {
		color: var(--text);
	}

	.ftedit svg path {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.ftdots {
		display: inline-flex;
		gap: 3px;
	}

	.ftdots i {
		width: 7px;
		height: 7px;
		border-radius: 50%;
	}

	/* A group's colour (a local scope's, see extensions.ts) washes its rows. */
	.item.tinted > .line > .row {
		background: color-mix(in srgb, var(--tint) 13%, transparent);
	}

	.item.tinted > .line > button.row:hover,
	.item.tinted.open > .line > .row {
		background: color-mix(in srgb, var(--tint) 22%, var(--surface-2));
	}

	/* Sticks to the window's top once scrolled past, over the rows and an
	   opened row's player. A sticky box stops at the page's padding (30px on
	   <main>), hence the negative top. */
	.row.cols {
		position: sticky;
		top: -30px;
		z-index: 10;
		border-top: 0;
		padding-top: 10px;
		padding-bottom: 8px;
		background: var(--surface);
	}

	/* Moved by hand instead (`headShift`). */
	.sideways .row.cols {
		position: relative;
		top: 0;
	}

	/* A shadow, not a border: the rows under it must not move. */
	.stuck .row.cols {
		box-shadow:
			0 1px 0 var(--border-strong),
			0 6px 14px rgba(0, 0, 0, 0.35);
	}

	.colhead {
		padding: 0;
		font: inherit;
		font-size: 10.5px;
		font-weight: 650;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--text-faint);
		text-align: right;
		white-space: nowrap;
	}

	.colhead.left,
	.colhead.plain {
		text-align: left;
	}

	button.colhead:hover,
	.colhead.on {
		color: var(--text);
	}

	.arrow {
		margin-left: 3px;
		color: var(--pink-soft);
	}

	/* The platform the column is sorted by, before its arrow. */
	.sortmark {
		display: inline-block;
		height: 11px;
		margin-left: 5px;
		line-height: 0;
		vertical-align: -1px;
	}

	.row.total {
		background: var(--surface-2);
	}

	.row.total .cell {
		color: var(--text);
		font-weight: 600;
	}

	.thumb {
		display: block;
		width: 64px;
		height: 36px;
		object-fit: cover;
		border-radius: 6px;
		background: var(--surface-3);
	}

	.thumb.blank {
		display: grid;
		place-items: center;
		color: var(--text-faint);
	}

	.vid {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.vtitle {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 13px;
		font-weight: 570;
	}

	/* Total's line, with the title search beside it. */
	.vhead {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}

	.vhead .vtitle {
		flex: none;
	}

	/* The field's size and its icon's place, so opening it moves nothing. */
	.tsearchbtn {
		display: flex;
		align-items: center;
		gap: 6px;
		flex: 0 1 260px;
		min-width: 0;
		height: 24px;
		padding: 0 7px;
		border: 1px solid transparent;
		border-radius: 6px;
		font-size: 12px;
		font-weight: 450;
		color: var(--text-faint);
		transition: color 0.15s, background 0.15s, border-color 0.15s;
	}

	.tsearchbtn svg {
		flex: none;
	}

	.tsearchbtn:hover,
	.tsearchbtn:focus-visible {
		background: var(--bg-elev);
		border-color: var(--border-strong);
	}

	.tsearchbtn:hover svg,
	.tsearchbtn:focus-visible svg {
		color: var(--text);
	}

	.tsearchhint {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		opacity: 0;
		transition: opacity 0.15s;
	}

	.tsearchbtn:hover .tsearchhint,
	.tsearchbtn:focus-visible .tsearchhint {
		opacity: 1;
	}

	.tsearch {
		position: relative;
		display: flex;
		align-items: center;
		flex: 0 1 260px;
		min-width: 0;
		color: var(--text-faint);
	}

	.tsearch svg {
		position: absolute;
		left: 8px;
		pointer-events: none;
	}

	.tsearch input {
		width: 100%;
		height: 24px;
		padding: 0 24px 0 25px;
		font-size: 12px;
		font-weight: 450;
		color: var(--text);
		background: var(--bg-elev);
		border: 1px solid var(--border-strong);
		border-radius: 6px;
	}

	.tsearch input:focus {
		outline: none;
		border-color: var(--pink);
		box-shadow: 0 0 0 3px rgba(255, 77, 158, 0.14);
	}

	.tsearch input::placeholder {
		color: var(--text-faint);
	}

	.tsearch input::-webkit-search-cancel-button {
		display: none;
	}

	.tclear {
		position: absolute;
		right: 3px;
		width: 18px;
		height: 18px;
		border-radius: 4px;
		display: grid;
		place-items: center;
		font-size: 14px;
		line-height: 1;
		color: var(--text-faint);
	}

	.tclear:hover {
		color: var(--text);
		background: var(--surface-3);
	}

	/* What the search matched in a title. */
	.vtitle mark {
		color: inherit;
		background: rgba(255, 77, 158, 0.28);
		border-radius: 2px;
	}

	/* Wraps rather than cutting off what comes last, an extension's words or the format test. */
	.vmeta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		row-gap: 2px;
		min-width: 0;
		overflow: hidden;
		white-space: nowrap;
		font-size: 11px;
		color: var(--text-faint);
	}

	.dot {
		margin: 0 5px;
		opacity: 0.5;
	}

	.marks {
		display: inline-flex;
		gap: 3px;
	}

	.mark {
		display: inline-flex;
	}

	/* An extension's own words (videoNote). */
	.own {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		font-weight: 600;
		color: var(--text-dim);
	}

	.ownicon {
		flex: none;
		fill: currentColor;
	}

	.own .faint {
		opacity: 0.65;
	}

	.ownask {
		font-weight: 750;
		color: var(--warn);
	}

	.ownsign {
		flex: none;
		fill: none;
		stroke: var(--danger);
		stroke-width: 2.4;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.ownsign.ok {
		stroke: var(--ok);
	}

	.group {
		font-weight: 600;
		color: var(--text-dim);
	}

	.priv {
		text-transform: capitalize;
		color: #cfa8fb;
	}

	.priv.private {
		color: var(--danger);
	}

	.trial {
		font-weight: 650;
		color: var(--text-dim);
	}

	.hid {
		font-weight: 650;
		color: var(--warn);
	}

	/* A hidden video, shown by the filter or while editing: its picture and
	   title fade. Never the platform marks — their brands forbid greying them. */
	.item.hiddenvideo img.thumb {
		opacity: 0.4;
	}

	.item.hiddenvideo .vtitle {
		color: var(--text-faint);
	}

	.cell {
		font-size: 12.5px;
		color: var(--text-dim);
		white-space: nowrap;
	}

	.num {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}

	/* A column as wide as its widest cell keeps some room before it, so its
	   numbers never run on from the column to its left. */
	.row > .fit {
		padding-left: 12px;
	}

	/* The skip rate: a lone platform's behind its dot, as the counters have under their sums. */
	.row.total .skip,
	.skip .one {
		display: inline-flex;
		align-items: center;
		justify-content: flex-end;
		gap: 5px;
	}

	.skip i {
		width: 6px;
		height: 6px;
	}

	.skip.none,
	.eng.none {
		color: var(--text-faint);
	}

	/* ---- Ratio View: a heatmap, each platform's cells on tracks of their own ---- */

	/* A column's cells, one per platform: a subgrid over the list's tracks, so
	   each platform's cells line up down the list. More room before a column
	   than between its platforms. */
	.pcells {
		display: grid;
		grid-template-columns: subgrid;
		column-gap: 6px;
		padding-left: 14px;
		font-size: 12px;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	/* After the title and right after a line, the list's gap is room enough. */
	.pcells.c-usual,
	.bench + .pcells {
		padding-left: 0;
	}

	/* The title's column takes what the platforms' numbers leave: a title
	   longer than that wraps rather than being cut, and the meta line fills
	   the column and is cut, rather than widening it. */
	.ratio .vtitle {
		white-space: normal;
		overflow-wrap: anywhere;
	}

	.ratio .vmeta {
		width: 0;
		min-width: 100%;
	}

	/* A window too narrow for every platform's cells scrolls the list
	   sideways rather than cutting columns off. */
	.list.sideways {
		overflow-x: auto;
		overflow-y: hidden;
	}

	/* One platform's number, coloured by how it stands against that platform's
	   usual: green better, amber worse — the colours of vs usual — plain about
	   usual, dashed under 100 views. The marks in the header say which
	   platform a column of cells is; the cells never take a platform's colour. */
	.hcell {
		display: flex;
		align-items: center;
		justify-content: center;
		min-width: 54px;
		height: 24px;
		padding: 0 8px;
		border-radius: 6px;
		background: var(--surface-2);
		color: var(--text-dim);
	}

	.hcell.up {
		background: color-mix(in srgb, var(--ok) 18%, transparent);
		color: var(--ok);
		font-weight: 650;
	}

	.hcell.down {
		background: color-mix(in srgb, var(--warn) 16%, transparent);
		color: var(--warn);
		font-weight: 650;
	}

	.hcell.none {
		color: var(--text-faint);
	}

	.hcell.few {
		background: none;
		border: 1px dashed var(--border-strong);
		color: var(--text-faint);
	}

	.hcell.absent {
		background: none;
	}

	/* The usual row: what the colours are measured against. */
	.hcell.base {
		background: none;
		border: 1px solid var(--border-strong);
		color: var(--text);
		font-weight: 600;
	}

	/* What the colours mean, over the list. */
	.ratiolegend {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px 18px;
		margin: 0 0 10px 2px;
		font-size: 11.5px;
		color: var(--text-dim);
	}

	.ratiolegend > span {
		display: inline-flex;
		align-items: center;
		gap: 7px;
	}

	.ratiolegend .hcell {
		min-width: 0;
		width: 20px;
		height: 13px;
		padding: 0;
		border-radius: 4px;
	}

	.ratiolegend .hint {
		color: var(--text-faint);
	}

	/* A line after the reach, the likes and the comments, through every row
	   from its top border to its bottom, in the rows' own border colour. */
	.bench {
		align-self: stretch;
		margin-block: -7px;
		background: var(--border);
	}

	/* The header: each column's name on its first line, and under it a sort
	   per platform, over that platform's cells. */
	.ratio .row.cols {
		align-items: start;
	}

	.phead {
		row-gap: 6px;
	}

	.phead .pgroup {
		grid-column: 1 / -1;
	}

	/* Centred over its platform's cells. */
	.psort {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 4px;
		padding: 2px 4px;
		border-radius: 5px;
		font-size: 11px;
		font-weight: 650;
		transition: background 0.14s;
	}

	.psort:hover {
		background: var(--surface-3);
	}

	.psort.on {
		background: var(--accent-grad-soft);
		box-shadow: inset 0 0 0 1px var(--pink);
	}

	.psort .arrow {
		margin-left: 0;
	}

	.row.cols .bench {
		margin-top: -10px;
		margin-bottom: -8px;
	}

	/* Between the total and the first video, a heavier line than between the
	   videos, in both views: the totals read apart from the rows under them. */
	.row.total + .item > .line > .row {
		border-top: 2px solid var(--text-faint);
	}

	.cell.up {
		color: var(--ok);
		font-weight: 600;
	}

	.cell.down {
		color: var(--danger);
	}

	.delta {
		margin-left: 4px;
		font-size: 10.5px;
		font-weight: 600;
	}

	.delta::before {
		content: '(';
	}

	.delta::after {
		content: ')';
	}

	.stack {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 1px;
	}

	.stack.main {
		color: var(--text);
		font-weight: 600;
	}

	/* Wraps only where a column has a fixed width too narrow for it (below 1200 px). */
	.parts {
		display: inline-flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 1px 7px;
		font-size: 10.5px;
		font-weight: 500;
		color: var(--text-faint);
	}

	.parts i {
		width: 6px;
		height: 6px;
	}

	/* Right-bound like every other column: the curve is narrower than its column. */
	.spark {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		min-width: 0;
	}

	/* A platform's square and, after it, how the video stands there against usual;
	   on top, every platform together, its arrow and by how much. */
	.judged {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		color: var(--text-dim);
	}

	.judged.overall {
		gap: 5px;
		font-weight: 600;
	}

	.parts .judged {
		gap: 4px;
	}

	.judged svg {
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.judged.ahead {
		color: var(--ok);
	}

	.judged.behind {
		color: var(--warn);
	}

	.judged.none {
		color: var(--text-faint);
		opacity: 0.7;
	}

	.empty {
		grid-column: 1 / -1;
		margin: 0 -16px;
		padding: 16px;
		border-top: 1px solid var(--border);
		font-size: 12.5px;
		color: var(--text-faint);
	}

	/* ---- an opened row ---- */

	.details {
		grid-column: 1 / -1;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
		gap: 12px 28px;
		margin-inline: -16px;
		padding: 10px 16px 18px 92px;
		border-top: 1px dashed var(--border);
		background: var(--surface-2);
	}

	/* The player beside the curve, across the top of an opened row. */
	.lead {
		grid-column: 1 / -1;
		display: grid;
		grid-template-columns: auto minmax(0, 980px);
		align-items: start;
		gap: 14px 28px;
		padding-top: 6px;
	}

	/* An upright player leaves more room: the curve ends where it does beside a wide one (WIDE − an upright width, storedcopy.ts). */
	.lead.upright {
		grid-template-columns: auto minmax(0, 1214px);
	}

	.chart {
		min-width: 0;
	}

	h4 {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 6px;
		margin: 6px 0 8px;
		font-size: 11px;
		font-weight: 650;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--text-faint);
	}

	h4 .sub {
		display: inline-flex;
		flex-wrap: wrap;
		gap: 10px;
	}

	.dash {
		font-style: italic;
	}

	.groups {
		display: grid;
		gap: 6px;
	}

	h5 {
		margin: 6px 0 4px;
		font-size: 10.5px;
		font-weight: 650;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--text-faint);
	}

	dl {
		display: grid;
		grid-template-columns: max-content minmax(0, 1fr);
		gap: 3px 12px;
		margin: 0;
		font-size: 12px;
	}

	dt {
		color: var(--text-dim);
		white-space: nowrap;
	}

	dd {
		margin: 0;
		color: var(--text);
		overflow-wrap: anywhere;
		white-space: pre-line;
	}

	.raw {
		margin-top: 10px;
		font-size: 12px;
		color: var(--text-dim);
	}

	.raw summary {
		cursor: pointer;
	}

	.raw pre {
		max-height: 360px;
		overflow: auto;
		margin: 8px 0 0;
		padding: 12px;
		border-radius: var(--radius-sm);
		background: var(--surface);
		font-family: var(--mono);
		font-size: 11px;
		line-height: 1.45;
	}

	/* ---- stored on the NAS ---- */

	.nas {
		margin-top: 14px;
		padding: 0;
		overflow: hidden;
	}

	.nas summary {
		display: flex;
		align-items: baseline;
		gap: 4px;
		padding: 13px 16px;
		cursor: pointer;
		list-style: none;
	}

	.nas summary::-webkit-details-marker {
		display: none;
	}

	.nas summary::before {
		content: '›';
		margin-right: 6px;
		color: var(--text-faint);
		transition: transform 0.15s;
	}

	.nas[open] summary::before {
		transform: rotate(90deg);
	}

	.nas summary h2 {
		margin: 0;
	}

	.nas > .none,
	.nas > .banner {
		margin: 0 16px 14px;
	}

	.jobs {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.jobhead {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto 64px;
		align-items: center;
		gap: 12px;
		padding: 7px 16px;
		border-top: 1px solid var(--border);
		font-size: 12.5px;
	}

	.jtitle {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--text);
		text-decoration: none;
	}

	.jtitle:hover {
		color: var(--pink-soft);
	}

	.jmeta {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 11.5px;
		color: var(--text-faint);
	}

	.jposts {
		display: inline-flex;
		gap: 6px;
	}

	.jpost {
		display: inline-flex;
		padding: 2px;
		border-radius: 5px;
		box-shadow: inset 0 -2px 0 var(--border-strong);
	}

	.jpost.published,
	.jpost.scheduled {
		box-shadow: inset 0 -2px 0 var(--ok);
	}

	.jpost.failed {
		box-shadow: inset 0 -2px 0 var(--danger);
	}

	.jpost.pending,
	.jpost.publishing {
		box-shadow: inset 0 -2px 0 var(--warn);
	}

	.del {
		justify-self: end;
		display: grid;
		place-items: center;
		min-width: 26px;
		height: 26px;
		padding: 0 6px;
		border-radius: 7px;
		font-size: 11px;
		font-weight: 650;
		color: var(--text-faint);
	}

	.del:hover:not(:disabled),
	.del.armed {
		background: rgba(248, 113, 113, 0.14);
		color: var(--danger);
	}

	.foot {
		margin: 14px 2px 0;
		font-size: 11px;
		line-height: 1.5;
		color: var(--text-faint);
	}

	/* ---- narrower ---- */

	@media (max-width: 1200px) {
		.list {
			--thumbcol: 56px;
			grid-template-columns: var(--cols-mid);
		}
		/* Fixed widths here (dashcolumns.ts): each platform's numbers wrap instead. */
		.row > .fit {
			padding-left: 0;
		}
		.details {
			padding-left: 16px;
		}
	}

	@media (max-width: 960px) {
		.lead,
		.lead.upright {
			grid-template-columns: minmax(0, 1fr);
		}
	}

	@media (max-width: 760px) {
		.aside {
			margin-left: 0;
		}
		.pop {
			right: auto;
			left: 0;
		}
		.periods {
			flex-direction: column;
		}
		.list {
			--thumbcol: 48px;
			grid-template-columns: var(--cols-narrow);
		}
		.thumb {
			width: 48px;
			height: 27px;
		}
	}

	/* Likes, comments and the skip rate go below 1200px, more below 760px; an
	   opened row still lists them. Not on a phone, which has its own set. */
	@media (min-width: 641px) and (max-width: 1200px) {
		/* The total row's too, which `.row.total .skip` would otherwise show. */
		.row > .midoff,
		.row.total > .midoff {
			display: none;
		}
	}

	@media (min-width: 641px) and (max-width: 760px) {
		.row > .narrowoff,
		.row.total > .narrowoff {
			display: none;
		}
	}

	/* ---- on a phone (stores/phone.svelte.ts, the same 640px) ---- */

	/* Drawn only on a phone: a row's first line and its date, the header's
	   marks, the one brand button, the popup a tapped sum opens. */
	.mline,
	.mdate,
	.hicon {
		display: none;
	}

	.cellpop {
		position: fixed;
		z-index: 40;
		display: grid;
		gap: 5px;
		padding: 10px 12px 11px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface);
		box-shadow: 0 12px 32px rgba(0, 0, 0, 0.55);
		font-size: 12.5px;
		color: var(--text-dim);
		font-variant-numeric: tabular-nums;
	}

	.cellpop p {
		margin: 0;
	}

	.cptitle {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 11px;
		color: var(--text-faint);
	}

	.cphead {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 16px;
		padding-bottom: 5px;
		border-bottom: 1px solid var(--border);
		font-weight: 600;
		color: var(--text);
	}

	.cphead strong {
		font-size: 15px;
	}

	.cpchange {
		margin-top: -3px !important;
		text-align: right;
		font-size: 11px;
		font-weight: 600;
		color: var(--ok);
	}

	.cpchange.down {
		color: var(--danger);
	}

	.cpline {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.cpline i {
		width: 8px;
		height: 8px;
	}

	.cpname {
		flex: 1;
	}

	.cpval {
		color: var(--text);
		font-weight: 560;
	}

	.cpline.none {
		color: var(--text-faint);
	}

	.gainpop {
		position: fixed;
		z-index: 41;
		display: grid;
		gap: 4px;
		min-width: 160px;
		max-width: 260px;
		padding: 8px 11px 9px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface);
		box-shadow: 0 10px 28px rgba(0, 0, 0, 0.55);
		font-size: 12px;
		color: var(--text-dim);
		font-variant-numeric: tabular-nums;
		pointer-events: none;
	}

	.gainpop p {
		margin: 0;
	}

	.gptitle {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 11px;
		color: var(--text-faint);
	}

	.gphead {
		padding-bottom: 4px;
		border-bottom: 1px solid var(--border);
	}

	.gphead strong {
		font-size: 14px;
		color: var(--ok);
	}

	.gphead.down strong {
		color: var(--danger);
	}

	.gpline {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.gpline i {
		width: 8px;
		height: 8px;
	}

	.gpname {
		flex: 1;
	}

	.gpval {
		font-weight: 600;
		color: var(--text);
	}

	.gpline.up .gpval {
		color: var(--ok);
	}

	.gpline.down .gpval {
		color: var(--danger);
	}

	.gpline.zero .gpval {
		color: var(--text-faint);
		font-weight: 500;
	}

	@media (max-width: 640px) {
		/* <main> has no padding on top on a phone, so the list's header sticks to its very edge. */
		.page {
			padding-top: 12px;
		}
		/* The toolbar: the filter's funnel, then the status and Refresh at the right. */
		.toolbar {
			flex-wrap: nowrap;
			gap: 8px;
			margin-bottom: 10px;
		}
		.ratiobox,
		.edit,
		.periods {
			display: none;
		}
		.aside {
			margin-left: auto;
			gap: 4px;
		}
		.icon {
			width: 34px;
			height: 34px;
		}
		.pop {
			left: auto;
			right: -38px;
			width: calc(100vw - 16px);
		}
		/* The list: the date and the sums on the grid, each row's title on a line of its own above them. */
		.list {
			grid-template-columns: var(--cols-phone);
			column-gap: 6px;
			padding: 0 10px;
			/* clip, not hidden: no scroll container, so the header sticks to the Dashboard's. */
			overflow: clip;
		}
		.row {
			margin-inline: -10px;
			padding: 7px 10px;
			row-gap: 4px;
			/* Held, it opens its menu: nothing for the phone to select or offer. */
			user-select: none;
			-webkit-user-select: none;
			-webkit-touch-callout: none;
			/* Holds the lines between columns (below): under the row's
			   words, and no taller than the row. */
			isolation: isolate;
			overflow: clip;
		}
		.row > .phoneoff,
		.row.total > .phoneoff,
		button.row > .c-video,
		.row.cols > .c-video,
		.parts,
		.delta,
		.swap {
			display: none;
		}
		.mdate {
			display: block;
			min-width: 0;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
			font-size: 11.5px;
			font-variant-numeric: tabular-nums;
			color: var(--text-dim);
		}
		.micons {
			display: inline-flex;
			gap: 4px;
			margin-left: 1px;
			vertical-align: -2px;
		}
		.mnote {
			flex: none;
			margin-left: auto;
			font-size: 11px;
		}
		/* Someone wrote something: worth a look. */
		.some.stack {
			font-weight: 700;
			color: var(--pink);
		}
		.row > .mline,
		.row.total > .c-video {
			grid-row: 1;
			grid-column: 1 / -1;
		}
		button.row > :not(.mline),
		.row.total > :not(.c-video) {
			grid-row: 2;
		}
		.row.total > .c-video {
			flex-direction: row;
			align-items: center;
			gap: 10px;
		}
		.row.total .vhead {
			flex: 1;
		}
		.row.total .vmeta {
			flex: none;
			font-size: 11.5px;
			color: var(--text-dim);
		}
		.mline {
			display: flex;
			align-items: center;
			gap: 8px;
			min-width: 0;
		}
		.mthumb {
			flex: none;
			width: 36px;
			height: 20px;
			object-fit: cover;
			border-radius: 4px;
			background: var(--surface-3);
		}
		.mtext {
			min-width: 0;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
			font-size: 13px;
		}
		.mproduct {
			font-weight: 700;
			color: var(--pink-soft);
		}
		.mtext .vtitle {
			font-weight: 500;
		}
		/* A sum is a tap target: at least a thumb's width, its column no
		   narrower. Every column's value sits in its middle, under the mark. */
		.row > .num {
			min-width: 40px;
		}
		.row > .fit {
			padding-left: 0;
		}
		.num {
			text-align: center;
		}
		.stack {
			align-items: center;
		}
		.row.total .skip,
		.skip .one {
			justify-content: center;
		}

		/* A line between two columns, so a number is easily told to its
		   column: down the whole header, and in a row down its numbers only,
		   never through the name above them. Drawn by the column to its
		   right, in the middle of the gap. */
		.row > :not(.mline, .c-video, .phoneoff) {
			position: relative;
		}
		.row > :not(.mline, .c-video, .phoneoff)::before {
			content: '';
			position: absolute;
			z-index: -1;
			top: -2px;
			bottom: -100px;
			left: -3px;
			width: 1px;
			background: var(--border);
			pointer-events: none;
		}
		.row.cols > :not(.mline, .c-video, .phoneoff)::before {
			top: -100px;
		}
		.row > :nth-child(1 of :not(.mline, .c-video, .phoneoff))::before {
			content: none;
		}
		.cell {
			font-size: 12px;
		}
		/* Which platform is in the popup now. */
		.skip i {
			display: none;
		}
		.stack.main {
			font-weight: 650;
		}

		/* The header: a mark over each column (an eye for views, a thumb for
		   likes…), the word in its tooltip. It sticks to the top once
		   scrolled past. The marks set no column's width — the numbers do. */
		.row.cols {
			top: 0;
			padding-top: 9px;
			padding-bottom: 7px;
		}
		.row.cols > .colhead:not(.phoneoff, .c-video) {
			display: flex;
			align-items: center;
			justify-content: center;
			width: 0;
			min-width: 100%;
			font-size: 11px;
		}
		.row.cols > .colhead.left {
			justify-content: flex-start;
		}
		/* Its mark stands at the left, over the dates. */
		.row.cols > .mdate .arrow {
			left: 18px;
		}
		.row.cols > .mdate {
			display: flex;
			overflow: visible;
		}
		.hicon {
			fill: none;
			stroke: currentColor;
			stroke-width: 1.4;
			stroke-linecap: round;
			stroke-linejoin: round;
		}
		.row.cols .hname {
			display: none;
		}
		.row.cols .hicon {
			display: block;
			flex: none;
		}
		.row.cols .sortmark {
			position: absolute;
			right: calc(50% + 10px);
			margin: 0;
		}
		/* The sort arrow beside the mark, not pushing it off the middle. */
		.row.cols .arrow {
			position: absolute;
			left: calc(50% + 9px);
			margin: 0;
		}

		.details {
			margin-inline: -10px;
			padding: 10px 10px 16px;
			grid-template-columns: minmax(0, 1fr);
		}
	}

	/* The narrowest phones: room for all four platforms beside the date. */
	@media (max-width: 374px) {
		.row > .num {
			min-width: 36px;
		}
		.mdate {
			font-size: 11px;
		}
		.micons {
			gap: 3px;
		}
	}
</style>
