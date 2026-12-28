<script lang="ts">
	import PlatformIcon from './PlatformIcon.svelte';
	import { PLATFORMS } from '$lib/platforms';
	import { makeTime } from '$lib/format';
	import { HOUR_MS, hourOf, hourRows, type ReadRun } from '$lib/hourviews';
	import { viewsAt, type Post } from '$lib/releases';
	import { listVideoRenames } from '$lib/repo';
	import { titleChange, type TitleRequest } from '$lib/retitle';
	import { titleRequests } from '$lib/stores/titlerequests.svelte';

	/**
	 * Beside an opened row's facts: the views it gained on YouTube in each of its
	 * first hours (hourviews.ts), and the renames flock carried out on it, by hand or
	 * by an extension, each with the views it had by then.
	 */
	let { posts, runs, now }: { posts: Post[]; runs: ReadRun[]; now: number } = $props();

	const youtube = $derived(posts.find((p) => p.platform === 'youtube'));
	const rows = $derived(youtube ? hourRows(youtube, now, runs) : []);
	const known = $derived(rows.some((r) => r.views !== null));
	const most = $derived(Math.max(1, ...rows.map((r) => r.views ?? 0)));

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
	const several = $derived(new Set(renames.map((r) => r.request.platform)).size > 1);

	const clock = (ms: number) => makeTime(new Date(ms).getHours(), new Date(ms).getMinutes());
	const day = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
	const num = (n: number) => n.toLocaleString();

	function age(ms: number): string {
		const m = Math.max(0, Math.floor(ms / 60_000));
		if (m < 60) return `${m} min`;
		if (m < 48 * 60) return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
		return `${Math.floor(m / 1440)} days`;
	}

	/** An hour's tooltip: the clock hour it is. */
	function hourTitle(released: number, hour: number, views: number | null): string {
		const from = released + (hour - 1) * HOUR_MS;
		const when = `${clock(from)}–${clock(from + HOUR_MS)}`;
		if (views === null) return `${when}: flock was not reading it`;
		return from + HOUR_MS > now ? `${when}, still running` : when;
	}

	const renamedIn = (hour: number) => renames.filter((r) => r.post === youtube && hourOf(r.post.at, r.at) === hour);
</script>

{#if rows.length > 0 || renames.length > 0}
	<div class="side">
	{#if renames.length > 0}
		<div class="block">
			<h4>Renames</h4>
			<ol class="log">
				<li>
					<span class="t">{renames[0].request.before}</span>
					<span class="m">Released {day(renames[0].post.at)}, {clock(renames[0].post.at)}</span>
				</li>
				{#each renames as r (r.request.id)}
					{@const d = titleChange(r.request.before, r.request.title)}
					{@const views = viewsAt(r.post, r.at)}
					<li>
						<span class="t">{d.head}{#if d.removed}<s>{d.removed}</s>{/if}{#if d.added}<ins>{d.added}</ins>{/if}{d.tail}</span>
						<span class="m">
							{day(r.at)}, {clock(r.at)} · after {age(r.at - r.post.at)}{#if views !== null}&nbsp;· at {num(views)} views{/if}{#if r.request.device}&nbsp;· {r.request.device}{/if}{#if several}&nbsp;· {PLATFORMS[r.request.platform].label}{/if}
						</span>
					</li>
				{/each}
			</ol>
		</div>
	{/if}
	{#if youtube && rows.length > 0}
		<div class="block">
			<h4><PlatformIcon platform="youtube" size={13} /> Views per hour</h4>
			{#if known}
				<ol class="hours" aria-label="Views gained on YouTube in each hour after release">
					{#each rows as row (row.hour)}
						{@const named = renamedIn(row.hour)}
						<li class:running={row.running} title={hourTitle(youtube.at, row.hour, row.views)}>
							<span class="h">{row.hour} h</span>
							<span class="sum">
								<i style:width="{Math.max(0, ((row.views ?? 0) / most) * 100)}%"></i>
								<b>{row.views === null ? '—' : num(row.views)}</b>
								{#if named.length}<em title={named.map((r) => `${clock(r.at)}: “${r.request.title}”`).join('\n')}>renamed</em>{/if}
							</span>
						</li>
					{/each}
				</ol>
			{:else}
				<p class="none">flock was not reading it in its first hours.</p>
			{/if}
		</div>
	{/if}
	</div>
{/if}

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

	.side {
		display: grid;
		align-content: start;
		gap: 12px;
		min-width: 0;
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
		max-width: 360px;
		font-size: 12px;
		font-variant-numeric: tabular-nums;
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

	.log {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 8px;
		font-size: 12px;
	}

	.t {
		display: block;
		color: var(--text);
		overflow-wrap: anywhere;
	}

	.t ins,
	.t s {
		color: #4da3ff;
		font-weight: 700;
	}

	.t ins {
		text-decoration: none;
	}

	.m {
		color: var(--text-dim);
		font-size: 11.5px;
	}
</style>
