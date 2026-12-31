<script lang="ts">
	import PlatformIcon from './PlatformIcon.svelte';
	import { PLATFORMS } from '$lib/platforms';
	import { makeTime } from '$lib/format';
	import { HOURS_SHOWN, HOUR_MS, UNREAD_MS, UNREAD_SLOW_MS, hourOf, hourRows, laterViews, listedViews, releaseStamp, sharePercent, type ReadRun } from '$lib/hourviews';
	import { type Post } from '$lib/releases';
	import { listChangesOf, listVideoRenames } from '$lib/repo';
	import type { TitleRequest } from '$lib/retitle';
	import { titleRequests } from '$lib/stores/titlerequests.svelte';
	import { videoChanges } from '$lib/stores/videochanges.svelte';
	import { groupNotes, madeNotes, type MadeNote, type VideoChange } from '$lib/videochanges';
	import HandIcon from './HandIcon.svelte';

	/**
	 * Under an opened row's curve, one matrix of the views gained in each of the
	 * first hours (hourviews.ts): the hours down the left once, a column of bars
	 * per video still up under its platform's heading (numbered oldest first when
	 * a platform has several), with the way to the video and to everything the
	 * platform reports about it over each. An hour in which flock renamed a video,
	 * gave it another cover or made it private or public says so at the right of
	 * its cell, with a hand in front when it was not an extension. Under them
	 * their sum, then what came after them.
	 */
	let {
		posts,
		runsOf,
		now,
		oninfo
	}: {
		posts: Post[];
		/** When a post's numbers were read. */
		runsOf: (post: Post) => ReadRun[];
		now: number;
		/** Opens everything the platform reports about its post. */
		oninfo: (post: Post) => void;
	} = $props();

	const groups = $derived(
		[...new Set(posts.map((p) => p.platform))].map((platform) => {
			const lanes = posts
				.filter((p) => p.platform === platform)
				.sort((a, b) => a.at - b.at)
				.map((post, i) => ({
					post,
					n: i + 1,
					rows: hourRows(post, now, runsOf(post), platform === 'youtube' ? UNREAD_MS : UNREAD_SLOW_MS),
					listed: listedViews(post, now),
					later: laterViews(post, now)
				}));
			// Each platform's bars against its own best hour, over all its videos.
			const most = Math.max(1, ...lanes.flatMap((l) => l.rows.map((r) => r.views ?? 0)));
			return { platform, label: PLATFORMS[platform].label, several: lanes.length > 1, lanes: lanes.map((l) => ({ ...l, most })) };
		})
	);
	const lanes = $derived(groups.flatMap((g) => g.lanes.map((lane, i) => ({ ...lane, label: g.label, several: g.several, first: i === 0 }))));
	const hours = $derived(Math.max(0, ...lanes.map((l) => l.rows.length)));
	const known = $derived(lanes.some((l) => l.rows.some((r) => r.views !== null)));

	/* ---- what was done to them ---- */

	let stored = $state<TitleRequest[]>([]);
	let storedChanges = $state<VideoChange[]>([]);
	const ids = $derived(posts.map((p) => p.id).join(' '));
	$effect(() => {
		const wanted = ids.split(' ').filter(Boolean);
		let gone = false;
		void listVideoRenames(wanted).then((list) => {
			if (!gone) stored = list;
		});
		void listChangesOf(wanted).then((list) => {
			if (!gone) storedChanges = list;
		});
		return () => {
			gone = true;
		};
	});

	const byId = <T extends { id: string }>(...lists: T[][]) => [...new Map(lists.flat().map((r) => [r.id, r])).values()];
	/** Oldest first; those of the last day arrive live. */
	const made = $derived(madeNotes(byId(stored, titleRequests.rows), byId(storedChanges, videoChanges.rows)));

	const clock = (ms: number) => makeTime(new Date(ms).getHours(), new Date(ms).getMinutes());
	const num = (n: number) => n.toLocaleString();

	/** An hour's tooltip: the clock hour it is. */
	function hourTitle(released: number, hour: number, views: number | null): string {
		const from = released + (hour - 1) * HOUR_MS;
		const when = `${clock(from)}–${clock(from + HOUR_MS)}`;
		if (views === null) return `${when}: flock was not reading it`;
		return from + HOUR_MS > now ? `${when}, still running` : when;
	}

	/** What was done to a video in an hour after its release; after the listed hours with `hour` null. */
	const madeIn = (post: Post, hour: number | null) =>
		made.filter((n) => n.platform === post.platform && n.video === post.id && (hour === null ? hourOf(post.at, n.at) > HOURS_SHOWN : hourOf(post.at, n.at) === hour));
	const showLater = $derived(lanes.some((l) => (l.later?.views ?? 0) > 0 || madeIn(l.post, null).length > 0));
	const stamp = (at: number) => releaseStamp(at).slice(0, -3);
</script>

{#snippet notes(list: MadeNote[], dated = false)}
	{#if list.length}
		<span class="notes">
			{#each groupNotes(list) as g (`${g.word}:${g.byHand}`)}
				<em title={g.notes.map((n) => `${dated ? stamp(n.at) : clock(n.at)}, ${n.byHand ? `by hand${n.by ? ` (${n.by})` : ''}` : 'automatic'}. ${n.words}`).join('\n')}
					>{#if g.byHand}<HandIcon size={12} />{/if}{g.word}{g.notes.length > 1 ? ` ×${g.notes.length}` : ''}</em
				>
			{/each}
		</span>
	{/if}
{/snippet}

<div class="matrix">
	<h4>Views per hour</h4>
	<div class="scroll">
		<table style:--lanes={lanes.length}>
			<colgroup>
				<col class="hcol" />
				{#each lanes as lane (lane.post.id)}<col />{/each}
			</colgroup>
			<thead>
				<tr class="platforms">
					<td></td>
					{#each groups as g (g.platform)}
						<th scope="colgroup" colspan={g.lanes.length} class="first">
							<span class="pname"><PlatformIcon platform={g.platform} size={13} /> {g.label}</span>
						</th>
					{/each}
				</tr>
				<tr class="videos">
					<td></td>
					{#each lanes as { post, n, label, several, first } (post.id)}
						<th scope="col" class:first>
							<span class="head">
								{#if several}<span class="n">#{n}</span>{/if}
								<span class="total" title="All its views on {label} so far">{post.views === null ? '—' : num(post.views)}</span>
								{#if post.url}
									<a class="act" href={post.url} target="_blank" rel="noopener" title="Open video #{n} on {label}" aria-label="Open video #{n} on {label}">
										<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M4.5 2.8v10.4L13 8z" /></svg>
									</a>
								{/if}
								<button class="act" onclick={() => oninfo(post)} title="Everything {label} reports about video #{n}" aria-label="Everything {label} reports about video #{n}">
									<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><circle cx="8" cy="8" r="6" /><path d="M8 7.3v3.6M8 5v.1" /></svg>
								</button>
								<span class="at" title={releaseStamp(post.at)}>{stamp(post.at)}</span>
							</span>
						</th>
					{/each}
				</tr>
			</thead>
			{#if known}
				<tbody>
					{#each { length: hours } as _, i (i)}
						<tr>
							<th scope="row">{i + 1} h</th>
							{#each lanes as { post, rows, most, first } (post.id)}
								{@const row = rows[i]}
								<td class:first>
									{#if row}
										<span class="sum" class:running={row.running} title={hourTitle(post.at, row.hour, row.views)}>
											<i style:width="{Math.max(0, ((row.views ?? 0) / most) * 100)}%"></i>
											<b>{row.views === null ? '—' : num(row.views)}</b>
											{@render notes(madeIn(post, row.hour))}
										</span>
									{/if}
								</td>
							{/each}
						</tr>
					{/each}
				</tbody>
				<tfoot>
					<tr class="listed">
						<th scope="row" title="The hours above together">Sum</th>
						{#each lanes as { post, listed, first } (post.id)}
							<td class:first><span class="sum"><b>{listed === null ? '—' : num(listed)}</b></span></td>
						{/each}
					</tr>
					{#if showLater}
						<tr>
							<th scope="row">Later</th>
							{#each lanes as { post, later, first } (post.id)}
								<td class:first>
									{#if later}
										<span class="sum" title={later.views === null ? 'flock first read it later than that' : `Since ${stamp(post.at + HOURS_SHOWN * HOUR_MS)}`}>
											<b>{later.views === null ? '—' : `${later.views > 0 ? '+' : ''}${num(later.views)}`}</b>
											{#if later.share !== null}<span class="share" title="Of all its views">({sharePercent(later.share)})</span>{/if}
											<span class="more">in {num(later.hours)}h</span>
											{@render notes(madeIn(post, null), true)}
										</span>
									{/if}
								</td>
							{/each}
						</tr>
					{/if}
				</tfoot>
			{/if}
		</table>
	</div>
	{#if !known && hours > 0}
		<p class="none">flock was not reading it in its first hours.</p>
	{/if}
</div>

<style>
	.matrix {
		grid-column: 1 / -1;
		min-width: 0;
	}

	h4 {
		margin: 6px 0 8px;
		font-size: 11px;
		font-weight: 650;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--text-faint);
	}

	.scroll {
		overflow-x: auto;
	}

	/* The hours as wide as they need, every video the same. */
	table {
		width: 100%;
		min-width: calc(44px + var(--lanes) * 196px);
		table-layout: fixed;
		border-collapse: collapse;
		font-size: 12px;
		font-variant-numeric: tabular-nums;
	}

	.hcol {
		width: 44px;
	}

	th,
	td {
		padding: 1px 8px;
		text-align: left;
		vertical-align: middle;
		font-weight: 400;
	}

	/* A line where a platform begins. */
	.first {
		border-left: 1px solid var(--border);
	}

	/* A dashed one between a platform's own videos. */
	.videos > * + :not(.first),
	td:not(.first) {
		border-left: 1px dashed var(--border-strong);
	}

	.platforms > td,
	.videos > :first-child {
		border-left: 0;
	}

	.platforms th {
		padding-block: 2px;
		vertical-align: top;
		font-size: 11px;
		font-weight: 650;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--text-dim);
	}

	.pname {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		vertical-align: top;
	}

	.at {
		font-size: 11px;
		font-weight: 400;
		letter-spacing: 0;
		white-space: nowrap;
		color: var(--text-faint);
	}

	.videos > * {
		padding-block: 3px 7px;
		vertical-align: top;
		border-bottom: 1px solid var(--border);
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 3px 5px;
	}

	.n {
		margin-right: 3px;
		color: var(--text-faint);
	}

	.total {
		margin-right: 3px;
		font-size: 13px;
		font-weight: 650;
		color: var(--text);
	}

	.head .at {
		margin-left: 4px;
	}

	.act {
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		padding: 0;
		border: 1px solid var(--border-strong);
		border-radius: 7px;
		background: var(--surface);
		color: var(--text-dim);
		cursor: pointer;
	}

	.act:hover,
	.act:focus-visible {
		color: var(--text);
		border-color: var(--pink-soft);
	}

	.act svg {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	tbody tr:first-child > * {
		padding-top: 5px;
	}

	tbody tr:last-child > * {
		padding-bottom: 5px;
	}

	tbody tr:nth-child(even) > * {
		background: #231f31;
	}

	tbody tr:hover > * {
		background: var(--surface-3);
	}

	th[scope='row'] {
		padding-left: 0;
		text-align: right;
		white-space: nowrap;
		color: var(--text-dim);
	}

	tfoot > tr > * {
		padding-block: 5px;
		border-top: 1px solid var(--border);
	}

	/* A double line closes the hours, as under a sum. */
	tfoot > tr.listed > * {
		border-top: 3px double var(--border-strong);
	}

	.sum {
		position: relative;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0 6px;
		padding: 0 6px;
		min-height: 17px;
	}

	.sum i {
		position: absolute;
		inset: 0 auto 0 0;
		border-radius: 3px;
		background: var(--border-strong);
		opacity: 0.55;
	}

	.sum b {
		position: relative;
		font-weight: 600;
	}

	.running b {
		color: var(--text-dim);
		font-style: italic;
	}

	.share {
		color: var(--text-dim);
	}

	.more {
		color: var(--text-faint);
	}

	/* Right-bound in its cell, over the bar. */
	.notes {
		position: relative;
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 0 9px;
		margin-left: auto;
	}

	.notes em {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		font-style: normal;
		font-size: 11px;
		white-space: nowrap;
		color: #4da3ff;
	}

	.none {
		margin: 8px 0 0;
		font-size: 12px;
		color: var(--text-faint);
	}

	@media (max-width: 640px) {
		/* Swiped sideways, the hours stay. */
		tr > :first-child {
			position: sticky;
			left: 0;
			z-index: 1;
		}

		thead tr > :first-child,
		tbody tr:nth-child(odd) > :first-child,
		tfoot tr > :first-child {
			background: var(--surface-2);
		}
	}
</style>
