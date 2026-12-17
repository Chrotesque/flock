<script lang="ts">
	import { onMount } from 'svelte';
	import { draft } from '$lib/stores/draft.svelte';
	import { brands } from '$lib/stores/brands.svelte';
	import { formatTests } from '$lib/stores/formattests.svelte';
	import { colourHex } from '$lib/formattest';

	/**
	 * The Details step's *Format test* box: which of the brand's running format
	 * tests (formattest.ts) this upload is part of. None by default. A test
	 * completed since (an upload opened for editing) is shown, not offered.
	 */
	onMount(() => {
		void formatTests.load();
		return formatTests.subscribe();
	});

	const running = $derived(formatTests.running(brands.currentId));
	const chosen = $derived(draft.formatTest ? formatTests.byId(draft.formatTest) : undefined);
</script>

<select
	class="input"
	aria-label="Format test this upload is part of"
	value={draft.formatTest}
	onchange={(e) => (draft.formatTest = e.currentTarget.value)}
>
	<option value="">None — made the usual way</option>
	{#each running as test (test.id)}
		<option value={test.id}>{test.name}</option>
	{/each}
	{#if chosen && chosen.status !== 'active'}
		<option value={chosen.id} disabled>{chosen.name} (completed)</option>
	{/if}
</select>
{#if chosen}
	<p class="note">
		<span class="dot" style:background={colourHex(chosen.colour)} aria-hidden="true"></span>
		{chosen.description || 'Compared with the brand’s other videos on the Dashboard.'}
	</p>
	{#if chosen.status !== 'active'}
		<p class="note warn">This test is completed: the video stays in it, but no new one joins.</p>
	{/if}
{:else if draft.formatTest}
	<p class="note warn">Its format test was deleted.</p>
{/if}

<style>
	.note {
		margin: 6px 0 0;
		font-size: 11.5px;
		line-height: 1.4;
		color: var(--text-dim);
		display: flex;
		align-items: baseline;
		gap: 6px;
	}

	.note.warn {
		color: var(--warn);
	}

	.dot {
		flex: none;
		width: 8px;
		height: 8px;
		border-radius: 50%;
		transform: translateY(1px);
	}
</style>
