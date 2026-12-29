<script lang="ts">
	import FormatConclusionForm from './FormatConclusionForm.svelte';
	import FormatTestDetails, { type FormatTools } from './FormatTestDetails.svelte';
	import FormatTestTable from './FormatTestTable.svelte';
	import FormatVideoList from './FormatVideoList.svelte';
	import { FORMAT_METRICS, METRIC_LABELS, colourHex, compareStyles, standings, type FormatTest } from '$lib/formattest';
	import { formatTests } from '$lib/stores/formattests.svelte';
	import { TREND, changeWords } from '$lib/trend';
	import type { Release } from '$lib/releases';

	/** Completed tests, newest first: what was learned, and how each did against the Standard of its own time. */
	let {
		tests,
		releases,
		testOf,
		tools,
		open = $bindable(''),
		onreopened
	}: {
		tests: FormatTest[];
		releases: Release[];
		testOf: (r: Release) => string;
		tools: FormatTools;
		/** The test whose numbers are open, '' for none. */
		open?: string;
		onreopened: (test: FormatTest) => void;
	} = $props();

	let editing = $state('');
	let row = $state<string | null>(null);

	const ended = (t: FormatTest) => {
		const ms = Date.parse(t.completed_at.replace(' ', 'T'));
		return Number.isFinite(ms) ? ms : tools.now;
	};

	const entries = $derived(
		tests.map((test) => {
			const board = standings([test.id], releases, testOf, { until: ended(test), now: tools.now });
			return { test, board, style: board.tests[0], result: compareStyles(board, test.id) };
		})
	);

	const day = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
	const videos = (n: number) => `${n} ${n === 1 ? 'video' : 'videos'}`;
</script>

{#each entries as { test, board, style, result } (test.id)}
	{@const isOpen = open === test.id}
	<article style:--c={colourHex(test.colour)}>
		<header>
			<span class="dot" aria-hidden="true"></span>
			<h3>{test.name}</h3>
			<span class="when">{style.start ? `${day(style.start)} – ` : 'Completed '}{day(ended(test))}</span>
			<span class="when">{videos(style.videos.length)} against {board.standard.videos.length} Standard</span>
			<button class="btn small" aria-expanded={isOpen} onclick={() => ((open = isOpen ? '' : test.id), (row = null))}
				>{isOpen ? 'Hide the numbers' : 'Show the numbers'}</button
			>
		</header>

		{#if editing === test.id}
			<FormatConclusionForm
				{test}
				saveLabel="Save"
				oncancel={() => (editing = '')}
				onsave={async (text) => {
					await formatTests.setConclusion(test, text);
					editing = '';
				}}
			/>
		{:else}
			<div class="conclusion">
				<div>
					<h4>Conclusion</h4>
					<p class:none={!test.conclusion}>{test.conclusion || 'None was written down.'}</p>
				</div>
				<button class="link" onclick={() => (editing = test.id)}>{test.conclusion ? 'Edit' : 'Write one'}</button>
			</div>
		{/if}

		{#if style.counted.length === 0}
			<p class="empty">
				{style.nextAt
					? `Its videos are compared at a week old: the first numbers come in on ${day(style.nextAt)}.`
					: 'No video of it could be compared.'}
			</p>
		{:else}
			<ul class="result" aria-label="Against the Standard of its time">
				{#each FORMAT_METRICS as m (m)}
					{@const r = result.metrics[m]}
					<li>
						<span>{METRIC_LABELS[m]}</span>
						{#if r.ratio === null}
							<b class="none">—</b>
						{:else}
							<b class={r.verdict}>
								<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"
									><path d={r.verdict === 'equal' ? TREND.usual : r.ratio > 1 ? TREND.ahead : TREND.behind} /></svg
								>{changeWords(r.ratio)}
							</b>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}

		{#if isOpen}
			<div class="numbers">
				<FormatTestTable standings={board} tests={[test]} standardName="Standard then" bind:expanded={row}>
					{#snippet details(id)}
						<FormatVideoList
							videos={id === test.id ? style.videos : board.standard.videos}
							productOf={tools.productOf}
							note={(r) => `${day(r.at)}${board.from !== null && r.at < board.from ? ' · before' : ''}`}
						/>
					{/snippet}
				</FormatTestTable>
				<FormatTestDetails {test} {style} ageDays={7} {tools} onreopened={() => onreopened(test)} />
			</div>
		{/if}
	</article>
{:else}
	<p class="empty">
		No format test completed yet. Completing one asks what you learned from it, and it is kept here with its numbers.
	</p>
{/each}

<style>
	article {
		padding: 0 0 18px;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}

	article + article {
		padding-top: 16px;
		border-top: 1px solid var(--border);
	}

	header {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 4px 12px;
	}

	.dot {
		width: 11px;
		height: 11px;
		border-radius: 50%;
		background: var(--c);
	}

	h3 {
		font-size: 16px;
	}

	.when {
		font-size: 12px;
		color: var(--text-dim);
	}

	header .btn {
		margin-left: auto;
	}

	.small {
		padding: 6px 12px;
		border-radius: 7px;
		font-size: 12.5px;
		white-space: nowrap;
	}

	.conclusion {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 20px;
		padding: 12px 16px;
		border-radius: var(--radius-sm);
		background: var(--surface-2);
	}

	h4 {
		font-size: 12px;
		color: var(--text-dim);
	}

	.conclusion p {
		margin: 3px 0 0;
		max-width: 80ch;
		font-size: 14px;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.link {
		font-size: 12px;
		color: var(--text-dim);
		text-decoration: underline;
		text-underline-offset: 3px;
	}

	.link:hover {
		color: var(--text);
	}

	.result {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 6px 28px;
		font-size: 12.5px;
		color: var(--text-dim);
	}

	.result li {
		display: flex;
		align-items: center;
		gap: 7px;
	}

	.result b {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}

	.result svg path {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.better {
		color: var(--ok);
	}

	.worse {
		color: var(--warn);
	}

	.none {
		color: var(--text-faint);
	}

	.numbers {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}

	.empty {
		margin: 0;
		font-size: 13px;
		color: var(--text-dim);
	}
</style>
