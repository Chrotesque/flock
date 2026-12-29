<script lang="ts">
	import { flip } from 'svelte/animate';
	import { base } from '$app/paths';
	import PlatformIcon from '$lib/components/PlatformIcon.svelte';
	import { brands } from '$lib/stores/brands.svelte';
	import { workers } from '$lib/stores/workers.svelte';
	import { workerHistory } from '$lib/stores/workerhistory.svelte';
	import { attention } from '$lib/stores/attention.svelte';
	import { tookWords, workerEntries, type WorkerEntry } from '$lib/workerentries';

	/**
	 * What the workers do and did in the last 48 hours (v0.29.0, the user's
	 * design), opened by the sidebar's worker tiles: an entry per task, the
	 * newest on top, with a check, an X or how far it is. It was To finish's
	 * Worker section, which only knew what was in hand.
	 */
	brands.load();
	brands.enter('worker', { mode: 'none' });

	$effect(() => workerHistory.follow());

	/** A time on this machine's clock, with the day when it is not today. */
	function clock(at: string | number): string {
		const date = new Date(at);
		const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
		return date.toDateString() === new Date(workers.now).toDateString()
			? time
			: `${date.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })} ${time}`;
	}

	const beats = $derived(workers.known ? workers.beats : {});
	const entries = $derived(workerEntries(beats, workerHistory.items, attention.targets, workers.now, clock));

	const NAMES = { nas: 'NAS', local: 'PC', all: 'Worker' };
	const STATES: Record<WorkerEntry['state'], string> = {
		working: 'Working',
		held: 'Waiting for its time',
		done: 'Done',
		failed: 'Failed',
		retry: 'Will be tried again',
		checking: 'Being checked',
		interrupted: 'Interrupted',
		stopped: 'Put back'
	};
	const ICONS: Partial<Record<WorkerEntry['state'], string>> = {
		done: 'M5 12l5 5l10 -10',
		failed: 'M6 6l12 12M18 6l-12 12',
		interrupted: 'M6 6l12 12M18 6l-12 12',
		held: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18',
		retry: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4',
		checking: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4',
		stopped: 'M6 12h12'
	};

	function heading(entry: WorkerEntry): string {
		const brand = brands.multiple ? (brands.byId(entry.brand)?.name ?? '') : '';
		return [brand, entry.title || entry.what].filter(Boolean).join(': ');
	}
</script>

<div class="page">
	<header>
		<h1>Worker</h1>
		<p>{workers.view.dots.map((dot) => dot.title).join(' · ')}</p>
		<p>Everything of the last 48 hours, the newest on top.</p>
	</header>

	{#if workerHistory.error}
		<p class="banner error">Could not read what the workers did: {workerHistory.error}</p>
	{/if}

	{#if entries.length > 0}
		<ul>
			{#each entries as entry (entry.id)}
				<li class={entry.state} animate:flip={{ duration: 200 }}>
					<span class="mark" role="img" aria-label={STATES[entry.state]} title={STATES[entry.state]}>
						{#if ICONS[entry.state]}
							<svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
								<path d={ICONS[entry.state]} stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
							</svg>
						{:else}
							<span class="spinner"></span>
						{/if}
					</span>
					<div class="body">
						<div class="head">
							{#if entry.job}
								<a class="title" href="{base}/log/upload?job={encodeURIComponent(entry.job)}" title="Open this upload in the Log">{heading(entry)}</a>
							{:else}
								<span class="title" title={heading(entry)}>{heading(entry)}</span>
							{/if}
							<span class="when">{NAMES[entry.role]} · {clock(entry.at)}{entry.took === null ? '' : ` · took ${tookWords(entry.took)}`}</span>
						</div>
						<div class="row">
							{#if entry.platform}<PlatformIcon platform={entry.platform} size={18} />{/if}
							{#if entry.title}<span class="what">{entry.what}</span>{/if}
							{#if entry.state === 'working'}
								<span class="bar" aria-hidden="true">
									{#if entry.progress === undefined || entry.progress >= 100}<span class="busy"></span>{:else}<span style:width="{entry.progress}%"></span>{/if}
								</span>
							{/if}
							<span class="words" title={entry.words}>{entry.words}</span>
						</div>
					</div>
				</li>
			{/each}
		</ul>
	{:else if workerHistory.known && workers.known}
		<p class="none">Nothing in the last 48 hours.</p>
	{:else if !workerHistory.error}
		<p class="none">Reading…</p>
	{/if}
</div>

<style>
	.page {
		max-width: 1180px;
		margin: 0 auto;
	}

	h1 {
		font-size: 23px;
	}

	header {
		margin-bottom: 20px;
	}

	header p {
		margin: 5px 0 0;
		font-size: 13px;
		color: var(--text-dim);
	}

	ul {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 8px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		display: grid;
		grid-template-columns: 24px minmax(0, 1fr);
		align-items: center;
		gap: 14px;
		padding: 11px 16px;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
	}

	li.working,
	li.held {
		border-color: var(--purple);
	}

	.mark {
		display: grid;
		place-items: center;
		color: var(--text-dim);
	}

	.done .mark {
		color: var(--ok);
	}

	.failed .mark,
	.interrupted .mark,
	.failed .words,
	.interrupted .words {
		color: var(--danger);
	}

	.retry .mark,
	.checking .mark,
	.retry .words,
	.checking .words {
		color: var(--warn);
	}

	.body {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 6px;
	}

	.head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 16px;
	}

	.title {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 14px;
		font-weight: 560;
		color: var(--text);
		text-decoration: none;
	}

	a.title:hover {
		color: var(--pink-soft);
	}

	.when {
		flex: none;
		font-size: 12px;
		color: var(--text-dim);
		font-variant-numeric: tabular-nums;
	}

	.row {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 18px;
		font-size: 13px;
		color: var(--text-dim);
	}

	.what {
		flex: none;
		color: var(--text);
	}

	.words {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}

	.bar {
		position: relative;
		flex: 0 1 240px;
		min-width: 60px;
		height: 6px;
		border-radius: 3px;
		background: var(--border);
		overflow: hidden;
	}

	.bar > span {
		position: absolute;
		inset: 0 auto 0 0;
		border-radius: 3px;
		background: var(--accent-grad);
		transition: width 0.6s ease;
	}

	.bar > .busy {
		width: 30%;
		animation: busy 1.4s ease-in-out infinite alternate;
	}

	@keyframes busy {
		to {
			left: 70%;
		}
	}

	.spinner {
		width: 18px;
		height: 18px;
		border-radius: 50%;
		border: 2px solid var(--surface-3);
		border-top-color: var(--pink-soft);
		animation: spin 0.9s linear infinite;
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}

	.none {
		color: var(--text-dim);
	}

	@media (prefers-reduced-motion: reduce) {
		.spinner,
		.bar > .busy {
			animation: none;
		}

		.bar > .busy {
			left: 35%;
		}
	}
</style>
