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
	 * Under an opened row's curve, a column per platform: when it went out, the
	 * way to it and to everything the platform reports, and the views it gained in
	 * each of its first hours (hourviews.ts), an hour in which flock renamed it — by
	 * hand or by an extension — marked.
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
		posts.map((post) => {
			const rows = hourRows(post, now, runsOf(post), post.platform === 'youtube' ? UNREAD_MS : UNREAD_SLOW_MS);
			return {
				post,
				rows,
				known: rows.some((r) => r.views !== null),
				// Each platform's bars against its own best hour.
				most: Math.max(1, ...rows.map((r) => r.views ?? 0))
			};
		})
	);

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
	{#each columns as { post, rows, known, most } (`${post.platform}:${post.id}`)}
		{@const label = PLATFORMS[post.platform].label}
		<section class="block" aria-label={label}>
			<h4><PlatformIcon platform={post.platform} size={13} /> {label} @ {releaseStamp(post.at)}</h4>
			<div class="acts">
				{#if post.url}
					<a class="act" href={post.url} target="_blank" rel="noopener" title="Open the video on {label}">
						<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M4.5 2.8v10.4L13 8z" /></svg>
						Link
					</a>
				{/if}
				<button class="act" onclick={() => oninfo(post)} title="Everything {label} reports about it">
					<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><circle cx="8" cy="8" r="6" /><path d="M8 7.3v3.6M8 5v.1" /></svg>
					Info
				</button>
			</div>
			{#if known}
				<h5>Views per hour</h5>
				<ol class="hours" aria-label="Views gained on {label} in each hour after release">
					{#each rows as row (row.hour)}
						{@const named = renamedIn(post, row.hour)}
						<li class:running={row.running} title={hourTitle(post.at, row.hour, row.views)}>
							<span class="h">{row.hour} h</span>
							<span class="sum">
								<i style:width="{Math.max(0, ((row.views ?? 0) / most) * 100)}%"></i>
								<b>{row.views === null ? '—' : num(row.views)}</b>
								{#if named.length}<em title={named.map((r) => `${clock(r.at)}: “${r.request.title}”`).join('\n')}>renamed</em>{/if}
							</span>
						</li>
					{/each}
				</ol>
			{:else if rows.length > 0}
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
		margin: 12px 0 4px;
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

	.acts {
		display: flex;
		gap: 8px;
	}

	.act {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 5px 11px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: var(--text-dim);
		font: inherit;
		font-size: 12px;
		line-height: 1.3;
		text-decoration: none;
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

	.hours {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: max-content minmax(90px, 1fr);
		column-gap: 12px;
		max-width: 720px;
		font-size: 12px;
		font-variant-numeric: tabular-nums;
	}

	.acts + .none {
		margin-top: 12px;
	}

	.hours li {
		grid-column: 1 / -1;
		display: grid;
		grid-template-columns: subgrid;
		align-items: center;
		min-height: 20px;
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
