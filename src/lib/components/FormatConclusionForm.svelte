<script lang="ts" module>
	/** What was typed and not saved, by test: closing the overview by accident costs nothing. */
	const drafts = new Map<string, string>();
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import { FORMAT_CONCLUSION_MAX, conclusionProblem, type FormatTest } from '$lib/formattest';

	/** What was learned from a format test: required to complete one, and changed later in the History. */
	let {
		test,
		saveLabel,
		hint = '',
		onsave,
		oncancel
	}: {
		test: FormatTest;
		saveLabel: string;
		hint?: string;
		onsave: (text: string) => Promise<void>;
		oncancel: () => void;
	} = $props();

	// The form is made anew for each test, so it is seeded once and a live update never resets it.
	const key = untrack(() => `${test.id}:${test.status}`);
	let text = $state(untrack(() => drafts.get(key) ?? test.conclusion));
	let tried = $state(false);
	let busy = $state(false);
	let error = $state('');

	const problem = $derived(conclusionProblem(text));

	async function save() {
		tried = true;
		error = '';
		if (problem) return;
		busy = true;
		try {
			await onsave(text.trim());
			drafts.delete(key);
		} catch (err) {
			error = err instanceof Error ? err.message : String(err);
		} finally {
			busy = false;
		}
	}

	function cancel() {
		drafts.delete(key);
		oncancel();
	}
</script>

<form
	class="conclude"
	onsubmit={(e) => {
		e.preventDefault();
		void save();
	}}
>
	<label>
		<span class="label">Conclusion</span>
		<!-- svelte-ignore a11y_autofocus -->
		<textarea
			class="input"
			rows="5"
			autofocus
			bind:value={text}
			oninput={() => drafts.set(key, text)}
			maxlength={FORMAT_CONCLUSION_MAX}
			aria-invalid={tried && problem !== ''}
			placeholder="What did you learn? What will you keep, drop or test next?"
		></textarea>
	</label>
	{#if tried && problem}<p class="err">{problem}</p>{/if}
	{#if error}<p class="err">Not saved: {error}</p>{/if}
	<div class="foot">
		<span class="hint">{hint}</span>
		<button type="button" class="btn small" onclick={cancel}>Cancel</button>
		<button type="submit" class="btn btn-primary small" disabled={busy}>{busy ? 'Saving…' : saveLabel}</button>
	</div>
</form>

<style>
	.conclude {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	textarea {
		resize: vertical;
		min-height: 96px;
		font: inherit;
		line-height: 1.5;
	}

	.foot {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.hint {
		flex: 1;
		font-size: 11.5px;
		color: var(--text-dim);
	}

	.small {
		padding: 6px 12px;
		border-radius: 7px;
		font-size: 12.5px;
		white-space: nowrap;
	}

	.err {
		margin: 0;
		font-size: 12px;
		color: var(--danger);
	}
</style>
