<script lang="ts">
	import { brands } from '$lib/stores/brands.svelte';
	import { base } from '$app/paths';
	import { deviceName, readLog, readWorkerLog, subscribeWorkerLog } from '$lib/log';
	import { loadUploadTimes } from '$lib/repo';
	import { isUploadRow, uploadRowTimings, type PostTiming } from '$lib/uploadrecord';
	import TimingChip from '$lib/components/TimingChip.svelte';
	import { toneOf, depthOf } from '$lib/workerlog';
	import { actionWords, wordKey } from '$lib/logwords';
	import { CHANGES } from '$lib/changelog';
	import { joinNewest } from '$lib/newest';
	import { isOld, keepLarge, keptLarge } from '$lib/pagecache';
	import OutdatedTab from '$lib/components/OutdatedTab.svelte';
	import type { LogCategory, LogEntry, WorkerLine } from '$lib/types';

	brands.load();
	brands.enter('log', { mode: 'none' });

	type Tab = LogCategory | 'all' | 'worker' | 'update';

	const CATEGORIES: { id: Tab; label: string }[] = [
		{ id: 'all', label: 'Everything' },
		{ id: 'upload', label: 'Uploads' },
		{ id: 'calendar', label: 'Calendar' },
		{ id: 'settings', label: 'Settings' },
		{ id: 'worker', label: 'Worker' },
		{ id: 'update', label: 'Update' }
	];

	/** What changed in each version (changelog.ts), as rows the day grouping and the word bar take. */
	const UPDATES = CHANGES.map((change, i) => ({ id: `${change.version}:${i}`, created: change.at, action: change.line, version: change.version }));

	/** Lines kept in memory while the page is open and realtime keeps adding. */
	const WORKER_MAX = 3000;

	let entries = $state.raw<LogEntry[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);

	let workerLines = $state.raw<WorkerLine[]>([]);
	let workerError = $state<string | null>(null);

	let category = $state<Tab>('all');
	let query = $state('');
	/** The second bar's choice, a `wordKey`; null for every action. */
	let word = $state<string | null>(null);

	/* The last visit's lines (pagecache.ts), shown at once while they are read afresh. */
	const CACHE_KEY = 'log';
	let readAt = $state(0);
	/** Read since the page opened; the worker's lines are live from then on. */
	let fresh = $state(false);
	const outdated = $derived(!fresh && isOld(readAt, Date.now()));

	async function restore() {
		const kept = await keptLarge<{ entries: LogEntry[]; workerLines: WorkerLine[] }>(CACHE_KEY);
		if (!kept || fresh) return;
		entries = kept.value.entries;
		workerLines = kept.value.workerLines;
		timings = uploadRowTimings(entries, [], []);
		readAt = kept.at;
	}

	/** The newest lines kept in the page; older ones are dropped as new ones come. */
	const ENTRIES_MAX = 400;
	/** The worker prunes its own after so long, and so a kept one goes too. */
	const WORKER_DAYS = 14;
	/** Lines that were not there on the last visit: they light up as they come in (app.css). */
	let arrived = $state.raw(new Set<string>());

	// Newest first, and only down to the first line already held.
	async function load() {
		const at = Date.now();
		loading = true;
		error = null;
		workerError = null;
		await restoring;
		const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
		const mark = (rows: { id: string }[], held: unknown[]) => {
			if (held.length) arrived = new Set([...arrived, ...rows.map((row) => row.id)]);
		};
		const heldEntries = entries;
		const since = new Date(at - WORKER_DAYS * 24 * 3_600_000).toISOString().replace('T', ' ');
		const heldLines = workerLines.filter((line) => line.created >= since);
		// Separate, so a PocketBase without worker_log yet still shows the log.
		const [actions, worker] = await Promise.allSettled([
			(async () => {
				let read: LogEntry[] = [];
				const met = await readLog(new Set(heldEntries.map((e) => e.id)), (rows) => {
					read = [...read, ...rows];
					mark(rows, heldEntries);
					entries = joinNewest(read, heldEntries, ENTRIES_MAX);
				});
				// Nothing held was met: there is a gap before it, so it goes.
				if (!met) entries = read;
			})(),
			(async () => {
				let read: WorkerLine[] = [];
				const met = await readWorkerLog(new Set(heldLines.map((l) => l.id)), (rows) => {
					read = [...read, ...rows];
					mark(rows, heldLines);
					workerLines = joinNewest(read, workerLines, WORKER_MAX);
				});
				if (!met) workerLines = joinNewest(read, workerLines.filter((l) => !heldLines.includes(l)), WORKER_MAX);
			})()
		]);
		if (actions.status === 'rejected') error = message(actions.reason);
		if (worker.status === 'rejected') workerError = message(worker.reason);
		if (actions.status === 'fulfilled') {
			void loadTimings(entries);
			fresh = true;
			readAt = at;
			void keepLarge(CACHE_KEY, { entries, workerLines }, at);
		}
		loading = false;
	}

	let restoring: Promise<void> = Promise.resolve();
	$effect(() => {
		restoring = restore();
		void load();
	});

	/** How each upload row's posts were sent, by row id (uploadRowTimings). */
	let timings = $state<Map<string, PostTiming[]>>(new Map());

	/**
	 * Exact from the rows' records; rows from before records were kept are
	 * worked out from their jobs, which are read only when there are any.
	 */
	async function loadTimings(rows: LogEntry[]) {
		timings = uploadRowTimings(rows, [], []);
		if (!rows.some((row) => isUploadRow(row) && !timings.has(row.id))) return;
		const times = await loadUploadTimes().catch(() => null);
		if (times) timings = uploadRowTimings(rows, times.jobs, times.targets);
	}

	// Live: the worker's lines arrive as it prints them.
	$effect(() =>
		subscribeWorkerLog((line) => {
			if (workerLines.some((l) => l.id === line.id)) return;
			workerLines = [line, ...workerLines].slice(0, WORKER_MAX);
		})
	);

	let counts = $derived({
		all: entries.length,
		upload: entries.filter((e) => e.category === 'upload').length,
		calendar: entries.filter((e) => e.category === 'calendar').length,
		settings: entries.filter((e) => e.category === 'settings').length,
		worker: workerLines.length,
		update: UPDATES.length
	});

	let visibleWorker = $derived.by(() => {
		const needle = query.trim().toLowerCase();
		if (!needle) return workerLines;
		return workerLines.filter((line) => line.message.toLowerCase().includes(needle));
	});

	let workerDays = $derived(byDay(visibleWorker));

	let inCategory = $derived(
		category === 'all' ? entries : entries.filter((entry) => entry.category === category)
	);

	/** The tab's actions: the log's, or on Update what changed. */
	let tabActions = $derived(category === 'update' ? UPDATES.map((row) => row.action) : inCategory.map((entry) => entry.action));

	/** The first words of the tab's actions, for the bar under the tabs. */
	let words = $derived(actionWords(tabActions));

	/** A word the tab no longer has (a refresh) filters nothing. */
	let activeWord = $derived(word && words.some((w) => w.key === word) ? word : null);

	/** A word kept only where the new tab has it, so it never comes back unseen. */
	function chooseCategory(id: Tab) {
		category = id;
		if (word && !words.some((w) => w.key === word)) word = null;
	}

	let visible = $derived.by(() => {
		const needle = query.trim().toLowerCase();
		return inCategory.filter((entry) => {
			if (activeWord && wordKey(entry.action) !== activeWord) return false;
			if (!needle) return true;
			return (
				entry.action.toLowerCase().includes(needle) ||
				entry.detail.toLowerCase().includes(needle) ||
				entry.device.toLowerCase().includes(needle)
			);
		});
	});

	let days = $derived(byDay(visible));

	let visibleUpdates = $derived.by(() => {
		const needle = query.trim().toLowerCase();
		return UPDATES.filter((row) => {
			if (activeWord && wordKey(row.action) !== activeWord) return false;
			return !needle || row.action.toLowerCase().includes(needle) || row.version.includes(needle);
		});
	});

	let updateDays = $derived(byDay(visibleUpdates));

	/** Grouped by calendar day, so a long list stays scannable. */
	function byDay<T extends { created: string }>(list: T[]) {
		const buckets: { key: string; label: string; rows: T[] }[] = [];
		for (const entry of list) {
			const at = new Date(entry.created);
			const key = at.toDateString();
			const last = buckets[buckets.length - 1];
			if (last && last.key === key) last.rows.push(entry);
			else
				buckets.push({
					key,
					label: at.toLocaleDateString(undefined, {
						weekday: 'long',
						day: 'numeric',
						month: 'long',
						year: 'numeric'
					}),
					rows: [entry]
				});
		}
		return buckets;
	}

	function timeOf(entry: { created: string }): string {
		return new Date(entry.created).toLocaleTimeString(undefined, {
			hour: '2-digit',
			minute: '2-digit',
			second: '2-digit'
		});
	}

	/**
	 * The upload page a row leads to: any row naming its job, and an
	 * "Uploaded" row from before rows named one, found by its file name.
	 */
	function overviewOf(entry: LogEntry): string {
		if (entry.job) return `${base}/log/upload?job=${encodeURIComponent(entry.job)}`;
		if (entry.category === 'upload' && entry.device !== 'worker' && entry.action.startsWith('Uploaded "')) {
			return `${base}/log/upload?log=${encodeURIComponent(entry.id)}`;
		}
		return '';
	}

	function dateOf(entry: { created: string }): string {
		return new Date(entry.created).toLocaleDateString(undefined, {
			year: 'numeric',
			month: '2-digit',
			day: '2-digit'
		});
	}

</script>

<div class="page">
	<OutdatedTab old={outdated} what="Log" {readAt} now={Date.now()} updating={loading} />
	<header class="head">
		<div>
			<h1>Log</h1>
			<p>
				{category === 'worker'
					? 'What the worker printed, live, kept for 14 days.'
					: category === 'update'
						? 'What changed in flock itself, and the version it came with.'
						: 'Every change made through flock, and which machine made it.'}
			</p>
		</div>
		<button class="btn sm" onclick={load} disabled={loading}>Refresh</button>
	</header>

	<div class="controls">
		<div class="tabs" role="tablist">
			{#each CATEGORIES as item (item.id)}
				<button
					role="tab"
					aria-selected={category === item.id}
					class:active={category === item.id}
					onclick={() => chooseCategory(item.id)}
				>
					{item.label}
					<span class="count">{counts[item.id]}</span>
				</button>
			{/each}
		</div>

		<div class="search">
			<svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
				<circle cx="7" cy="7" r="4.6" stroke="currentColor" stroke-width="1.6" />
				<path d="m10.6 10.6 3 3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
			</svg>
			<input
				class="input"
				type="search"
				bind:value={query}
				placeholder={category === 'worker'
					? 'Search the worker’s lines…'
					: category === 'update'
						? 'Search changes or a version…'
						: 'Search actions, details, device…'}
			/>
			{#if query}
				<button class="clearq" onclick={() => (query = '')} aria-label="Clear search">×</button>
			{/if}
		</div>
	</div>

	{#if category !== 'worker' && words.length > 0}
		<div class="words" role="group" aria-label="Show only actions starting with">
			<button class:active={!activeWord} aria-pressed={!activeWord} onclick={() => (word = null)}>
				All
				<span class="count">{tabActions.length}</span>
			</button>
			{#each words as item (item.key)}
				<button
					class:active={activeWord === item.key}
					aria-pressed={activeWord === item.key}
					onclick={() => (word = activeWord === item.key ? null : item.key)}
				>
					{item.label}
					<span class="count">{item.count}</span>
				</button>
			{/each}
		</div>
	{/if}

	{#if category === 'worker'}
		{#if workerError}
			<p class="banner error">
				Could not read the worker's log — {workerError}. If PocketBase has no
				<code>worker_log</code> collection yet, run <code>pnpm setup-pb</code>.
			</p>
		{:else if loading && workerLines.length === 0}
			<p class="banner">Loading…</p>
		{:else if workerLines.length === 0}
			<p class="banner">
				Nothing from the worker yet. Its lines appear here as it prints them, from the first start
				after this was added.
			</p>
		{:else if visibleWorker.length === 0}
			<p class="banner">No lines match that search.</p>
		{:else}
			<div class="log">
				{#each workerDays as day (day.key)}
					<section class="day">
						<h2>{day.label}</h2>
						<ol class="console">
							{#each day.rows as line (line.id)}
								<li class={toneOf(line.message)} class:lit={arrived.has(line.id)} style:--depth={depthOf(line.message)}>
									<span class="time">{timeOf(line)}</span>
									<span class="msg">{line.message.trimStart()}</span>
								</li>
							{/each}
						</ol>
					</section>
				{/each}
			</div>

			<p class="foot">
				Showing {visibleWorker.length} of {workerLines.length} lines, newest first. A line the
				worker repeats (the watch-folder count) is kept once an hour.
			</p>
		{/if}
	{:else if category === 'update'}
		{#if visibleUpdates.length === 0}
			<p class="banner">No changes match that filter.</p>
		{:else}
			<div class="log">
				{#each updateDays as day (day.key)}
					<section class="day">
						<h2>{day.label}</h2>
						<ul>
							{#each day.rows as row (row.id)}
								<li class="change">
									<span class="stamp">
										<span class="date">{dateOf(row)}</span>
										<span class="time">{timeOf(row)}</span>
									</span>
									<span class="cat version">v{row.version}</span>
									<span class="what"><span class="action">{row.action}</span></span>
								</li>
							{/each}
						</ul>
					</section>
				{/each}
			</div>

			<p class="foot">
				Showing {visibleUpdates.length} of {UPDATES.length} changes, newest first. The ones up to
				v0.18.10 were written afterwards from flock's history, dated when each was made.
			</p>
		{/if}
	{:else if error}
		<p class="banner error">Could not reach PocketBase — {error}</p>
	{:else if loading && entries.length === 0}
		<p class="banner">Loading…</p>
	{:else if entries.length === 0}
		<p class="banner">
			Nothing logged yet. Actions are recorded from this point on — uploads, calendar moves and
			settings changes. The log cannot be cleared.
		</p>
	{:else if visible.length === 0}
		<p class="banner">No entries match that filter.</p>
	{:else}
		<div class="log">
			{#each days as day (day.key)}
				<section class="day">
					<h2>{day.label}</h2>
					<ul>
						{#each day.rows as entry (entry.id)}
							<li class:lit={arrived.has(entry.id)}>
								<span class="stamp">
									<span class="date">{dateOf(entry)}</span>
									<span class="time">{timeOf(entry)}</span>
								</span>
								<span class="cat {entry.category}">{entry.category}</span>
								<span class="what">
									{#if overviewOf(entry)}
										<a class="action open" href={overviewOf(entry)} title="The whole upload: what was chosen and what happened">
											{entry.action}
											<svg viewBox="0 0 16 16" width="11" height="11" fill="none" aria-hidden="true">
												<path d="m6 3.5 4.5 4.5L6 12.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
											</svg>
										</a>
									{:else}
										<span class="action">{entry.action}</span>
									{/if}
									{#if timings.get(entry.id)}
										<span class="timings">
											{#each timings.get(entry.id) ?? [] as timing (timing.platform)}
												<TimingChip {timing} />
											{/each}
										</span>
									{/if}
									{#if entry.detail}
										<span class="detail">{entry.detail}</span>
									{/if}
								</span>
								<button
									class="device"
									class:on={query.trim().toLowerCase() === entry.device.toLowerCase()}
									onclick={() => (query = entry.device)}
									title="Search for {entry.device || 'unknown'}"
								>
									{entry.device || 'unknown'}
								</button>
							</li>
						{/each}
					</ul>
				</section>
			{/each}
		</div>

		<p class="foot">
			Showing {visible.length} of {entries.length}. This browser signs as
			<strong>{deviceName()}</strong>. Entries cannot be edited or removed.
		</p>
	{/if}
</div>

<style>
	/* New since the last visit (app.css). */
	.lit {
		animation: var(--glow-font), var(--glow-back);
	}

	.page {
		max-width: 1180px;
		margin: 0 auto;
	}

	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 20px;
		margin-bottom: 20px;
	}

	h1 {
		font-size: 23px;
	}

	.head p {
		margin: 5px 0 0;
		font-size: 13px;
		color: var(--text-dim);
	}

	.sm {
		flex: none;
		padding: 6px 12px;
		font-size: 12px;
	}

	.controls {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 12px;
		margin-bottom: 16px;
	}

	.tabs {
		display: flex;
		gap: 4px;
		padding: 3px;
		background: var(--bg-elev);
		border: 1px solid var(--border);
		border-radius: 10px;
	}

	.tabs button {
		display: flex;
		align-items: center;
		gap: 7px;
		padding: 6px 13px;
		border-radius: 7px;
		font-size: 12.5px;
		font-weight: 560;
		color: var(--text-dim);
		transition: background 0.15s, color 0.15s;
	}

	.tabs button:hover {
		color: var(--text);
	}

	.tabs button.active {
		background: var(--surface-3);
		color: var(--text);
	}

	.tabs .count {
		font-family: var(--mono);
		font-size: 10.5px;
		color: var(--text-faint);
	}

	.tabs button.active .count {
		color: var(--pink-soft);
	}

	/* The second bar: an action's first word, narrower than the tabs above. */
	.words {
		display: flex;
		flex-wrap: wrap;
		gap: 5px;
		margin: -6px 0 18px;
	}

	.words button {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 3px 10px;
		border: 1px solid var(--border);
		border-radius: 999px;
		font-size: 11.5px;
		font-weight: 560;
		color: var(--text-dim);
		transition: background 0.15s, color 0.15s, border-color 0.15s;
	}

	.words button:hover {
		border-color: var(--pink);
		color: var(--text);
	}

	.words button.active {
		background: var(--surface-3);
		border-color: rgba(255, 77, 158, 0.55);
		color: var(--text);
	}

	.words .count {
		font-family: var(--mono);
		font-size: 10px;
		color: var(--text-faint);
	}

	.words button.active .count {
		color: var(--pink-soft);
	}

	.search {
		position: relative;
		display: flex;
		align-items: center;
		min-width: 260px;
		flex: 1;
		max-width: 380px;
	}

	.search svg {
		position: absolute;
		left: 11px;
		color: var(--text-faint);
		pointer-events: none;
	}

	.search .input {
		padding: 8px 30px 8px 32px;
		font-size: 12.5px;
	}

	.search .input::-webkit-search-cancel-button {
		display: none;
	}

	.clearq {
		position: absolute;
		right: 8px;
		width: 20px;
		height: 20px;
		border-radius: 6px;
		display: grid;
		place-items: center;
		font-size: 16px;
		line-height: 1;
		color: var(--text-faint);
	}

	.clearq:hover {
		background: var(--surface-3);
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

	.banner.error {
		border-color: rgba(248, 113, 113, 0.4);
		color: var(--danger);
	}

	.log {
		display: grid;
		gap: 22px;
	}

	.day h2 {
		font-size: 12px;
		font-weight: 650;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--text-faint);
		margin-bottom: 8px;
	}

	.day ul {
		list-style: none;
		margin: 0;
		padding: 0;
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		overflow: hidden;
		background: var(--surface);
	}

	.day li {
		display: grid;
		grid-template-columns: 116px 84px minmax(0, 1fr) 150px;
		align-items: baseline;
		gap: 14px;
		padding: 11px 16px;
		border-bottom: 1px solid var(--border);
	}

	.day li:last-child {
		border-bottom: none;
	}

	.day li:hover {
		background: var(--bg-elev);
	}

	.stamp {
		display: flex;
		flex-direction: column;
		font-family: var(--mono);
		font-size: 11px;
		font-variant-numeric: tabular-nums;
	}

	.date {
		color: var(--text-faint);
	}

	.time {
		color: var(--text-dim);
	}

	.cat {
		justify-self: start;
		padding: 2px 8px;
		border-radius: 999px;
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.05em;
		text-transform: uppercase;
	}

	.cat.upload {
		background: rgba(168, 85, 247, 0.16);
		color: #cfa8fb;
	}

	.cat.calendar {
		background: rgba(255, 77, 158, 0.16);
		color: var(--pink-soft);
	}

	.cat.settings {
		background: rgba(52, 211, 153, 0.14);
		color: var(--ok);
	}

	/* The Update tab's version, in place of a category. */
	.cat.version {
		background: var(--bg-elev);
		color: var(--text-dim);
		font-family: var(--mono);
		font-weight: 600;
		letter-spacing: 0;
		text-transform: none;
	}

	.what {
		min-width: 0;
	}

	.action {
		display: block;
		font-size: 13px;
		font-weight: 550;
	}

	.open {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		color: var(--text);
		text-decoration: none;
	}

	.open svg {
		flex: none;
		color: var(--text-faint);
		transition: transform 0.15s, color 0.15s;
	}

	.open:hover {
		color: var(--pink-soft);
	}

	.open:hover svg {
		color: var(--pink);
		transform: translateX(2px);
	}

	.timings {
		display: flex;
		flex-wrap: wrap;
		gap: 5px;
		margin-top: 5px;
	}

	.detail {
		display: block;
		margin-top: 2px;
		font-size: 11.5px;
		color: var(--text-faint);
		overflow-wrap: anywhere;
	}

	/* A tag, like the category badge — clicking it searches for that machine. */
	.device {
		justify-self: end;
		max-width: 100%;
		padding: 2px 9px;
		border-radius: 999px;
		background: var(--surface-3);
		border: 1px solid var(--border);
		font-size: 10.5px;
		font-weight: 650;
		letter-spacing: 0.03em;
		color: var(--text-dim);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		transition: background 0.14s, color 0.14s, border-color 0.14s;
	}

	.device:hover {
		border-color: var(--pink);
		color: var(--text);
	}

	.device.on {
		background: var(--accent-grad);
		border-color: transparent;
		color: #fff;
	}

	/* The worker's console: one dense monospace line per print, steps of a job
	   indented under it, tinted by what the wording says happened. */
	.console {
		list-style: none;
		margin: 0;
		padding: 6px 0;
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		background: var(--surface);
		font-family: var(--mono);
		font-size: 11.5px;
	}

	.console li {
		display: grid;
		grid-template-columns: 74px minmax(0, 1fr);
		gap: 12px;
		padding: 2px 16px;
		line-height: 1.55;
	}

	.console li:hover {
		background: var(--bg-elev);
	}

	.console .time {
		color: var(--text-faint);
		font-variant-numeric: tabular-nums;
	}

	.console .msg {
		padding-left: calc(var(--depth, 0) * 18px);
		color: var(--text-dim);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.console li.fail .msg {
		color: var(--danger);
	}

	.console li.skip .msg {
		color: var(--warn);
	}

	.console li.done .msg {
		color: var(--ok);
	}

	.banner code {
		font-family: var(--mono);
		font-size: 11.5px;
	}

	.foot {
		margin: 20px 0 0;
		font-size: 11.5px;
		color: var(--text-faint);
	}

	.foot strong {
		color: var(--text-dim);
		font-weight: 600;
	}

	@media (max-width: 860px) {
		.day li {
			grid-template-columns: 100px minmax(0, 1fr);
			gap: 8px 12px;
		}
		.cat {
			grid-row: 2;
		}
		.device {
			justify-self: start;
		}
	}
</style>
