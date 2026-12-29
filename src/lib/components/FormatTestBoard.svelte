<script lang="ts">
	import FormatTestDetails, { type FormatTools } from './FormatTestDetails.svelte';
	import FormatTestTable from './FormatTestTable.svelte';
	import FormatVideoList from './FormatVideoList.svelte';
	import {
		COMPARE_AGES,
		METRIC_LABELS,
		STANDARD,
		ageWords,
		compareStyles,
		leaderOf,
		standings,
		type CompareAge,
		type FormatMetric,
		type FormatTest
	} from '$lib/formattest';
	import { changeWords } from '$lib/trend';
	import type { Release } from '$lib/releases';

	/** The running tests: how many videos each style has, how they do against Standard and each other, and who leads. */
	let {
		tests,
		brandName,
		releases,
		testOf,
		tools,
		expanded = $bindable(null),
		oncompleted
	}: {
		tests: FormatTest[];
		brandName: string;
		releases: Release[];
		testOf: (r: Release) => string;
		tools: FormatTools;
		expanded?: string | null;
		oncompleted: (test: FormatTest) => void;
	} = $props();

	let ageDays = $state<CompareAge>(7);
	let metric = $state<FormatMetric>('views');
	let chosen = $state<string>(STANDARD);
	// The style chosen may have been completed or deleted since.
	const against = $derived(tests.some((t) => t.id === chosen) ? chosen : STANDARD);

	const board = $derived(
		standings(
			tests.map((t) => t.id),
			releases,
			testOf,
			{ until: tools.now, now: tools.now, ageDays }
		)
	);
	const results = $derived([STANDARD, ...tests.map((t) => t.id)].map((id) => compareStyles(board, id)));
	const leader = $derived(leaderOf(results, metric));

	const inTests = $derived(board.tests.reduce((n, s) => n + s.videos.length, 0));
	const sinceStart = $derived(board.standard.videos.length - board.reachedBack);

	const day = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
	const videos = (n: number) => `${n} ${n === 1 ? 'video' : 'videos'}`;
	const on = $derived(METRIC_LABELS[metric].toLowerCase());

	const headline = $derived.by(() => {
		const name = tests.find((t) => t.id === leader.id)?.name ?? '';
		const change = leader.ratio === null ? '' : changeWords(leader.ratio);
		switch (leader.kind) {
			case 'test':
				return `${name} leads on ${on}: ${change} against Standard`;
			case 'standard':
				return `Standard leads on ${on}: the best test, ${name}, is at ${change}`;
			case 'none':
				return `No clear winner on ${on}: ${name} is at ${change} against Standard`;
			default:
				return `Too early to name a winner on ${on}`;
		}
	});

	const caution = $derived.by(() => {
		if (leader.kind === 'early') {
			const next = board.tests.flatMap((s) => (s.nextAt ? [s.nextAt] : []));
			if (board.tests.some((s) => s.counted.length)) {
				if (board.standard.counted.length) return `Nothing to compare on ${on} yet.`;
				return `No Standard video is ${ageWords(ageDays)} yet${board.standard.nextAt ? `; the first will be on ${day(board.standard.nextAt)}` : ''}.`;
			}
			return `No test video is ${ageWords(ageDays)} yet${next.length ? `; the first will be on ${day(Math.min(...next))}` : ''}.`;
		}
		const c = leader.confidence!;
		const n = Math.min(c.counted, c.baseCounted);
		const young = board.tests.filter((s) => !s.counted.length).length;
		return [
			c.level === 'low' ? `Take it as a hint: it rests on ${videos(n)}.` : c.level === 'medium' ? `It rests on ${videos(n)} so far.` : '',
			young ? `${young === 1 ? 'One test has' : `${young} tests have`} no video ${ageWords(ageDays)} yet.` : ''
		]
			.filter(Boolean)
			.join(' ');
	});
</script>

<div class="lead">
	<h3>{headline}</h3>
	{#if caution}<p>{caution}</p>{/if}
	{#if board.from !== null}
		<p>
			Since {day(board.from)}, when the first of these tests began, {brandName} put out {videos(sinceStart + inTests)}: {sinceStart} Standard
			and {inTests} in {tests.length === 1 ? 'the test' : `the ${tests.length} tests`}.
		</p>
	{/if}
</div>

<div class="controls">
	<label class="choice">
		Every video when it was
		<select bind:value={ageDays}>
			{#each COMPARE_AGES as a (a)}<option value={a}>{ageWords(a)}</option>{/each}
		</select>
	</label>
	{#if tests.length > 1}
		<div class="choice" role="group" aria-label="Set against">
			<span>Set against</span>
			<div class="seg">
				{#each [{ id: STANDARD, name: 'Standard' }, ...tests] as t (t.id)}
					<button class:on={against === t.id} aria-pressed={against === t.id} onclick={() => (chosen = t.id)}>{t.name}</button>
				{/each}
			</div>
		</div>
	{/if}
</div>

<FormatTestTable standings={board} {tests} {against} bind:metric bind:expanded>
	{#snippet details(id)}
		{@const test = tests.find((t) => t.id === id)}
		{#if test}
			<FormatTestDetails
				{test}
				style={board.tests.find((s) => s.id === id)!}
				{ageDays}
				{tools}
				oncompleted={() => oncompleted(test)}
			/>
		{:else}
			<p class="note">
				Every video in no format test since {board.from ? day(board.from) : 'the first test began'}{board.reachedBack
					? `, and ${board.reachedBack} from before, as there were fewer than the biggest test has`
					: ''}.
			</p>
			<FormatVideoList
				videos={board.standard.videos}
				productOf={tools.productOf}
				note={(r) => `${day(r.at)}${r.at + ageDays * 86_400_000 > tools.now ? ' · too young' : board.from !== null && r.at < board.from ? ' · before' : ''}`}
			/>
		{/if}
	{/snippet}
</FormatTestTable>

<p class="foot">
	Only counted videos make the numbers: old enough, and read by flock at that age. A dot is one video, a hollow one lacks a
	platform the others have, the white line is the number in the table. Views and likes are the middle video with its platforms added up,
	followers the average, rates pooled by views. Followers and skipped are as they stand now.
	Better or worse starts at ±20 % (skipped ±10 %, lower is better). flock's own arithmetic, not the platforms' figures.
</p>

<style>
	.lead {
		margin-bottom: 16px;
	}

	h3 {
		font-size: 18px;
		line-height: 1.35;
	}

	.lead p {
		margin: 3px 0 0;
		color: var(--text-dim);
		font-size: 13px;
	}

	.controls {
		display: flex;
		flex-wrap: wrap;
		gap: 10px 28px;
		margin-bottom: 12px;
	}

	.choice {
		display: flex;
		align-items: center;
		gap: 10px;
		font-size: 12px;
		color: var(--text-dim);
	}

	.choice select {
		padding: 5px 9px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		color: var(--text);
		font: inherit;
		cursor: pointer;
	}

	.seg {
		display: flex;
		flex-wrap: wrap;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-sm);
		overflow: hidden;
	}

	.seg button {
		padding: 5px 11px;
		color: var(--text-dim);
	}

	.seg button + button {
		border-left: 1px solid var(--border);
	}

	.seg button:hover {
		color: var(--text);
	}

	.seg button.on {
		background: var(--surface-3);
		color: var(--text);
		box-shadow: inset 0 -2px 0 var(--pink);
	}

	.seg button:focus-visible {
		outline-offset: -2px;
	}

	.note {
		margin: 0 0 10px;
		font-size: 12px;
		color: var(--text-dim);
	}

	.foot {
		margin: 12px 0 0;
		max-width: 125ch;
		font-size: 11.5px;
		color: var(--text-faint);
	}
</style>
