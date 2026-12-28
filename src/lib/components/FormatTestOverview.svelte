<script lang="ts">
	import { productLabel } from '$lib/product';
	import { untrack } from 'svelte';
	import Modal from './Modal.svelte';
	import ConfirmButton from './ConfirmButton.svelte';
	import FormatTestForm from './FormatTestForm.svelte';
	import PlatformIcon from './PlatformIcon.svelte';
	import { portal } from '$lib/portal';
	import { shortCount, averageCount } from '$lib/format';
	import { KIND_LABELS } from '$lib/videokind';
	import { PLATFORMS } from '$lib/platforms';
	import {
		CONFIDENCE_LABELS,
		METRIC_LABELS,
		colourHex,
		compareFormat,
		confidenceWords,
		freeColour,
		membership,
		type FormatComparison,
		type FormatTest,
		type MetricResult,
		type TestLink
	} from '$lib/formattest';
	import type { Release } from '$lib/releases';
	import { formatTests } from '$lib/stores/formattests.svelte';
	import { setJobsFormatTest } from '$lib/repo';

	/**
	 * Every format test of the brand in view (formattest.ts): make, rename,
	 * complete, reopen and delete them, put the brand's videos in or take them
	 * out, and each test's videos against as many made the usual way.
	 */
	let {
		open = $bindable(false),
		brand,
		brandName,
		releases,
		links,
		onchanged
	}: {
		open?: boolean;
		brand: string;
		brandName: string;
		/** The brand's releases as the Dashboard builds them, hidden and gone ones marked. */
		releases: Release[];
		/** The brand's uploads: which test and submission each is in. */
		links: TestLink[];
		/** After videos were put in or taken out: the Dashboard re-reads its uploads. */
		onchanged?: () => void;
	} = $props();

	const tests = $derived(formatTests.of(brand));
	const testOf = $derived(membership(links));
	let now = $state(Date.now());

	let making = $state(false);
	let editing = $state('');
	let expanded = $state('');
	let adding = $state('');
	let error = $state('');
	let busy = $state(false);

	// Each opening: every test folded; the form while there is none yet.
	$effect(() => {
		if (!open) return;
		now = Date.now();
		making = untrack(() => tests.length === 0);
		editing = '';
		expanded = '';
		adding = '';
		error = '';
	});

	const comparisons = $derived(
		new Map<string, FormatComparison>(
			tests.map((t) => [t.id, compareFormat(t.id, releases, testOf, untilOf(t), now)])
		)
	);

	function untilOf(test: FormatTest): number {
		const done = test.completed_at ? Date.parse(test.completed_at.replace(' ', 'T')) : NaN;
		return Number.isFinite(done) ? done : now;
	}

	function day(ms: number): string {
		return new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
	}

	function dayShort(ms: number): string {
		return new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
	}

	function value(m: MetricResult, v: number | null): string {
		if (v === null) return '—';
		if (m.rate) return `${v < 1 ? v.toFixed(2) : v.toFixed(1)} %`;
		return m.metric === 'followers' ? averageCount(v) : shortCount(Math.round(v));
	}

	function change(m: MetricResult): string {
		if (m.ratio === null) return '';
		const pct = Math.round((m.ratio - 1) * 100);
		return `${pct > 0 ? '+' : pct < 0 ? '−' : '±'}${Math.abs(pct)} %`;
	}

	const VERDICT_WORDS = { better: 'Better', worse: 'Worse', equal: 'About equal' } as const;

	function overallWords(c: FormatComparison): string {
		if (c.verdict === null) return 'Nothing to compare yet';
		const of = c.metrics.filter((m) => m.verdict !== null).length;
		if (c.verdict === 'equal') return `About equal — better on ${c.better}, worse on ${c.worse} of ${of}`;
		return `${c.verdict === 'better' ? 'Performs better' : 'Performs worse'} — better on ${c.better}, worse on ${c.worse} of ${of}`;
	}

	/** The uploads of a release that sit in this test (a submission has several). */
	function jobsIn(release: Release, testId: string): string[] {
		const sub = release.submission;
		return links.filter((l) => l.formatTest === testId && (l.job === release.job || (sub && l.submission === sub))).map((l) => l.job);
	}

	/** Each upload's product (the game), shown as the Dashboard shows it. */
	const products = $derived(new Map(links.filter((l) => l.product?.trim()).map((l) => [l.job, productLabel(l.product ?? '')])));

	/** A release's product: its own upload's, else any of its submission's. */
	function productOf(release: Release): string {
		const own = release.job ? products.get(release.job) : undefined;
		if (own) return own;
		const sub = release.submission;
		if (!sub) return '';
		for (const l of links) if (l.submission === sub && products.has(l.job)) return products.get(l.job) ?? '';
		return '';
	}

	/** Videos that can join: the brand's flock uploads in no test, newest first, from the last 90 days. */
	const addable = $derived(
		releases
			.filter((r) => r.job && !testOf(r) && !r.gone && r.at >= now - 90 * 86_400_000)
			.sort((a, b) => b.at - a.at)
	);

	async function run(fn: () => Promise<void>) {
		busy = true;
		error = '';
		try {
			await fn();
		} catch (err) {
			error = err instanceof Error ? err.message : String(err);
		} finally {
			busy = false;
		}
	}

	const add = (test: FormatTest, r: Release) =>
		run(async () => {
			await setJobsFormatTest([r.job], test, r.title);
			onchanged?.();
		});

	const remove = (test: FormatTest, r: Release) =>
		run(async () => {
			await setJobsFormatTest(jobsIn(r, test.id), null, r.title, test);
			onchanged?.();
		});
</script>

<div use:portal>
	<Modal bind:open title="Format tests" subtitle={brandName} width="1000px">
		<div class="top">
			<p class="lead">
				Videos made differently on purpose, set against as many of {brandName}'s videos made the usual way. Every video is
				compared at a week old.
			</p>
			{#if !making}
				<button class="btn" onclick={() => ((making = true), (editing = ''))}>+ New format test</button>
			{/if}
		</div>

		{#if making}
			<section class="card new">
				<h3>New format test</h3>
				<FormatTestForm
					{brand}
					initial={{ name: '', description: '', colour: freeColour(tests) }}
					saveLabel="Make it"
					oncancel={tests.length ? () => (making = false) : undefined}
					onsave={async (values) => {
						const made = await formatTests.create({ brand, brandName, ...values });
						making = false;
						expanded = made.id;
					}}
				/>
				<p class="hint">Videos join it on the upload's Details step, or here once it is made.</p>
			</section>
		{/if}

		{#if error}<p class="err">{error}</p>{/if}

		{#each tests as test (test.id)}
			{@const c = comparisons.get(test.id)}
			{@const isOpen = expanded === test.id}
			<section class="card" class:done={test.status === 'completed'} style:--c={colourHex(test.colour)}>
				<button class="head" aria-expanded={isOpen} onclick={() => (expanded = isOpen ? '' : test.id)}>
					<span class="dot" aria-hidden="true"></span>
					<span class="name">{test.name}</span>
					<span class="status {test.status}">
						{test.status === 'completed'
							? `Completed ${test.completed_at ? dayShort(Date.parse(test.completed_at.replace(' ', 'T'))) : ''}`
							: 'Running'}
					</span>
					{#if c}
						<span class="count">{c.test.length} {c.test.length === 1 ? 'video' : 'videos'}</span>
						{#if c.verdict}
							<span class="verdict {c.verdict}">{c.verdict === 'equal' ? 'About equal' : c.verdict === 'better' ? 'Better' : 'Worse'}</span>
						{/if}
						<span class="conf {c.confidence.level}" title="Confidence">{CONFIDENCE_LABELS[c.confidence.level]}</span>
					{/if}
					<span class="chev" aria-hidden="true">{isOpen ? '▾' : '▸'}</span>
				</button>

				{#if isOpen && c}
					<div class="body">
						{#if editing === test.id}
							<FormatTestForm
								{brand}
								self={test.id}
								initial={{ name: test.name, description: test.description, colour: test.colour }}
								oncancel={() => (editing = '')}
								onsave={async (values) => {
									await formatTests.update(test, values);
									editing = '';
								}}
							/>
						{:else}
							<div class="about">
								<p class="desc">{test.description || 'No description.'}</p>
								<p class="meta">
									Made {day(Date.parse(test.created.replace(' ', 'T')))}{test.created_by ? ` by ${test.created_by}` : ''}{c.start
										? ` · first video ${day(c.start)}`
										: ''}
								</p>
								<div class="actions">
									<button class="btn small" onclick={() => (editing = test.id)}>Rename or edit</button>
									<ConfirmButton
										label={test.status === 'completed' ? 'Reopen' : 'Complete'}
										confirmations={1}
										title={test.status === 'completed'
											? 'Running again: videos can join it, and its baseline reaches up to now'
											: 'No more videos join it, and its baseline stops at this moment. It stays here to look back on'}
										onconfirm={() => run(() => formatTests.setCompleted(test, test.status !== 'completed'))}
									/>
									<ConfirmButton
										label="Delete"
										danger
										title="Deletes the test; its videos leave it. Cannot be taken back"
										onconfirm={() =>
											run(async () => {
												await formatTests.remove(test);
												onchanged?.();
											})}
									/>
								</div>
							</div>
						{/if}

						{#if c.test.length === 0}
							<p class="empty">
								No video in this test yet. Pick it on the upload's Details step{test.status === 'active'
									? ', or add one of the videos below'
									: ''}.
							</p>
						{:else}
							<!-- How far to trust it: how many test videos are a week old yet. -->
							{@const conf = c.confidence}
							<div class="confidence {conf.level}">
								<span class="clabel">Confidence: <strong>{CONFIDENCE_LABELS[conf.level]}</strong></span>
								<span class="meter" aria-hidden="true"
									><i style:width="{conf.total ? (conf.counted / conf.total) * 100 : 0}%"></i></span
								>
								<span class="cwords">{confidenceWords(conf, dayShort)}</span>
							</div>

							<p class="summary">
								<strong class="overall {c.verdict ?? 'none'}">{overallWords(c)}</strong>
								<span>
									{c.test.length} with the format against {c.baseline.length} without{c.reachedBack
										? ` (${c.reachedBack} from before it began)`
										: ''} · {c.kinds.map((k) => KIND_LABELS[k]).join(', ')} ·
									<span class="plats">{#each c.platforms as p (p)}<PlatformIcon platform={p} size={12} />{/each}</span>
								</span>
							</p>
							{#if c.baseline.length < c.test.length}
								<p class="warn">
									Only {c.baseline.length} {c.baseline.length === 1 ? 'video' : 'videos'} made the usual way to compare with.
								</p>
							{/if}

							<div class="table" role="table" aria-label="With the format against without">
								<div class="tr th" role="row">
									<span role="columnheader">Metric</span>
									<span role="columnheader" class="num">With format</span>
									<span role="columnheader" class="num">Without</span>
									<span role="columnheader" class="num">Difference</span>
									<span role="columnheader">Verdict</span>
								</div>
								{#each c.metrics as m (m.metric)}
									<div class="tr" role="row">
										<span role="cell" class="mname"
											>{METRIC_LABELS[m.metric]}<em
												>{m.rate ? (m.metric === 'skip' ? 'pooled, now' : 'pooled, at a week') : m.atAge ? 'median, at a week' : 'average, now'}</em
											></span
										>
										<span role="cell" class="num">{value(m, m.test)}</span>
										<span role="cell" class="num">{value(m, m.base)}</span>
										<span role="cell" class="num diff {m.verdict ?? ''}">{change(m)}</span>
										<span role="cell" class="v {m.verdict ?? 'none'}"
											>{m.verdict ? VERDICT_WORDS[m.verdict] : 'Not read'}{m.lowerBetter && m.verdict ? ' (lower is better)' : ''}</span
										>
									</div>
									<div class="tr parts" role="row">
										<span role="cell"></span>
										<span role="cell" class="plist" style="grid-column: 2 / -1">
											{#each m.parts as part (part.platform)}
												{#if part.test !== null || part.base !== null}
													<span class="part" title="{PLATFORMS[part.platform].label}: {part.testCount} with, {part.baseCount} without"
														><PlatformIcon platform={part.platform} size={11} />
														{value(m, part.test)} / {value(m, part.base)}</span
													>
												{/if}
											{/each}
										</span>
									</div>
								{/each}
							</div>
							<p class="foot">
								Each side counts only its videos that are a week old. Views, likes and engaged as they stood a week after
								release; followers and the skip rate as they stand now. A count is the median per video (followers the average), each platform added up
								where both sides have it; a rate is pooled by views. Better or worse past ±20 % (skip rate ±10 %). flock's own
								arithmetic, not the platforms' figures.
							</p>

							<div class="lists">
								<div>
									<h4>With the format · {c.test.length}</h4>
									<ul class="videos">
										{#each [...c.test].reverse() as r (r.key)}
											<li>
												{#if r.thumb}<img src={r.thumb} alt="" loading="lazy" />{:else}<span class="noimg"></span>{/if}
												{#if jobsIn(r, test.id).length}
													<button class="x" title="Take it out of the test" aria-label="Take {r.title} out" disabled={busy} onclick={() => remove(test, r)}>×</button>
												{:else}<span></span>{/if}
												<span class="vp" title={productOf(r)}>{productOf(r)}</span>
												<span class="vt" title={r.title}>{r.title}</span>
												<span class="vd" title={r.at + 7 * 86_400_000 > now ? 'Not a week old yet: not counted' : ''}>{dayShort(r.at)}{r.at + 7 * 86_400_000 > now ? ' · <1 wk' : ''}</span>
											</li>
										{/each}
									</ul>
								</div>
								<div>
									<h4>Without · {c.baseline.length}</h4>
									<ul class="videos base">
										{#each [...c.baseline].reverse() as r (r.key)}
											<li>
												{#if r.thumb}<img src={r.thumb} alt="" loading="lazy" />{:else}<span class="noimg"></span>{/if}
												<span class="vp" title={productOf(r)}>{productOf(r)}</span>
												<span class="vt" title={r.title}>{r.title}</span>
												<span class="vd">{dayShort(r.at)}{c.start !== null && r.at < c.start ? ' · before' : ''}</span>
											</li>
										{/each}
									</ul>
								</div>
							</div>
						{/if}

						{#if test.status === 'active'}
							<div class="addbox">
								<button class="btn small" onclick={() => (adding = adding === test.id ? '' : test.id)} aria-expanded={adding === test.id}>
									{adding === test.id ? 'Done adding' : '+ Add videos'}
								</button>
								{#if adding === test.id}
									{#if addable.length === 0}
										<p class="empty">No upload of the last 90 days is free to add.</p>
									{:else}
										<ul class="videos add">
											{#each addable as r (r.key)}
												<li>
													{#if r.thumb}<img src={r.thumb} alt="" loading="lazy" />{:else}<span class="noimg"></span>{/if}
													<button class="plus" title="Add it to the test" aria-label="Add {r.title}" disabled={busy} onclick={() => add(test, r)}>+</button>
													<span class="vp" title={productOf(r)}>{productOf(r)}</span>
												<span class="vt" title={r.title}>{r.title}</span>
													<span class="vd">{dayShort(r.at)} · {KIND_LABELS[r.kind]}</span>
												</li>
											{/each}
										</ul>
									{/if}
								{/if}
							</div>
						{/if}
					</div>
				{/if}
			</section>
		{/each}
	</Modal>
</div>

<style>
	.top {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 16px;
		margin-bottom: 14px;
	}

	.lead {
		margin: 0;
		color: var(--text-dim);
		font-size: 13px;
		max-width: 60ch;
	}

	.card {
		border: 1px solid var(--border);
		border-left: 3px solid var(--c, var(--border-strong));
		border-radius: 0;
		background: color-mix(in srgb, var(--c, transparent) 5%, var(--surface));
		margin-bottom: 10px;
	}

	.card.new {
		border-left-color: var(--pink);
		padding: 14px 16px;
	}

	.card.done {
		background: var(--surface);
	}

	h3 {
		margin: 0 0 12px;
		font-size: 15px;
	}

	.head {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		padding: 12px 16px;
		background: none;
		border: 0;
		color: var(--text);
		text-align: left;
		cursor: pointer;
		font: inherit;
	}

	.dot {
		width: 12px;
		height: 12px;
		border-radius: 50%;
		background: var(--c);
		flex: none;
	}

	.name {
		font-weight: 600;
		font-size: 14px;
	}

	.status,
	.count,
	.verdict,
	.conf {
		font-size: 11px;
		padding: 2px 8px;
		border-radius: 999px;
		background: var(--surface-3);
		color: var(--text-dim);
	}

	.status.active {
		color: var(--ok);
	}

	.verdict.better {
		color: var(--ok);
	}

	.verdict.worse {
		color: var(--warn);
	}

	.conf.early,
	.conf.low {
		color: var(--warn);
	}

	.chev {
		margin-left: auto;
		color: var(--text-faint);
	}

	.body {
		padding: 0 16px 16px 38px;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}

	.about {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.desc {
		margin: 0;
		white-space: pre-wrap;
		font-size: 13px;
	}

	.meta,
	.hint,
	.foot {
		margin: 0;
		font-size: 11.5px;
		color: var(--text-faint);
	}

	.hint {
		margin-top: 10px;
	}

	.actions {
		display: flex;
		gap: 8px;
		margin-top: 4px;
	}

	.btn.small {
		padding: 6px 12px;
		border-radius: 7px;
		font-size: 12.5px;
		white-space: nowrap;
	}

	.actions :global(.confirm) {
		width: auto;
		padding: 6px 12px;
		white-space: nowrap;
	}

	.empty {
		margin: 0;
		font-size: 12.5px;
		color: var(--text-dim);
	}

	.err,
	.warn {
		margin: 0 0 8px;
		font-size: 12px;
		color: var(--danger);
	}

	.warn {
		color: var(--warn);
	}

	.confidence {
		display: flex;
		align-items: center;
		gap: 10px;
		flex-wrap: wrap;
		padding: 8px 12px;
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		font-size: 12px;
	}

	.confidence.early,
	.confidence.low {
		outline: 1px solid color-mix(in srgb, var(--warn) 50%, transparent);
	}

	.meter {
		width: 140px;
		height: 6px;
		border-radius: 999px;
		background: var(--surface-3);
		overflow: hidden;
	}

	.meter i {
		display: block;
		height: 100%;
		background: var(--warn);
	}

	.confidence.medium .meter i {
		background: var(--pink-soft);
	}

	.confidence.high .meter i {
		background: var(--ok);
	}

	.cwords {
		color: var(--text-dim);
	}

	.summary {
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 3px;
		font-size: 12px;
		color: var(--text-dim);
	}

	.overall {
		font-size: 15px;
		color: var(--text);
	}

	.overall.better {
		color: var(--ok);
	}

	.overall.worse {
		color: var(--warn);
	}

	.plats {
		display: inline-flex;
		gap: 3px;
		vertical-align: -2px;
	}

	.table {
		display: grid;
		grid-template-columns: minmax(140px, 1.4fr) repeat(3, minmax(80px, 1fr)) minmax(110px, 1.2fr);
		font-size: 13px;
	}

	.tr {
		display: contents;
	}

	.tr > span {
		padding: 6px 8px;
		border-top: 1px solid var(--border);
	}

	.tr.th > span {
		border-top: 0;
		font-size: 10.5px;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--text-faint);
	}

	.tr.parts > span {
		border-top: 0;
		padding-top: 0;
	}

	.num {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}

	.mname em {
		display: block;
		font-style: normal;
		font-size: 10.5px;
		color: var(--text-faint);
	}

	.diff.better,
	.v.better {
		color: var(--ok);
	}

	.diff.worse,
	.v.worse {
		color: var(--warn);
	}

	.v.none {
		color: var(--text-faint);
	}

	.plist {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 14px;
		font-size: 11px;
		color: var(--text-dim);
	}

	.part {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}

	.lists {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 16px;
	}

	h4 {
		margin: 0 0 6px;
		font-size: 11px;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--text-faint);
	}

	/* One grid per list, so products and titles line up down it. */
	.videos {
		list-style: none;
		margin: 0;
		padding: 0 14px 0 0;
		max-height: 260px;
		overflow-y: auto;
		display: grid;
		grid-template-columns: 40px auto minmax(0, max-content) minmax(0, 1fr) auto;
		align-content: start;
		column-gap: 10px;
		row-gap: 4px;
		scrollbar-width: thin;
		scrollbar-color: var(--surface-3) transparent;
	}

	/* No button on these: the usual videos are flock's pick. */
	.videos.base {
		grid-template-columns: 40px minmax(0, max-content) minmax(0, 1fr) auto;
	}

	.videos::-webkit-scrollbar {
		width: 8px;
	}

	.videos::-webkit-scrollbar-track {
		background: transparent;
	}

	.videos::-webkit-scrollbar-thumb {
		background: var(--surface-3);
		border-radius: 999px;
	}

	.videos::-webkit-scrollbar-thumb:hover {
		background: var(--border-strong);
	}

	.videos li {
		grid-column: 1 / -1;
		display: grid;
		grid-template-columns: subgrid;
		align-items: center;
		font-size: 12px;
	}

	.videos img,
	.noimg {
		width: 40px;
		height: 23px;
		object-fit: cover;
		border-radius: 3px;
		background: var(--surface-3);
	}

	.vp {
		max-width: 160px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-weight: 600;
		color: var(--text);
	}

	.vt {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--text-dim);
	}

	.vd {
		color: var(--text-faint);
		font-size: 11px;
		white-space: nowrap;
	}

	.x,
	.plus {
		border: 1px solid var(--border-strong);
		background: var(--surface-2);
		color: var(--text-dim);
		border-radius: 6px;
		width: 22px;
		height: 20px;
		padding: 0;
		font-size: 13px;
		line-height: 1;
		cursor: pointer;
	}

	.x:hover,
	.plus:hover {
		border-color: var(--pink);
		color: var(--text);
	}

	.addbox {
		display: flex;
		flex-direction: column;
		gap: 8px;
		align-items: flex-start;
	}

	.videos.add {
		width: 100%;
	}

	@media (max-width: 760px) {
		.lists {
			grid-template-columns: 1fr;
		}
		.body {
			padding-left: 16px;
		}
	}
</style>
