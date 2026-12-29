<script lang="ts">
	import { untrack } from 'svelte';
	import Modal from './Modal.svelte';
	import FormatTestBoard from './FormatTestBoard.svelte';
	import type { FormatTools } from './FormatTestDetails.svelte';
	import FormatTestForm from './FormatTestForm.svelte';
	import FormatTestHistory from './FormatTestHistory.svelte';
	import { portal } from '$lib/portal';
	import { productLabel } from '$lib/product';
	import { freeColour, membership, type FormatTest, type TestLink } from '$lib/formattest';
	import type { Release } from '$lib/releases';
	import { formatTests } from '$lib/stores/formattests.svelte';
	import { setJobsFormatTest } from '$lib/repo';

	/**
	 * Every format test of the brand in view (formattest.ts), on two tabs: the
	 * running ones against Standard and each other, and the completed ones with
	 * what was learned from them. New ones are made here too.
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
	const running = $derived(tests.filter((t) => t.status === 'active'));
	const completed = $derived(tests.filter((t) => t.status === 'completed'));
	const testOf = $derived(membership(links));
	let now = $state(Date.now());

	let tab = $state<'running' | 'history'>('running');
	let making = $state(false);
	let expanded = $state<string | null>(null);
	let opened = $state('');
	let error = $state('');
	let busy = $state(false);

	// Each opening: the running tests, every row folded; the form while there is no test at all.
	$effect(() => {
		if (!open) return;
		now = Date.now();
		making = untrack(() => formatTests.loaded && tests.length === 0);
		tab = 'running';
		expanded = null;
		opened = '';
		error = '';
	});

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

	function jobsIn(release: Release, testId: string): string[] {
		const sub = release.submission;
		return links.filter((l) => l.formatTest === testId && (l.job === release.job || (sub && l.submission === sub))).map((l) => l.job);
	}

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

	const tools = $derived<FormatTools>({
		brand,
		now,
		busy,
		run,
		links,
		jobsIn,
		productOf,
		changed: () => onchanged?.(),
		// Videos that can join: the brand's flock uploads in no test, from the last 90 days.
		addable: releases.filter((r) => r.job && !testOf(r) && !r.gone && r.at >= now - 90 * 86_400_000),
		add: (test, r) =>
			void run(async () => {
				await setJobsFormatTest([r.job], test, r.title);
				onchanged?.();
			}),
		remove: (test, r) =>
			void run(async () => {
				await setJobsFormatTest(jobsIn(r, test.id), null, r.title, test);
				onchanged?.();
			})
	});

	function toHistory(test: FormatTest) {
		tab = 'history';
		opened = '';
		if (expanded === test.id) expanded = null;
	}
</script>

<div use:portal>
	<Modal bind:open title="Format tests" subtitle={brandName} width="1280px" maxHeight="min(90vh, 1000px)">
		<div class="bar">
			<div class="tabs" role="tablist">
				<button role="tab" aria-selected={tab === 'running'} class:on={tab === 'running'} onclick={() => (tab = 'running')}
					>Running <span>{running.length}</span></button
				>
				<button role="tab" aria-selected={tab === 'history'} class:on={tab === 'history'} onclick={() => (tab = 'history')}
					>History <span>{completed.length}</span></button
				>
			</div>
			{#if !making}
				<button class="btn new" onclick={() => (making = true)}>+ New format test</button>
			{/if}
		</div>

		{#if error}<p class="err">{error}</p>{/if}

		{#if making}
			<section class="making">
				<h3>New format test</h3>
				<FormatTestForm
					{brand}
					initial={{ name: '', description: '', colour: freeColour(tests) }}
					saveLabel="Make it"
					oncancel={tests.length ? () => (making = false) : undefined}
					onsave={async (values) => {
						const made = await formatTests.create({ brand, brandName, ...values });
						making = false;
						tab = 'running';
						expanded = made.id;
					}}
				/>
				<p class="hint">Videos join it on the upload's Details step, or here once it is made.</p>
			</section>
		{/if}

		{#if tab === 'history'}
			<FormatTestHistory
				tests={completed}
				{releases}
				{testOf}
				{tools}
				bind:open={opened}
				onreopened={(test) => ((tab = 'running'), (expanded = test.id))}
			/>
		{:else if running.length}
			<FormatTestBoard tests={running} {brandName} {releases} {testOf} {tools} bind:expanded oncompleted={toHistory} />
		{:else if !making}
			<p class="empty">No format test is running. A new one is compared with {brandName}'s videos made the usual way.</p>
		{/if}
	</Modal>
</div>

<style>
	.bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		margin-bottom: 18px;
		border-bottom: 1px solid var(--border);
	}

	.tabs {
		display: flex;
		gap: 4px;
	}

	.tabs button {
		padding: 8px 14px 10px;
		font-weight: 560;
		color: var(--text-dim);
		margin-bottom: -1px;
		border-bottom: 2px solid transparent;
	}

	.tabs button:hover {
		color: var(--text);
	}

	.tabs button.on {
		color: var(--text);
		border-bottom-color: var(--pink);
	}

	.tabs span {
		margin-left: 4px;
		font-weight: 400;
		color: var(--text-dim);
	}

	.new {
		padding: 6px 12px;
		border-radius: 7px;
		font-size: 12.5px;
		margin-bottom: 8px;
	}

	.making {
		margin-bottom: 22px;
		padding: 16px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface-2);
	}

	h3 {
		margin: 0 0 12px;
		font-size: 15px;
	}

	.hint,
	.empty {
		margin: 10px 0 0;
		font-size: 12px;
		color: var(--text-dim);
	}

	.empty {
		margin: 0;
		font-size: 13px;
	}

	.err {
		margin: 0 0 12px;
		font-size: 12.5px;
		color: var(--danger);
	}
</style>
