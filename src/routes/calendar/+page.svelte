<script lang="ts">
	import WeekCalendar from '$lib/components/WeekCalendar.svelte';
	import PhoneCalendar from '$lib/components/PhoneCalendar.svelte';
	import { phone } from '$lib/stores/phone.svelte';
	import PostCard from '$lib/components/PostCard.svelte';
	import DaysSelect from '$lib/components/DaysSelect.svelte';
	import { EDIT_ICON, REFRESH_ICON } from '$lib/toolicons';
	import UploadTip from '$lib/components/UploadTip.svelte';
	import { gonePosts } from '$lib/stores/goneposts.svelte';
	import { goneByLink } from '$lib/goneposts';
	import PostActionsMenu from '$lib/components/PostActionsMenu.svelte';
	import { actOnPosts, joinSubmission, leaveSubmission, listTargets, rescheduleTargets, subscribeTargets, toInstant } from '$lib/repo';
	import { readRequest, type PostAction } from '$lib/postactions';
	import { uploadEdit } from '$lib/stores/uploadedit.svelte';
	import { goto } from '$app/navigation';
	import { base } from '$app/paths';
	import { MoveRefused, isMoving, landReason, lockReason, moveRefusal } from '$lib/reschedule';
	import { isPlatformId, PLATFORMS, PLATFORM_IDS } from '$lib/platforms';
	import { general } from '$lib/stores/general.svelte';
	import { productLabel } from '$lib/product';
	import { addDays, dayStart, isoDate, makeTime, minuteOf } from '$lib/format';
	import DeviceGate from '$lib/components/DeviceGate.svelte';
	import OutdatedTab from '$lib/components/OutdatedTab.svelte';
	import { isOld, keepLarge, keptLarge } from '$lib/pagecache';
	import { brands } from '$lib/stores/brands.svelte';
	import { DaysShown } from '$lib/stores/daysshown.svelte';
	import type { PlatformId, UploadTarget } from '$lib/types';
	import { isCampaignUpload, isPaid, isTrialPost, markOptions } from '$lib/postmarks';
	import { TRIALS_SETTING } from '$lib/trialreel';
	import { colourHex } from '$lib/formattest';
	import { jestrMark, jestrOn } from '$lib/extensions';
	import { settings } from '$lib/stores/settings.svelte';
	import { videoTodo } from '$lib/stores/videotodo.svelte';
	import { formatTests } from '$lib/stores/formattests.svelte';
	import { jestrCampaigns } from '$lib/stores/jestrcampaigns.svelte';

	brands.load();
	// Which brands have trial reels.
	settings.load();

	// Whose releases are shown: any brands, every one to begin with — looking at
	// every brand's week is the point of a calendar. The filter from before the
	// sidebar's selector ('' for all) is taken over once.
	try {
		const old = localStorage.getItem('flock.calendar.brand');
		if (old !== null) {
			brands.seed('calendar', old ? [old] : 'all');
			localStorage.removeItem('flock.calendar.brand');
		}
	} catch {
		// Private windows and blocked site data throw; it then starts on every brand.
	}
	brands.enter('calendar', { mode: 'many', startAll: true });

	// Everything ever scheduled, from PocketBase — not just the upload in
	// progress. Opens read-only: these rows are already committed, so moving one
	// is gated behind the two-press Edit button below. What may move, and
	// where to, is reschedule.ts's call — the same rules the write checks.
	interface Entry {
		id: string;
		/** The upload it belongs to: its posts in one hour share a box. */
		job: string;
		date: string;
		time: string;
		platform: PlatformId;
		title: string;
		description: string;
		status: UploadTarget['status'];
		/** As stored, for the move rules; `date` and `time` are its local reading. */
		scheduled_at: string;
		/** The worker's record, with the time a platform was handed (reschedule.ts). */
		handle: unknown;
		/** A release now or a delete the worker has yet to carry out (postactions.ts). */
		request: unknown;
		remote_url: string;
		/**
		 * Its slot is behind us (or it was called off): its upload's box recedes
		 * as history. An upcoming post YouTube already holds is not past.
		 */
		past: boolean;
		/**
		 * The job's brand; empty once that brand was deleted. The name is the one
		 * snapshotted with the job, shown only after a deletion — a living
		 * brand is shown by its current name, so a rename reaches old cards too.
		 */
		brand: string;
		brandName: string;
		/** The upload's product name as stored; shown under its box while editing, or always (Settings → Other; productLabel); '' for none. */
		product: string;
		/** The job's submission; '' for none. */
		submission: string;
		/** What its marks in the hover card go by (postmarks.ts). */
		options: Record<string, unknown>;
		error: string;
		/** The job's format test; '' for the usual way. */
		formatTest: string;
		/** A TikTok post sent to the creator's inbox as a draft rather than posted. */
		draft: boolean;
	}

	/**
	 * A rolling run of days that opens two days back, so the last two days'
	 * releases stay in sight beside what is coming; 7 to 14 days, like the
	 * schedule step (daysshown.svelte.ts).
	 */
	const LEAD = 2;
	const days = new DaysShown('flock.calendar.days');
	let weekStart = $state(addDays(dayStart(new Date()), -LEAD));
	let entries = $state<Entry[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);

	/* ---- the last visit's schedule (pagecache.ts) ----
	 *
	 * Shown at once while the fresh one is read. Only to look at: a post may
	 * have moved or gone out since, so nothing can be edited until then.
	 */
	const CACHE_KEY = 'calendar';
	/** When what is shown was read, in ms; 0 with nothing yet. */
	let readAt = $state(0);
	/** The schedule was read since the page opened; from then on it is followed live. */
	let fresh = $state(false);
	let now = $state(Date.now());
	const outdated = $derived(!fresh && isOld(readAt, now));

	$effect(() => {
		const clock = setInterval(() => (now = Date.now()), 15_000);
		return () => clearInterval(clock);
	});

	/* ---- edit mode ----
	 *
	 * The calendar opens read-only. Editing here rewrites rows that are already
	 * committed to PocketBase, so the button arms on the first press and only
	 * unlocks on a second within 2s — the same two-step gate as the upload
	 * confirmation, for the same reason.
	 */
	let editing = $state(false);
	/** Product names in the boxes: the bar's switch, and always while editing. */
	const showsNames = $derived(editing || general.value.calendarProducts);
	let armed = $state(false);
	let armTimer: ReturnType<typeof setTimeout> | null = null;
	let moveError = $state<string | null>(null);

	function disarm() {
		armed = false;
		if (armTimer) clearTimeout(armTimer);
		armTimer = null;
	}

	function onEditClick() {
		if (!fresh) return;
		if (editing) {
			editing = false;
			menu = null;
			linking = null;
			disarm();
			return;
		}
		if (armed) {
			disarm();
			editing = true;
			return;
		}
		armed = true;
		if (armTimer) clearTimeout(armTimer);
		armTimer = setTimeout(() => {
			armed = false;
			armTimer = null;
		}, 2000);
	}

	/* ---- the right-click menu: release at once, or delete ----
	 *
	 * Always the whole upload, wherever it was clicked — an icon or the box
	 * — and every post of it, in whichever hour each sits; the menu offers
	 * all of it or the platforms ticked.
	 */

	let menu = $state<{ job: string; x: number; y: number } | null>(null);
	const menuPosts = $derived(menu ? entries.filter((entry) => entry.job === menu!.job) : []);

	function openMenu(items: Entry[], x: number, y: number) {
		if (items.length === 0) return;
		if (linking) {
			void linkInto(items[0].job);
			return;
		}
		menu = { job: items[0].job, x, y };
	}

	/* ---- submissions: several uploads counted as one on the Dashboard ---- */

	/** The upload waiting to be added to another's submission (picked with a right-click). */
	let linking = $state<{ job: string; title: string } | null>(null);
	let linkError = $state<string | null>(null);

	function nameOf(job: string): string {
		const first = entries.find((e) => e.job === job);
		return productLabel(first?.product ?? '') || first?.title || 'this upload';
	}

	function submissionSize(entry: Entry): number {
		if (!entry.submission) return 0;
		return new Set(entries.filter((e) => e.submission === entry.submission).map((e) => e.job)).size;
	}

	async function linkInto(job: string) {
		const from = linking;
		linking = null;
		if (!from || from.job === job) return;
		linkError = null;
		try {
			await joinSubmission(from.job, job, from.title);
			void load();
		} catch (err) {
			linkError = err instanceof Error ? err.message : String(err);
		}
	}

	async function unlink(job: string) {
		linkError = null;
		try {
			await leaveSubmission(job, nameOf(job));
			void load();
		} catch (err) {
			linkError = err instanceof Error ? err.message : String(err);
		}
	}

	/** Throws for the menu to show; it closes itself once this succeeds. */
	async function act(action: PostAction, ids: string[]) {
		await actOnPosts(action, ids);
		void load();
	}

	/** The upload, opened in the wizard to be edited (uploadedit.svelte.ts). */
	function editUpload(job: string) {
		uploadEdit.offer(job);
		void goto(`${base}/upload`);
	}

	/** What may still move goes; the rest shakes when pressed and says why. */
	function canMove(entry: Entry): boolean {
		return editing && !lockReason(entry);
	}

	function landWhy(entry: Entry, date: string, time: string): string {
		return landReason(entry, new Date(toInstant(date, time)));
	}

	/** One platform's post, dragged by its icon. */
	function onDropItem(id: string, date: string, hour: number, minute?: number): Promise<string | void> {
		return move([id], date, hour, minute);
	}

	/** A whole upload's posts in that hour, dragged by the box's grip. */
	function onDropGroup(ids: string[], date: string, hour: number, minute?: number): Promise<string | void> {
		return move(ids, date, hour, minute);
	}

	/**
	 * One write at a time: minutes picked right after a drop must not reach
	 * PocketBase before the drop itself.
	 */
	let writing: Promise<unknown> = Promise.resolve();

	/**
	 * Moves posts to another day and hour, each keeping its own minutes unless
	 * one was picked. A refusal comes back as the reason, for the grid to shake
	 * them with; none moves unless all may.
	 */
	function move(ids: string[], date: string, hour: number, minute?: number): Promise<string | void> {
		return saveMoves(
			ids.map((id) => {
				const entry = entries.find((e) => e.id === id);
				return { id, date, time: makeTime(hour, minute ?? minuteOf(entry?.time ?? '')) };
			})
		);
	}

	/** Each post to a day and time of its own: what a phone's sheet asks for, and every drop comes down to. */
	async function saveMoves(wanted: { id: string; date: string; time: string }[]): Promise<string | void> {
		const moves = wanted.flatMap(({ id, date, time }) => {
			const entry = entries.find((e) => e.id === id);
			return entry && (date !== entry.date || time !== entry.time) ? [{ entry, date, time, at: toInstant(date, time) }] : [];
		});
		if (moves.length === 0) return;
		for (const { entry, at } of moves) {
			const refused = lockReason(entry) || landReason(entry, new Date(at));
			if (refused) return refused;
		}
		const previous = moves.map(({ entry }) => ({ date: entry.date, time: entry.time, scheduled_at: entry.scheduled_at }));

		// Optimistic: the cards follow the cursor immediately, and roll back if
		// PocketBase rejects the write. A post a platform holds then shows as
		// moving until the worker has told the platform.
		for (const { entry, date, time, at } of moves) {
			entry.date = date;
			entry.time = time;
			entry.scheduled_at = at;
		}
		moveError = null;

		let last: Promise<unknown> = writing;
		try {
			const write = writing.then(() =>
				rescheduleTargets(moves.map(({ entry, at }) => ({ id: entry.id, scheduledAt: at })))
			);
			const mine = write.catch(() => {});
			writing = last = mine;
			await write;
		} catch (err) {
			moves.forEach(({ entry }, i) => Object.assign(entry, previous[i]));
			// Another move queued behind this one: only PocketBase knows where
			// the posts end up.
			if (writing !== last) void writing.then(() => load());
			if (err instanceof MoveRefused) return err.message;
			moveError = err instanceof Error ? err.message : String(err);
			// Anything written before the failure is back from PocketBase.
			if (writing === last) void load();
			return 'Not saved.';
		}
	}

	/** The phone's sheet has no banner of its own to look at: the whole reason goes back to it. */
	async function moveFromSheet(slots: { id: string; date: string; time: string }[]): Promise<string> {
		moveError = null;
		const refused = await saveMoves(slots);
		return moveError ? `Not saved: ${moveError}` : (refused ?? '');
	}

	/** What toEntry reads, and so what is kept for the next visit. */
	type Kept = Pick<
		UploadTarget,
		| 'id' | 'job' | 'platform' | 'title' | 'description' | 'status' | 'scheduled_at' | 'handle' | 'request'
		| 'remote_url' | 'brand' | 'brand_name' | 'product' | 'submission' | 'options' | 'error' | 'format_test'
	>;

	const toKept = (t: UploadTarget): Kept => ({
		id: t.id,
		job: t.job,
		platform: t.platform,
		title: t.title,
		description: t.description,
		status: t.status,
		scheduled_at: t.scheduled_at,
		handle: t.handle,
		request: t.request,
		remote_url: t.remote_url,
		brand: t.brand,
		brand_name: t.brand_name,
		product: t.product,
		submission: t.submission,
		options: markOptions(t.options) as UploadTarget['options'],
		error: t.error,
		format_test: t.format_test
	});

	function toEntry(target: Kept, now: number): Entry | null {
		if (!isPlatformId(target.platform)) return null;
		const at = new Date(target.scheduled_at);
		if (Number.isNaN(at.getTime())) return null;

		const passed = at.getTime() < now;

		return {
			id: target.id,
			job: target.job,
			date: isoDate(at),
			time: makeTime(at.getHours(), at.getMinutes()),
			platform: target.platform,
			title: target.title,
			description: target.description,
			status: target.status,
			scheduled_at: target.scheduled_at,
			handle: target.handle,
			request: target.request ?? null,
			remote_url: target.remote_url ?? '',
			past: passed || target.status === 'cancelled',
			brand: target.brand ?? '',
			brandName: target.brand_name ?? '',
			product: target.product ?? '',
			submission: target.submission ?? '',
			options: target.options ?? {},
			error: target.error ?? '',
			formatTest: target.format_test ?? '',
			// A TikTok draft: the worker marks its handle (tiktok.mjs).
			draft: (target.handle as { draft?: unknown } | null)?.draft === true
		};
	}

	function show(targets: Kept[], at: number) {
		// In the registry's order, so an upload's icons always line up the same way.
		entries = targets
			.map((target) => toEntry(target, Date.now()))
			.filter((entry): entry is Entry => entry !== null)
			.sort((a, b) => PLATFORM_IDS.indexOf(a.platform) - PLATFORM_IDS.indexOf(b.platform));
		readAt = at;
	}

	/** The last visit's schedule, unless the read was quicker. */
	async function restore() {
		const kept = await keptLarge<Kept[]>(CACHE_KEY);
		if (!kept || fresh) return;
		show(kept.value, kept.at);
	}

	async function load() {
		const at = Date.now();
		loading = true;
		error = null;
		try {
			const targets = (await listTargets()).map(toKept);
			fresh = true;
			show(targets, at);
			void keepLarge(CACHE_KEY, targets, at);
		} catch (err) {
			error = err instanceof Error ? err.message : String(err);
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		void restore();
		void load();
	});

	// Posts gone from their platforms (goneposts.ts): "deleted" in the hover card.
	$effect(() => {
		void gonePosts.load().catch(() => {});
		return gonePosts.subscribe();
	});

	// The hover card's marks: campaigns marked on the Dashboard, and the format tests.
	$effect(() => {
		void jestrCampaigns.load().catch(() => {});
		void formatTests.load();
		const stops = [jestrCampaigns.subscribe(), formatTests.subscribe()];
		return () => stops.forEach((stop) => stop());
	});

	const paidFacts = {
		youtube: (id: string) => videoTodo.paidOnYouTube(id),
		labelled: (id: string) => videoTodo.labelled(id)
	};

	function hasTrials(entry: Entry): boolean {
		return entry.platform === 'instagram' && settings.get('instagram', entry.brand)?.defaults[TRIALS_SETTING] === true;
	}

	function marksOf(entry: Entry): { paid: boolean | null; trial: boolean | null } {
		const trial = isTrialPost(entry);
		return { paid: isPaid(entry, paidFacts), trial: trial || hasTrials(entry) ? trial : null };
	}

	/** The test an upload is in, in its colour; "Standard" for the usual way; null with format tests off. */
	function formatOf(posts: Entry[]): { name: string; colour: string } | null {
		if (!formatTests.enabled || !formatTests.available) return null;
		const id = posts.find((p) => p.formatTest)?.formatTest;
		const test = id ? formatTests.list.find((t) => t.id === id) : undefined;
		return test ? { name: test.name, colour: colourHex(test.colour) } : { name: 'Standard', colour: '' };
	}

	function isGoneEntry(entry: Entry): boolean {
		return entry.status === 'published' && Boolean(goneByLink(gonePosts.posts, entry.platform, entry.remote_url));
	}

	// Live: the worker settling a move (or turning one down), a post going
	// out, a confirm elsewhere. A burst of changes reads once.
	$effect(() => {
		let timer: ReturnType<typeof setTimeout> | null = null;
		const stop = subscribeTargets(() => {
			if (timer) clearTimeout(timer);
			timer = setTimeout(() => void load(), 500);
		});
		return () => {
			if (timer) clearTimeout(timer);
			stop();
		};
	});

	// A phone's browser stops a page out of sight, and the live updates with it:
	// back in view, the schedule is read again.
	function onVisible() {
		if (phone.current && fresh && document.visibilityState === 'visible') void load();
	}

	let ofBrand = $derived(brands.all ? entries : entries.filter((entry) => brands.picked.includes(entry.brand)));

	/**
	 * What the grid draws: a post gone from its platform (goneposts.ts) is
	 * left out, so a submission shows each platform it is still on; the
	 * hover card still lists it, as "deleted".
	 */
	let onGrid = $derived(ofBrand.filter((entry) => !isGoneEntry(entry)));


	/** Named on the card only while cards of several brands share the grid. */
	let labelBrands = $derived(brands.several);

	/** A living brand by its current name, a deleted one by the job's snapshot. */
	function brandOf(entry: Entry): string {
		return brands.byId(entry.brand)?.name ?? entry.brandName;
	}

	/** What is under way with a post, or went wrong, for its icon's dot and the hover card. */
	function moveNote(entry: Entry): { note: string; noteKind: '' | 'busy' | 'warn' } {
		const label = PLATFORMS[entry.platform].label;
		const request = readRequest(entry.request);
		if (request?.kind === 'release') return { note: `Releasing: the worker is putting it out on ${label} now.`, noteKind: 'busy' };
		if (request?.kind === 'delete') return { note: `Deleting: the worker is deleting it from ${label}.`, noteKind: 'busy' };
		if (request?.kind === 'edit') return { note: `Editing: the worker is changing it on ${label}.`, noteKind: 'busy' };
		if (isMoving(entry)) return { note: 'Moving: the worker is telling the platform the new time.', noteKind: 'busy' };
		const refused = moveRefusal(entry);
		if (refused) return { note: refused, noteKind: 'warn' };
		return { note: '', noteKind: '' };
	}

	function statusLabel(entry: Entry): string {
		if (isGoneEntry(entry)) return 'deleted';
		if (entry.status === 'published') return entry.draft ? 'in the TikTok inbox' : 'released';
		if (entry.status === 'scheduled') return 'on the platform';
		if (entry.status === 'publishing') return 'uploading';
		if (entry.status === 'failed') return 'failed';
		if (entry.status === 'cancelled') return 'cancelled';
		return entry.past ? 'past due' : '';
	}

	/** How long after its slot a post is simply on its way. */
	const SENDING_MS = 3 * 60_000;

	/** For a phone's row: only what is wrong or under way; the sheet says the rest. */
	function flagOf(entry: Entry): { word: string; kind: 'bad' | 'warn' | 'busy' } | null {
		const { note, noteKind } = moveNote(entry);
		if (noteKind === 'busy') return { word: note.split(':')[0], kind: 'busy' };
		if (noteKind === 'warn') return { word: 'Change refused', kind: 'warn' };
		// The worker takes a post up seconds after its slot, one released now too.
		if (entry.status === 'pending' && entry.past && now - Date.parse(entry.scheduled_at) < SENDING_MS) return { word: 'Going out', kind: 'busy' };
		switch (statusLabel(entry)) {
			case 'failed':
				return { word: 'Failed', kind: 'bad' };
			case 'past due':
				return { word: 'Past due', kind: 'bad' };
			case 'cancelled':
				return { word: 'Cancelled', kind: 'warn' };
			case 'uploading':
				return { word: 'Uploading', kind: 'busy' };
			case 'in the TikTok inbox':
				return { word: 'In the TikTok inbox', kind: 'warn' };
			default:
				return null;
		}
	}
</script>

<svelte:window onkeydown={(e) => { if (linking && e.key === 'Escape') linking = null; }} />
<svelte:document onvisibilitychange={onVisible} />
<div class="page" class:linking={Boolean(linking)}>
<OutdatedTab old={outdated} what="Schedule" {readAt} {now} updating={loading} />
<DeviceGate what="The calendar">
		{#if error}
			<p class="banner error">
				Could not reach PocketBase — {error}
				<button class="btn sm" onclick={load} disabled={loading}>Try again</button>
			</p>
		{/if}
		{#if !readAt}
			{#if !error}<p class="banner">Loading…</p>{/if}
		{:else if phone.current}
			<PhoneCalendar
				items={onGrid}
				scope={brands.picked.join()}
				groupOf={(entry) => entry.submission || entry.job}
				product={(entry) => productLabel(entry.product)}
				brandOf={(entry) => (labelBrands ? brandOf(entry) : '')}
				{flagOf}
				{now}
				ready={fresh}
				onmove={moveFromSheet}
				onact={act}
				detail={uploadTip}
			/>
		{:else}
			{#if linking}
				<!-- Bottom right, over days still to come, which are mostly empty. -->
				<div class="linkpop" role="status">
					<div class="linkhead">
						<svg viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true">
							<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
							<path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
						</svg>
						<span>Linking to a submission</span>
					</div>
					<p class="linkwhat">"{linking.title}"</p>
					<p class="linkhow">Right-click the upload it belongs with. On the Dashboard they become one row.</p>
					<div class="linkfoot">
						<span class="linkesc">Esc cancels</span>
						<button class="btn sm" onclick={() => (linking = null)}>Cancel</button>
					</div>
				</div>
			{/if}
			{#if linkError}
				<p class="banner error">Could not add it to the submission — {linkError}</p>
			{/if}
			{#if moveError}
				<p class="banner error">Could not move that release — {moveError}</p>
			{/if}

			<WeekCalendar
				items={onGrid}
				bind:weekStart
				dayCount={days.shown}
				rolling
				lead={LEAD}
				dense
				quarters
				rowSpace={7}
				allHours
				groupOf={(entry) => entry.submission || entry.job}
				spanOf={(entry) => entry.submission}
				past={(entry) => entry.past}
				groupTip={uploadTip}
				groupLabel={showsNames ? (items) => productLabel(items[0]?.product ?? '') : undefined}
				card={cardFor}
				start={editing ? editBanner : undefined}
				toolbar={actions}
				candrag={canMove}
				lockedWhy={(entry) => lockReason(entry)}
				{landWhy}
				ondropitem={editing ? onDropItem : undefined}
				ondropgroup={editing ? onDropGroup : undefined}
				oncontext={editing ? openMenu : undefined}
			/>

			{#if entries.length === 0}
				<p class="banner empty">
					Nothing scheduled yet. Confirm an upload and its releases appear here.
				</p>
			{/if}
		{/if}
</DeviceGate>
</div>

{#if menu && menuPosts.length > 0}
	<PostActionsMenu
		job={menu.job}
		posts={menuPosts}
		x={menu.x}
		y={menu.y}
		onact={act}
		onedit={() => editUpload(menu!.job)}
		submission={submissionSize(menuPosts[0])}
		onlink={() => (linking = { job: menu!.job, title: nameOf(menu!.job) })}
		onunlink={() => unlink(menu!.job)}
		close={() => (menu = null)}
	/>
{/if}

{#snippet cardFor(entry: Entry)}
	<PostCard
		platform={entry.platform}
		time={entry.time}
		title={entry.title}
		description={entry.description}
		status={statusLabel(entry)}
		brand={labelBrands ? brandOf(entry) : ''}
		badge={moveNote(entry).noteKind}
		compact
		bare
	/>
{/snippet}

<!-- Hovering an upload's box, or a phone's tap on its row: every post of that upload, wherever it sits. -->
{#snippet uploadTip(items: Entry[])}
	{@const first = items[0]}
	{@const posts = entries.filter((entry) => (first.submission ? entry.submission === first.submission : entry.job === first.job))}
	<UploadTip
		date={first.date}
		posts={[...posts]
			.sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at) || PLATFORM_IDS.indexOf(a.platform) - PLATFORM_IDS.indexOf(b.platform))
			.map((entry) => ({ ...entry, link: entry.draft ? '' : entry.remote_url, status: statusLabel(entry), gone: isGoneEntry(entry), ...moveNote(entry), ...marksOf(entry) }))}
		brand={labelBrands ? brandOf(first) : ''}
		product={productLabel(first.product)}
		submission={submissionSize(first)}
		jestr={jestrOn() ? isCampaignUpload(posts, jestrCampaigns.marks) : null}
		jestrLogo={jestrMark()}
		format={formatOf(posts)}
		full={phone.current}
	/>
{/snippet}

<!-- At the right end of the bar, as on the Dashboard. -->
{#snippet actions()}
	<div class="tools">
		<button
			class="names"
			class:on={showsNames}
			role="switch"
			aria-checked={showsNames}
			disabled={editing}
			title={editing
				? 'Always shown while editing'
				: general.value.calendarProducts
					? 'Leave the product names out of the boxes; edit mode still shows them'
					: "Show each upload's product name in its box, not only in edit mode"}
			onclick={() => general.setCalendarProducts(!general.value.calendarProducts)}
		>
			<span class="track" aria-hidden="true"><span class="knob"></span></span>
			Product Names
		</button>
		<span class="howmany"><DaysSelect {days} /></span>
		<button
			class="btn icon edit"
			class:armed
			class:on={editing}
			aria-pressed={editing}
			aria-label={editing ? 'Stop editing' : armed ? 'Press again to edit' : 'Edit'}
			disabled={!fresh}
			title={!fresh ? 'Editing opens once the schedule is read afresh' : editing ? 'Stop editing' : armed ? 'Press again to edit' : 'Move, release, edit or delete what is scheduled (press twice)'}
			onclick={onEditClick}
			onblur={disarm}
		>
			{#if editing}
				<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect class="fill" x="3.5" y="3.5" width="9" height="9" rx="1.5" /></svg>
			{:else if armed}
				<span class="ask" aria-hidden="true">?</span>
			{:else}
				<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d={EDIT_ICON} /></svg>
			{/if}
		</button>
		<button class="btn icon" class:spinning={loading} onclick={load} disabled={loading} aria-label="Refresh" title="Read the schedule again">
			<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d={REFRESH_ICON} /></svg>
		</button>
	</div>
{/snippet}

<!-- While editing, after Today: it fills the bar up to the switch. -->
{#snippet editBanner()}
	<div class="editbanner">
		<span class="editlabel">EDITING<span class="rest">{' '}SCHEDULE</span></span>
		<button class="info" aria-label="What editing the schedule means" aria-describedby="edit-help">
			<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
				<circle class="ring" cx="8" cy="8" r="6.9" />
				<circle class="dot" cx="8" cy="4.9" r="1" />
				<path class="stem" d="M8 7.3v4.4" />
			</svg>
		</button>
		<div class="editpop" id="edit-help" role="tooltip">
			<p class="lead">
				The schedule can be changed while this shows. Every change is saved the moment it is made;
				the stop button only locks the calendar again.
			</p>
			<ul>
				<li><strong>One post:</strong> drag a platform's icon to another hour. It keeps its minutes.</li>
				<li>
					<strong>The minutes:</strong> pick :00, :15, :30 or :45 beside it after a drop, or click an icon
					(that post) or the grip (the whole box) to change them where it is.
				</li>
				<li>
					<strong>A whole upload:</strong> drag the grip on its box's left edge; every post in that box
					goes along.
				</li>
				<li>
					<strong>Where to:</strong> at least 5 minutes from now; a Facebook reel at least 15 minutes and at most 28 days
					ahead. A post stays put in its last 2 minutes, a Facebook reel in its last 15.
				</li>
				<li>
					<strong>YouTube and Facebook</strong> already hold their posts: the worker tells them the new
					time within seconds. A pink dot on the icon means it is still telling them, an amber one that
					the platform refused — hover the box for why.
				</li>
				<li>
					<strong>Right-click</strong> a post or a box to edit the upload in Upload, release it at once or
					delete it.
				</li>
				<li>
					<strong>Locked:</strong> a post that is out, uploading or about to go out shakes when picked up
					and says why.
				</li>
				{#if !general.value.calendarProducts}
					<li>An upload with a product name shows it in its box while editing; <em>Product Names</em> shows it always.</li>
				{/if}
			</ul>
		</div>
	</div>
{/snippet}

<style>
	/* Full width, like the upload page: the days share whatever the window
	   gives, and the layout's own 40px keeps them off the edges. */
	.page {
		max-width: none;
		margin: 0;
	}

	/* The Dashboard's icon buttons. */
	.tools {
		display: flex;
		align-items: center;
		gap: 8px;
	}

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

	.icon svg path {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.icon svg .fill {
		fill: currentColor;
	}

	.ask {
		font-size: 16px;
		font-weight: 800;
		line-height: 1;
	}

	/* Loading, only the arrows turn; the button keeps its look. */
	.spinning:disabled {
		opacity: 1;
	}

	@media (prefers-reduced-motion: no-preference) {
		.spinning svg {
			animation: spin 0.9s linear infinite;
		}
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}

	/* 20px clear before Edit, 12px after the switch; DaysSelect brings a
	   14px margin of its own. */
	.howmany {
		flex: none;
		margin: 0 12px 0 -10px;
		white-space: nowrap;
	}

	/* The Dashboard's switch in a box (Ratio View). */
	.names {
		flex: none;
		display: inline-flex;
		align-items: center;
		gap: 8px;
		height: 32px;
		padding: 0 11px 0 8px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		font: inherit;
		font-size: 12.5px;
		font-weight: 560;
		color: var(--text-dim);
		white-space: nowrap;
		transition:
			border-color 0.14s,
			color 0.14s;
	}

	.names:hover:not(:disabled),
	.names.on {
		border-color: var(--pink);
		color: var(--text);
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

	.names.on .track {
		background: var(--accent-grad);
		border-color: transparent;
	}

	.names.on .knob {
		transform: translateX(13px);
		background: #fff;
	}

	@media (prefers-reduced-motion: reduce) {
		.names,
		.track,
		.knob {
			transition: none;
		}
	}

	.edit.armed {
		background: var(--pink-hot);
		border-color: transparent;
		color: #fff;
		box-shadow: 0 0 0 3px rgba(255, 46, 138, 0.25);
	}

	.edit.on {
		background: var(--accent-grad);
		border-color: transparent;
		color: #fff;
	}

	/* The edit banner, in the bar: it fills the room up to the buttons, as
	   tall as the week's arrows, with the label in its middle. */
	.editbanner {
		position: relative;
		flex: 1 1 0;
		min-width: 36px;
		box-sizing: border-box;
		height: 34px;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 7px;
		padding: 0 12px;
		border-radius: var(--radius);
		background: var(--pink);
		border: 1px solid var(--pink);
		color: var(--bg);
	}

	.editlabel {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 12.5px;
		font-weight: 800;
		letter-spacing: 0.04em;
	}

	/* The room narrows with the window: the label shortens to EDITING, then
	   leaves the (i) alone, rather than being cut off mid-word. The widths
	   are the words plus the gap and the (i), measured. */
	.editbanner {
		container-type: inline-size;
	}

	@container (max-width: 158px) {
		.editlabel .rest {
			display: none;
		}
	}

	@container (max-width: 86px) {
		.editlabel {
			display: none;
		}
	}

	.info {
		flex: none;
		display: grid;
		place-items: center;
		width: 20px;
		height: 20px;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: none;
		color: var(--bg);
		cursor: help;
		transition: transform 0.14s;
	}

	.info svg {
		display: block;
	}

	.info .ring {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		transition: fill 0.14s;
	}

	.info .dot {
		fill: currentColor;
		transition: fill 0.14s;
	}

	.info .stem {
		stroke: currentColor;
		stroke-width: 1.7;
		stroke-linecap: round;
		transition: stroke 0.14s;
	}

	/* Hovered or focused, the ring fills and the i turns pink. */
	.info:hover,
	.info:focus-visible {
		transform: scale(1.12);
	}

	.info:hover .ring,
	.info:focus-visible .ring {
		fill: var(--bg);
	}

	.info:hover .dot,
	.info:focus-visible .dot {
		fill: var(--pink);
	}

	.info:hover .stem,
	.info:focus-visible .stem {
		stroke: var(--pink);
	}

	.info:focus-visible {
		outline: 2px solid var(--bg);
		outline-offset: 2px;
	}

	/* Under the banner, over the grid. */
	.editpop {
		position: absolute;
		top: calc(100% + 8px);
		left: 0;
		z-index: 40;
		width: max-content;
		max-width: min(400px, calc(100vw - 40px));
		padding: 12px 14px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface);
		box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
		font-size: 12px;
		line-height: 1.5;
		color: var(--text-dim);
		opacity: 0;
		visibility: hidden;
		transform: translateY(-4px);
		pointer-events: none;
		transition:
			opacity 0.14s,
			transform 0.14s,
			visibility 0s 0.14s;
	}

	.info:hover ~ .editpop,
	.info:focus-visible ~ .editpop {
		opacity: 1;
		visibility: visible;
		transform: none;
		transition:
			opacity 0.14s,
			transform 0.14s;
	}

	.editpop .lead {
		margin: 0 0 8px;
		color: var(--text);
	}

	.editpop ul {
		display: grid;
		gap: 5px;
		margin: 0;
		padding-left: 16px;
	}

	.editpop li::marker {
		color: var(--pink);
	}

	.editpop strong {
		font-weight: 650;
		color: var(--text);
	}

	.banner {
		margin: 0;
		padding: 13px 15px;
		border-radius: var(--radius);
		background: var(--surface);
		border: 1px solid var(--border);
		font-size: 12.5px;
		color: var(--text-dim);
	}

	/* Picking the upload to link to: a chain-link cursor over the whole page. */
	.page.linking,
	.page.linking :global(*) {
		cursor:
			url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 28 28'%3E%3Cpath d='M3 2l0 13 3.5-3.2 2.4 5.4 2.2-1-2.4-5.3 4.8-.3z' fill='white' stroke='black' stroke-width='1.2' stroke-linejoin='round'/%3E%3Ccircle cx='19' cy='19' r='8.5' fill='%23ff4d9e' stroke='black' stroke-width='1'/%3E%3Cpath d='M17.6 20.4a2.3 2.3 0 0 0 3.3 0l1.5-1.5a2.3 2.3 0 0 0-3.3-3.3l-.6.6M20.4 17.6a2.3 2.3 0 0 0-3.3 0l-1.5 1.5a2.3 2.3 0 0 0 3.3 3.3l.6-.6' fill='none' stroke='white' stroke-width='1.6' stroke-linecap='round'/%3E%3C/svg%3E")
				3 2,
			alias !important;
	}

	.linkpop {
		position: fixed;
		right: 36px;
		bottom: 28px;
		z-index: 30;
		width: 300px;
		padding: 14px 16px 12px;
		border-radius: 12px;
		border: 1px solid var(--accent);
		background: var(--bg-elev, #16131f);
		box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5), 0 0 0 4px rgba(255, 77, 158, 0.12);
		animation: linkin 0.25s ease-out;
	}

	@keyframes linkin {
		from {
			transform: translateY(12px);
			opacity: 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.linkpop {
			animation: none;
		}
	}

	.linkhead {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--pink-soft, var(--accent));
	}

	.linkwhat {
		margin: 8px 0 2px;
		font-size: 13px;
		font-weight: 620;
		color: var(--text);
	}

	.linkhow {
		margin: 0;
		font-size: 12px;
		line-height: 1.45;
		color: var(--text-dim);
	}

	.linkfoot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-top: 10px;
	}

	.linkesc {
		font-size: 11px;
		color: var(--text-faint);
	}

	.banner.empty {
		margin-top: 12px;
	}

	.banner.error {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		margin-bottom: 12px;
		border-color: rgba(248, 113, 113, 0.4);
		color: var(--danger);
	}

	/* On a phone (stores/phone.svelte.ts, the same 640px) the page is the
	   screen under the bar, edge to edge, and its list scrolls inside it. */
	@media (max-width: 640px) {
		.page {
			display: flex;
			flex-direction: column;
			height: 100%;
		}

		.banner {
			margin: 12px;
		}
	}
</style>
