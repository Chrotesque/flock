<script lang="ts">
	import PlatformIcon from './PlatformIcon.svelte';
	import { PLATFORMS } from '$lib/platforms';
	import { makeTime } from '$lib/format';
	import { HOUR_MS, UNREAD_MS, UNREAD_SLOW_MS, hourOf, hourRows, releaseStamp, type ReadRun } from '$lib/hourviews';
	import { type Post } from '$lib/releases';
	import { listVideoRenames } from '$lib/repo';
	import type { TitleRequest } from '$lib/retitle';
	import { titleRequests } from '$lib/stores/titlerequests.svelte';

	/**
	 * Under an opened row's curve, a column per platform with the views gained in
	 * each of the first hours (hourviews.ts). Several videos on a platform, those
	 * still up, share its column: a lane of bars each, numbered oldest first, over
	 * one list of hours and one scale. Over each lane the way to the video and to
	 * everything the platform reports about it. An hour in which flock renamed a
	 * video, by hand or by an extension, is marked.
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

	const columns = $derived(
		[...new Set(posts.map((p) => p.platform))].map((platform) => {
			const lanes = posts
				.filter((p) => p.platform === platform)
				.sort((a, b) => a.at - b.at)
				.map((post, i) => {
					const rows = hourRows(post, now, runsOf(post), platform === 'youtube' ? UNREAD_MS : UNREAD_SLOW_MS);
					return { post, rows, n: i + 1 };
				});
			const views = lanes.flatMap((l) => l.rows.map((r) => r.views));
			return {
				platform,
				lanes,
				hours: Math.max(0, ...lanes.map((l) => l.rows.length)),
				known: views.some((v) => v !== null),
				// Each platform's bars against its own best hour, over all its videos.
				most: Math.max(1, ...views.map((v) => v ?? 0))
			};
		})
	);
	/** Then every column keeps room for the lanes' dates, so the hours line up across platforms. */
	const several = $derived(columns.some((c) => c.lanes.length > 1));

	/* ---- renames ---- */

	let stored = $state<TitleRequest[]>([]);
	const ids = $derived(posts.map((p) => p.id).join(' '));
	$effect(() => {
		const wanted = ids.split(' ').filter(Boolean);
		let gone = false;
		void listVideoRenames(wanted).then((list) => {
			if (!gone) stored = list;
		});
		return () => {
			gone = true;
		};
	});

	interface Rename {
		request: TitleRequest;
		post: Post;
		at: number;
	}
	/** Done ones, oldest first; those of the last day arrive live. */
	const renames = $derived.by((): Rename[] => {
		const byId = new Map([...stored, ...titleRequests.rows].map((r) => [r.id, r]));
		return [...byId.values()]
			.flatMap((request) => {
				const post = posts.find((p) => p.platform === request.platform && p.id === request.video_id);
				const at = Date.parse(request.updated.replace(' ', 'T'));
				return post && request.status === 'done' && Number.isFinite(at) ? [{ request, post, at }] : [];
			})
			.sort((a, b) => a.at - b.at);
	});

	const clock = (ms: number) => makeTime(new Date(ms).getHours(), new Date(ms).getMinutes());
	const num = (n: number) => n.toLocaleString();

	/** An hour's tooltip: the clock hour it is. */
	function hourTitle(released: number, hour: number, views: number | null): string {
		const from = released + (hour - 1) * HOUR_MS;
		const when = `${clock(from)}–${clock(from + HOUR_MS)}`;
		if (views === null) return `${when}: flock was not reading it`;
		return from + HOUR_MS > now ? `${when}, still running` : when;
	}

	const renamedIn = (post: Post, hour: number) =>
		renames.filter((r) => r.request.platform === post.platform && r.request.video_id === post.id && hourOf(post.at, r.at) === hour);
</script>

<div class="columns">
	{#each columns as { platform, lanes, hours, known, most } (platform)}
		{@const label = PLATFORMS[platform].label}
		<section class="block" aria-label={label}>
			<h4><PlatformIcon {platform} size={13} /> {label}{#if lanes.length === 1}&nbsp;@ {releaseStamp(lanes[0].post.at)}{/if}</h4>
			<h5>Views per hour</h5>
			<div class="hours" style:--lanes={lanes.length}>
				<div class="line heads">
					<span></span>
					{#each lanes as { post, n } (post.id)}
						<div class="head">
							<span class="n">#{n}</span>
							{#if post.url}
								<a class="act" href={post.url} target="_blank" rel="noopener" title="Open video #{n} on {label}" aria-label="Open video #{n} on {label}">
									<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M4.5 2.8v10.4L13 8z" /></svg>
								</a>
							{/if}
							<button class="act" onclick={() => oninfo(post)} title="Everything {label} reports about video #{n}" aria-label="Everything {label} reports about video #{n}">
								<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><circle cx="8" cy="8" r="6" /><path d="M8 7.3v3.6M8 5v.1" /></svg>
							</button>
							{#if several}
								<span class="date" title={releaseStamp(post.at)}>{lanes.length > 1 ? releaseStamp(post.at).slice(0, -3) : ''}</span>
							{/if}
						</div>
					{/each}
				</div>
				{#if known}
					<ol aria-label="Views gained on {label} in each hour after release">
						{#each { length: hours } as _, i (i)}
							<li class="line">
								<span class="h">{i + 1} h</span>
								{#each lanes as { post, rows } (post.id)}
									{@const row = rows[i]}
									{#if row}
										{@const named = renamedIn(post, row.hour)}
										<span class="sum" class:running={row.running} title={hourTitle(post.at, row.hour, row.views)}>
											<i style:width="{Math.max(0, ((row.views ?? 0) / most) * 100)}%"></i>
											<b>{row.views === null ? '—' : num(row.views)}</b>
											{#if named.length}
												<em class:dot={lanes.length > 1} title={named.map((r) => `Renamed ${clock(r.at)}: “${r.request.title}”`).join('\n')}
													>{lanes.length > 1 ? '' : 'renamed'}</em
												>
											{/if}
										</span>
									{:else}
										<span></span>
									{/if}
								{/each}
							</li>
						{/each}
					</ol>
				{/if}
			</div>
			{#if !known && hours > 0}
				<p class="none">flock was not reading it in its first hours.</p>
			{/if}
		</section>
	{/each}
</div>

<style>
	h4 {
		display: flex;
		align-items: center;
		gap: 6px;
		margin: 6px 0 8px;
		font-size: 11px;
		font-weight: 650;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--text-faint);
	}

	h5 {
		margin: 0 0 7px;
		font-size: 10.5px;
		font-weight: 650;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--text-faint);
	}

	/* The platforms the video is on share the whole width. */
	.columns {
		grid-column: 1 / -1;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(250px, 100%), 1fr));
		gap: 14px 28px;
		min-width: 0;
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		align-content: start;
		gap: 3px 5px;
		min-width: 0;
	}

	.n {
		margin-right: 3px;
		font-weight: 650;
		color: var(--text);
	}

	.date {
		flex-basis: 100%;
		min-height: 15px;
		overflow: hidden;
		white-space: nowrap;
		font-size: 11px;
		line-height: 15px;
		color: var(--text-faint);
	}

	/* One column under the other: nothing to line up with. */
	@media (max-width: 640px) {
		.date:empty {
			display: none;
		}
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

	.block {
		min-width: 0;
	}

	/* The hours, then a lane per video, each as wide as the others. */
	.hours {
		display: grid;
		grid-template-columns: max-content repeat(var(--lanes), minmax(0, 1fr));
		column-gap: 10px;
		max-width: 720px;
		font-size: 12px;
		font-variant-numeric: tabular-nums;
	}

	ol {
		grid-column: 1 / -1;
		display: grid;
		grid-template-columns: subgrid;
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.line {
		grid-column: 1 / -1;
		display: grid;
		grid-template-columns: subgrid;
		align-items: center;
		min-height: 20px;
	}

	.heads {
		align-items: start;
		margin-bottom: 5px;
	}

	.h {
		color: var(--text-dim);
		text-align: right;
	}

	.running b {
		color: var(--text-dim);
		font-style: italic;
	}

	.sum {
		position: relative;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 1px 6px;
		min-height: 17px;
	}

	.sum i {
		position: absolute;
		inset: 1px auto 1px 0;
		border-radius: 3px;
		background: var(--border-strong);
		opacity: 0.55;
	}

	.sum b,
	.sum em {
		position: relative;
		font-weight: 600;
	}

	.sum em.dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: #4da3ff;
	}

	.sum em {
		margin-left: auto;
		font-style: normal;
		font-size: 11px;
		color: #4da3ff;
	}

	.none {
		margin: 0;
		font-size: 12px;
		color: var(--text-faint);
	}

</style>
