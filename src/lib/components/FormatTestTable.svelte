<script lang="ts">
	import type { Snippet } from 'svelte';
	import PlatformIcon from './PlatformIcon.svelte';
	import { averageCount, shortCount } from '$lib/format';
	import { PLATFORMS } from '$lib/platforms';
	import { TREND, changeWords } from '$lib/trend';
	import {
		CONFIDENCE_LABELS,
		FORMAT_METRICS,
		METRIC_LABELS,
		STANDARD,
		ageWords,
		bestOn,
		colourHex,
		compareStyles,
		rankStyles,
		videoValue,
		type FormatMetric,
		type FormatTest,
		type FormatVerdict,
		type Standings,
		type Style
	} from '$lib/formattest';
	import type { Release } from '$lib/releases';

	/**
	 * Standard and format tests under one another: how many videos each has,
	 * every metric with how far it is from the style they are set against, and
	 * each video as a dot on the metric they are ranked by. A row opens to its
	 * platforms, in the same columns, and whatever `details` adds.
	 */
	let {
		standings,
		tests,
		against = STANDARD,
		standardName = 'Standard',
		metric = $bindable('views'),
		expanded = $bindable(null),
		details
	}: {
		standings: Standings;
		tests: FormatTest[];
		/** The style every difference is worked out against. */
		against?: string;
		standardName?: string;
		metric?: FormatMetric;
		/** The open row's style, null for none ('' is Standard). */
		expanded?: string | null;
		details?: Snippet<[string]>;
	} = $props();

	const styles = $derived([standings.standard, ...standings.tests]);
	const styleOf = (id: string): Style => styles.find((s) => s.id === id) ?? standings.standard;
	const testOf = (id: string) => tests.find((t) => t.id === id);
	const nameOf = (id: string) => (id === STANDARD ? standardName : (testOf(id)?.name ?? ''));
	const colourOf = (id: string) => (id === STANDARD ? 'var(--text-dim)' : colourHex(testOf(id)?.colour ?? ''));

	/** Against Standard whatever is shown: what the order and the best marks go by, so neither jumps with `against`. */
	const base = $derived(styles.map((s) => compareStyles(standings, s.id)));
	const order = $derived(rankStyles(base, metric).map((r) => r.id));
	const shown = $derived(new Map(styles.map((s) => [s.id, compareStyles(standings, s.id, against)])));

	/** The style clearly best on each metric. */
	const best = $derived(new Map(FORMAT_METRICS.map((m) => [m, bestOn(base, m)])));

	const most = $derived(Math.max(1, ...styles.map((s) => s.videos.length + s.coming)));

	/* ---- each video as a dot ---- */

	interface Dot {
		release: Release;
		value: number;
		/** Platforms it lacks: drawn hollow, and left out of the middle. */
		missing: string[];
	}
	const dots = $derived(
		new Map(
			styles.map((s) => [
				s.id,
				s.counted.flatMap((release): Dot[] => {
					const over = shown.get(s.id)?.metrics[metric].platforms ?? [];
					const v = videoValue(release, metric, over.length ? over : standings.platforms, standings.ageDays);
					return v ? [{ release, value: v.value, missing: v.missing.map((p) => PLATFORMS[p].label) }] : [];
				})
			])
		)
	);
	const top = $derived(Math.max(0, ...[...dots.values()].flat().map((d) => d.value)));
	const at = (v: number) => (top > 0 ? (v / top) * 100 : 0);

	let tip = $state<{ x: number; y: number; title: string; value: string; missing: string } | null>(null);

	/** The dot nearest the pointer, within reach of it. */
	function point(e: PointerEvent, id: string) {
		const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
		const x = e.clientX - box.left;
		let near: Dot | null = null;
		let gap = 14;
		for (const d of dots.get(id) ?? []) {
			const far = Math.abs((at(d.value) / 100) * box.width - x);
			if (far < gap) [near, gap] = [d, far];
		}
		tip = near
			? {
					x: Math.min(Math.max(box.left + (at(near.value) / 100) * box.width, 150), window.innerWidth - 150),
					y: box.top,
					title: near.release.title,
					value: `${words(metric, near.value)} ${METRIC_LABELS[metric].toLowerCase()}`,
					missing: near.missing.length ? `Not on ${near.missing.join(' or ')}: left out of the middle` : ''
				}
			: null;
	}

	/* ---- words ---- */

	function words(m: FormatMetric, v: number | null): string {
		if (v === null) return '—';
		if (m === 'skip' || m === 'engaged') return `${v < 1 ? v.toFixed(2) : v.toFixed(1)} %`;
		return m === 'followers' ? averageCount(v) : shortCount(Math.round(v));
	}

	const age = $derived(ageWords(standings.ageDays));

	function metricTitle(m: FormatMetric): string {
		const how = {
			views: `Views per video when ${age}: the middle video, its platforms added up`,
			likes: `Likes per video when ${age}: the middle video, its platforms added up`,
			followers: 'Followers a video brought so far, on average',
			skip: 'Share of plays dropped at the start, as it stands now: lower is better',
			engaged: `Likes and comments per view when ${age}`
		}[m];
		return `${how}. Click to rank by it`;
	}

	const VERDICT_WORDS: Record<FormatVerdict, string> = { better: 'Better', worse: 'Worse', equal: 'About equal' };

	function trendOf(ratio: number, verdict: FormatVerdict | null): string {
		return verdict === 'equal' ? TREND.usual : ratio > 1 ? TREND.ahead : TREND.behind;
	}

	function countWords(s: Style): string {
		if (!s.videos.length) return s.coming ? 'none out yet' : 'no video yet';
		const unread = s.videos.length - s.counted.length - s.waiting;
		return [`${s.counted.length} counted`, s.waiting ? `${s.waiting} too young` : '', unread ? `${unread} not read` : '']
			.filter(Boolean)
			.join(' · ');
	}
</script>

{#snippet number(m: FormatMetric, value: number | null, ratio: number | null, verdict: FormatVerdict | null, isBase: boolean, isBest: boolean)}
	<span class="cell" class:ranked={m === metric}>
		<span class="val" class:none={value === null}
			>{words(m, value)}{#if isBest}<em title="Best on {METRIC_LABELS[m].toLowerCase()}">Best</em>{/if}</span
		>
		{#if !isBase && ratio !== null}
			<span class="diff {verdict}" title="{verdict ? VERDICT_WORDS[verdict] : ''} against {nameOf(against)}">
				<svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true"><path d={trendOf(ratio, verdict)} /></svg
				>{changeWords(ratio)}
			</span>
		{/if}
	</span>
{/snippet}

<div class="table">
	<div class="row head">
		<span>Style</span>
		<span>Videos</span>
		{#each FORMAT_METRICS as m (m)}
			<button class="sort" class:on={metric === m} aria-pressed={metric === m} title={metricTitle(m)} onclick={() => (metric = m)}>
				{METRIC_LABELS[m]}{#if metric === m}<i aria-hidden="true">↓</i>{/if}
			</button>
		{/each}
		<span class="scale"
			><b>Each video’s {METRIC_LABELS[metric].toLowerCase()}</b>{#if top > 0}<i>0</i><i>{words(metric, top)}</i>{/if}</span
		>
	</div>

	{#each order as id (id)}
		{@const s = styleOf(id)}
		{@const r = shown.get(id)!}
		{@const isBase = id === against}
		{@const isOpen = expanded === id}
		<div class="item" class:open={isOpen} class:standard={id === STANDARD} style:--c={colourOf(id)}>
			<div class="row">
				<button class="main" aria-expanded={isOpen} onclick={() => (expanded = isOpen ? null : id)}>
					<span class="style">
						<span class="dot" aria-hidden="true"></span>
						<span class="who">
							<span class="name">{nameOf(id)}</span>
							{#if isBase}
								<span class="sub">The others are set against it</span>
							{:else if id === STANDARD}
								<span class="sub">Made the usual way</span>
							{:else}
								<span class="sub conf {r.confidence.level}"
									>{r.confidence.level === 'early' ? 'Too early to tell' : `Confidence: ${CONFIDENCE_LABELS[r.confidence.level]}`}</span
								>
							{/if}
						</span>
						<span class="chev" aria-hidden="true">{isOpen ? '▾' : '▸'}</span>
					</span>
					<span class="videos">
						<span class="n"><strong>{s.videos.length}</strong>{#if s.coming}<span> +{s.coming} scheduled</span>{/if}</span>
						<span class="bar" aria-hidden="true">
							{#if s.counted.length}<i class="counted" style:width="{(s.counted.length / most) * 100}%"></i>{/if}
							{#if s.videos.length > s.counted.length}<i class="young" style:width="{((s.videos.length - s.counted.length) / most) * 100}%"
								></i>{/if}
							{#if s.coming}<i class="coming" style:width="{(s.coming / most) * 100}%"></i>{/if}
						</span>
						<span class="sub">{countWords(s)}</span>
					</span>
					{#each FORMAT_METRICS as m (m)}
						{@render number(m, r.metrics[m].test, r.metrics[m].ratio, r.metrics[m].verdict, isBase, best.get(m) === id)}
					{/each}
				</button>
				<div
					class="strip"
					role="img"
					aria-label="{nameOf(id)}: {(dots.get(id) ?? []).map((d) => words(metric, d.value)).join(', ') || 'no video counted yet'}"
					onpointermove={(e) => point(e, id)}
					onpointerleave={() => (tip = null)}
				>
					{#if (dots.get(id) ?? []).length}
						<span class="line"></span>
						{#each dots.get(id) ?? [] as d (d.release.key)}<span class="mark" class:partial={d.missing.length > 0} style:left="{at(d.value)}%"></span>{/each}
						{#if r.metrics[metric].test !== null}<span class="typical" style:left="{Math.min(100, at(r.metrics[metric].test ?? 0))}%"
							></span>{/if}
					{:else}
						<span class="sub">{s.nextAt ? `First one counts on ${new Date(s.nextAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : 'Nothing to show yet'}</span>
					{/if}
				</div>
			</div>
			{#if isOpen}
				{#if s.counted.length}
					{#each standings.platforms as p (p)}
						{@const parts = FORMAT_METRICS.map((m) => ({ m, part: r.metrics[m].parts.find((x) => x.platform === p) }))}
						{#if parts.some((x) => x.part && x.part.test !== null)}
							<div class="row part">
								<span class="style"><PlatformIcon platform={p} size={13} />{PLATFORMS[p].label}</span>
								<span class="sub">{s.counted.filter((v) => v.posts[p]).length} videos</span>
								{#each parts as { m, part } (m)}
									{@render number(m, part?.test ?? null, part?.ratio ?? null, part?.verdict ?? null, isBase, false)}
								{/each}
							</div>
						{/if}
					{/each}
				{/if}
				{#if details}<div class="details">{@render details(id)}</div>{/if}
			{/if}
		</div>
	{/each}
</div>

{#if tip}
	<div class="tip" style:left="{tip.x}px" style:top="{tip.y}px"><strong>{tip.value}</strong><span>{tip.title}</span>{#if tip.missing}<em>{tip.missing}</em>{/if}</div>
{/if}

<style>
	.table {
		display: grid;
		grid-template-columns: minmax(190px, 1.25fr) minmax(150px, 0.9fr) repeat(5, minmax(78px, max-content)) minmax(170px, 1.5fr);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		overflow: hidden;
	}

	.item,
	.row,
	.main {
		display: grid;
		grid-column: 1 / -1;
		grid-template-columns: subgrid;
	}

	.main {
		grid-column: 1 / -2;
		padding: 0;
		text-align: left;
	}

	.item {
		border-top: 1px solid var(--border);
		background: color-mix(in srgb, var(--c) 5%, var(--surface));
		box-shadow: inset 3px 0 0 var(--c);
	}

	.item.standard {
		background: var(--surface);
	}

	.row:has(.main:hover),
	.item.open > .row:first-child {
		background: color-mix(in srgb, var(--c) 9%, var(--surface-2));
	}

	.row > *,
	.main > * {
		padding: 10px 12px;
		min-width: 0;
	}

	.row > .main {
		padding: 0;
	}

	.main:focus-visible {
		outline-offset: -2px;
	}

	/* ---- the header ---- */

	.head > * {
		padding-block: 8px;
		font-size: 11px;
		font-weight: 600;
		color: var(--text-dim);
		align-self: center;
	}

	.sort {
		position: relative;
		text-align: right;
		white-space: nowrap;
	}

	.sort:hover,
	.sort.on {
		color: var(--text);
	}

	.sort.on {
		align-self: stretch;
		box-shadow: inset 0 -2px 0 var(--pink);
	}

	.sort i {
		font-style: normal;
		color: var(--pink);
		margin-left: 3px;
	}

	.scale {
		display: grid;
		grid-template-columns: 1fr auto;
		padding-inline: 22px;
	}

	.scale b {
		grid-column: 1 / -1;
		font-weight: 600;
	}

	.scale i {
		font-style: normal;
		font-weight: 400;
		color: var(--text-faint);
		font-variant-numeric: tabular-nums;
	}

	/* ---- a style ---- */

	.style {
		display: flex;
		align-items: center;
		gap: 10px;
	}

	.dot {
		flex: none;
		width: 11px;
		height: 11px;
		border-radius: 50%;
		background: var(--c);
	}

	.who {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.name {
		font-size: 14px;
		font-weight: 600;
		line-height: 1.3;
		overflow-wrap: anywhere;
	}

	.sub {
		font-size: 11px;
		color: var(--text-dim);
	}

	.conf.early,
	.conf.low {
		color: var(--warn);
	}

	.conf.high {
		color: var(--ok);
	}

	.chev {
		margin-left: auto;
		color: var(--text-faint);
	}

	.videos {
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 3px;
	}

	.n {
		font-size: 11px;
		color: var(--text-dim);
		line-height: 1.2;
	}

	.n strong {
		font-size: 14px;
		color: var(--text);
	}

	.bar {
		display: flex;
		gap: 2px;
		height: 6px;
	}

	.bar i {
		border-radius: 2px;
		background: var(--c);
	}

	.bar .young {
		opacity: 0.35;
	}

	.bar .coming {
		background: none;
		box-shadow: inset 0 0 0 1px var(--c);
		opacity: 0.6;
	}

	/* ---- a number ---- */

	.cell {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		justify-content: center;
		gap: 1px;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.val {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		font-size: 13.5px;
		font-weight: 600;
	}

	.val.none {
		color: var(--text-faint);
		font-weight: 400;
	}

	.val em {
		order: -1;
		padding: 1px 5px;
		border-radius: 999px;
		background: color-mix(in srgb, var(--ok) 18%, transparent);
		color: var(--ok);
		font-style: normal;
		font-size: 9.5px;
		font-weight: 600;
	}

	.diff {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		font-size: 11.5px;
		color: var(--text-dim);
	}

	.diff svg path {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.diff.better {
		color: var(--ok);
	}

	.diff.worse {
		color: var(--warn);
	}

	/* ---- each video as a dot ---- */

	.row > .strip {
		position: relative;
		margin: 0 22px;
		padding: 0;
		min-height: 48px;
		display: flex;
		align-items: center;
	}

	.line {
		position: absolute;
		inset: 50% 0 auto;
		height: 1px;
		background: var(--border-strong);
	}

	.mark {
		position: absolute;
		top: 50%;
		width: 10px;
		height: 10px;
		margin: -5px 0 0 -5px;
		border-radius: 50%;
		background: var(--c);
		box-shadow: 0 0 0 2px var(--surface);
		opacity: 0.85;
	}

	.mark.partial {
		background: var(--surface);
		box-shadow: inset 0 0 0 2px var(--c);
	}

	.typical {
		position: absolute;
		top: 50%;
		width: 2px;
		height: 26px;
		margin: -13px 0 0 -1px;
		border-radius: 1px;
		background: var(--text);
		box-shadow: 0 0 0 1px var(--surface);
	}

	.tip {
		position: fixed;
		z-index: 90;
		transform: translate(-50%, calc(-100% - 2px));
		max-width: 280px;
		display: flex;
		flex-direction: column;
		padding: 7px 10px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-sm);
		background: var(--surface-3);
		box-shadow: var(--shadow);
		font-size: 12px;
		pointer-events: none;
	}

	.tip em {
		color: var(--warn);
		font-style: normal;
	}

	.tip span {
		color: var(--text-dim);
	}

	/* ---- an open row ---- */

	.part > * {
		padding-block: 5px;
		font-size: 12px;
		align-self: center;
	}

	.part .style {
		padding-left: 33px;
		color: var(--text-dim);
	}

	.part .val {
		font-size: 12px;
		font-weight: 500;
	}

	.details {
		grid-column: 1 / -1;
		padding: 14px 18px 18px 33px;
	}

	@media (max-width: 1120px) {
		.table {
			grid-template-columns: minmax(160px, 1fr) minmax(130px, 0.8fr) repeat(5, minmax(70px, max-content)) 0;
			overflow-x: auto;
		}

		.scale,
		.row > .strip {
			display: none;
		}

		.row > *,
		.main > * {
			padding-inline: 8px;
		}
	}
</style>
