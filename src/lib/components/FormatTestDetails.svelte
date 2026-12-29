<script lang="ts" module>
	import type { FormatTest, TestLink } from '$lib/formattest';
	import type { Release } from '$lib/releases';

	/** What the overview's parts share: the brand, its uploads, and how a change is made. */
	export interface FormatTools {
		brand: string;
		now: number;
		busy: boolean;
		/** Runs a change: one at a time, its error shown at the top. */
		run: (fn: () => Promise<void>) => Promise<void>;
		add: (test: FormatTest, r: Release) => void;
		remove: (test: FormatTest, r: Release) => void;
		/** The uploads of a release that sit in this test (a submission has several). */
		jobsIn: (r: Release, testId: string) => string[];
		productOf: (r: Release) => string;
		/** The brand's uploads that can join a test. */
		addable: Release[];
		/** After uploads left a deleted test. */
		changed: () => void;
		links: TestLink[];
	}
</script>

<script lang="ts">
	import ConfirmButton from './ConfirmButton.svelte';
	import FormatConclusionForm from './FormatConclusionForm.svelte';
	import FormatTestForm from './FormatTestForm.svelte';
	import FormatVideoList from './FormatVideoList.svelte';
	import { KIND_LABELS } from '$lib/videokind';
	import type { Style } from '$lib/formattest';
	import { formatTests } from '$lib/stores/formattests.svelte';

	/** One format test opened: what is tried, changing, completing, reopening and deleting it, and its videos. */
	let {
		test,
		style,
		ageDays,
		tools,
		oncompleted,
		onreopened
	}: {
		test: FormatTest;
		style: Style;
		ageDays: number;
		tools: FormatTools;
		oncompleted?: () => void;
		onreopened?: () => void;
	} = $props();

	let mode = $state<'' | 'edit' | 'complete' | 'add'>('');
	const running = $derived(test.status === 'active');

	const day = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
	const short = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
	const note = (r: Release) =>
		`${short(r.at)}${r.at + ageDays * 86_400_000 > tools.now ? ' · too young' : style.counted.includes(r) ? '' : ' · not read'}`;
</script>

<div class="body">
	{#if mode === 'edit'}
		<FormatTestForm
			brand={tools.brand}
			self={test.id}
			initial={{ name: test.name, description: test.description, colour: test.colour }}
			oncancel={() => (mode = '')}
			onsave={async (values) => {
				await formatTests.update(test, values);
				mode = '';
			}}
		/>
	{:else if mode === 'complete'}
		<FormatConclusionForm
			{test}
			saveLabel="Complete the test"
			hint="Required. The test then moves to the History, and no more videos can join it."
			oncancel={() => (mode = '')}
			onsave={async (text) => {
				await formatTests.complete(test, text);
				mode = '';
				oncompleted?.();
			}}
		/>
	{:else}
		<div class="about">
			<div>
				<p class="desc">{test.description || 'No description.'}</p>
				<p class="meta">
					Made {day(Date.parse(test.created.replace(' ', 'T')))}{test.created_by ? ` by ${test.created_by}` : ''}{style.start
						? ` · first video ${day(style.start)}`
						: ''}
				</p>
			</div>
			<div class="actions">
				{#if running}
					<button class="btn btn-primary small" title="Write down what you learned and move it to the History" onclick={() => (mode = 'complete')}
						>Complete…</button
					>
				{/if}
				<button class="btn small" onclick={() => (mode = 'edit')}>Rename or edit</button>
				{#if !running}
					<ConfirmButton
						label="Reopen"
						confirmations={1}
						title="Running again: videos can join it, and it is set against Standard up to now. Its conclusion is kept for next time"
						onconfirm={() =>
							tools.run(async () => {
								await formatTests.reopen(test);
								onreopened?.();
							})}
					/>
				{/if}
				<ConfirmButton
					label="Delete"
					danger
					title="Deletes the test{test.conclusion ? ' and its conclusion' : ''}; its videos leave it. Cannot be taken back"
					onconfirm={() =>
						tools.run(async () => {
							await formatTests.remove(test);
							tools.changed();
						})}
				/>
			</div>
		</div>
	{/if}

	{#if style.videos.length}
		<FormatVideoList
			videos={style.videos}
			productOf={tools.productOf}
			{note}
			action="×"
			actionLabel="Take it out of the test"
			canAct={(r) => tools.jobsIn(r, test.id).length > 0}
			disabled={tools.busy}
			onaction={(r) => tools.remove(test, r)}
		/>
	{:else}
		<p class="meta">No video of it is out yet. Pick the test on the upload's Details step{running ? ', or add one below' : ''}.</p>
	{/if}

	{#if running}
		<button class="btn small add" aria-expanded={mode === 'add'} onclick={() => (mode = mode === 'add' ? '' : 'add')}
			>{mode === 'add' ? 'Done adding' : '+ Add videos'}</button
		>
		{#if mode === 'add'}
			{#if tools.addable.length}
				<FormatVideoList
					videos={tools.addable}
					productOf={tools.productOf}
					note={(r) => `${short(r.at)} · ${KIND_LABELS[r.kind]}`}
					action="+"
					actionLabel="Add it to the test"
					disabled={tools.busy}
					onaction={(r) => tools.add(test, r)}
				/>
			{:else}
				<p class="meta">No upload of the last 90 days is free to add.</p>
			{/if}
		{/if}
	{/if}
</div>

<style>
	.body {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}

	.about {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 24px;
	}

	.desc {
		margin: 0 0 4px;
		max-width: 75ch;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		font-size: 13px;
	}

	.meta {
		margin: 0;
		font-size: 11.5px;
		color: var(--text-dim);
	}

	.actions {
		flex: none;
		display: flex;
		gap: 8px;
	}

	.small {
		padding: 6px 12px;
		border-radius: 7px;
		font-size: 12.5px;
		white-space: nowrap;
	}

	.add {
		align-self: flex-start;
	}

	.actions :global(.confirm) {
		width: auto;
		padding: 6px 12px;
		white-space: nowrap;
	}
</style>
