<script lang="ts">
	import {
		FORMAT_COLOURS,
		FORMAT_DESCRIPTION_MAX,
		FORMAT_NAME_MAX,
		nameProblem,
		type FormatTest
	} from '$lib/formattest';
	import { formatTests } from '$lib/stores/formattests.svelte';

	/**
	 * A format test's name, what is being tried and its colour: making one
	 * (the Dashboard's button with no test yet, or the Overview's *New*) and
	 * changing one (the Overview's *Edit*).
	 */
	let {
		brand,
		initial = { name: '', description: '', colour: 'blue' },
		self = '',
		saveLabel = 'Save',
		onsave,
		oncancel
	}: {
		brand: string;
		initial?: { name: string; description: string; colour: string };
		/** The test being changed, so its own name is not "taken". */
		self?: string;
		saveLabel?: string;
		onsave: (values: { name: string; description: string; colour: string }) => Promise<void>;
		oncancel?: () => void;
	} = $props();

	// Seeded once from `initial`: an edit in progress is not reset by a live update of the list.
	let name = $state('');
	let description = $state('');
	let colour = $state('blue');
	let seeded = false;
	$effect.pre(() => {
		if (seeded) return;
		seeded = true;
		name = initial.name;
		description = initial.description;
		colour = initial.colour;
	});

	let tried = $state(false);
	let busy = $state(false);
	let error = $state('');

	const problem = $derived(nameProblem(name, formatTests.list as FormatTest[], brand, self));

	async function save() {
		tried = true;
		error = '';
		if (problem) return;
		busy = true;
		try {
			await onsave({ name: name.trim(), description: description.trim(), colour });
		} catch (err) {
			error = err instanceof Error ? err.message : String(err);
		} finally {
			busy = false;
		}
	}
</script>

<form
	class="ftform"
	onsubmit={(e) => {
		e.preventDefault();
		void save();
	}}
>
	<label class="field">
		<span class="label">Name</span>
		<input
			class="input"
			bind:value={name}
			maxlength={FORMAT_NAME_MAX}
			placeholder="Hook in the first second"
			oninput={() => (error = '')}
		/>
		{#if tried && problem}<span class="err">{problem}</span>{/if}
	</label>
	<label class="field">
		<span class="label">What is being tested</span>
		<textarea
			class="input"
			rows="3"
			bind:value={description}
			maxlength={FORMAT_DESCRIPTION_MAX}
			placeholder="The game's name is said in the first second instead of shown as a title card."
		></textarea>
	</label>
	<div class="field">
		<span class="label">Colour</span>
		<div class="swatches" role="radiogroup" aria-label="Colour">
			{#each FORMAT_COLOURS as c (c.id)}
				<button
					type="button"
					class="swatch"
					class:on={colour === c.id}
					role="radio"
					aria-checked={colour === c.id}
					aria-label={c.name}
					title={c.name}
					style:--c={c.hex}
					onclick={() => (colour = c.id)}
				></button>
			{/each}
		</div>
		<span class="hint">Its videos' rows on the Dashboard are washed in it.</span>
	</div>
	{#if error}<p class="err">Not saved: {error}</p>{/if}
	<div class="actions">
		{#if oncancel}<button type="button" class="btn" onclick={oncancel}>Cancel</button>{/if}
		<button type="submit" class="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : saveLabel}</button>
	</div>
</form>

<style>
	.ftform {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.field .label {
		margin: 0;
	}

	textarea {
		resize: vertical;
		min-height: 64px;
		font: inherit;
	}

	.swatches {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.swatch {
		width: 26px;
		height: 26px;
		padding: 0;
		border-radius: 50%;
		border: 2px solid transparent;
		background: var(--c);
		cursor: pointer;
		box-shadow: inset 0 0 0 2px var(--bg-elev);
	}

	.swatch.on {
		border-color: var(--text);
	}

	.swatch:focus-visible {
		outline: 2px solid var(--pink);
		outline-offset: 2px;
	}

	.hint {
		font-size: 11.5px;
		color: var(--text-dim);
	}

	.err {
		margin: 0;
		font-size: 12px;
		color: var(--danger);
	}

	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
	}
</style>
