<script lang="ts">
	import { tick } from 'svelte';
	import Modal from './Modal.svelte';
	import { portal } from '$lib/portal';
	import { logAction } from '$lib/log';
	import { renamePlaces, updateJobProduct } from '$lib/repo';
	import { uploadsNamed, usedNames } from '$lib/product';
	import { extensionProductWarnings } from '$lib/extensions';
	import { dashData } from '$lib/stores/dashdata.svelte';

	/**
	 * Changes a project's name from the Dashboard's Edit mode, on every upload
	 * and single post in it. flock's own label: no platform sees it. What extensions say it would change is
	 * shown before it can be saved.
	 */
	let {
		jobs,
		submissions,
		name: known_as,
		title,
		brand,
		onclose
	}: {
		/** Its uploads, and its submissions' ids, for the posts put into them one by one. */
		jobs: string[];
		submissions: string[];
		name: string;
		title: string;
		brand: string;
		onclose: () => void;
	} = $props();

	let open = $state(true);
	$effect(() => {
		if (!open) onclose();
	});

	// Captured once: what is typed stays, whatever is read again meanwhile.
	// svelte-ignore state_referenced_locally
	const uploads = jobs.map((job) => uploadsNamed(dashData.targets, job).find((u) => u.job === job)!);
	// svelte-ignore state_referenced_locally
	const before = (known_as || uploads[0]?.product || '').trim();
	const known = usedNames(dashData.targets.map((t) => t.product ?? ''));
	let name = $state(before);
	let saving = $state(false);
	let error = $state('');
	const clean = $derived(name.trim());
	const unchanged = $derived(uploads.every((u) => u.product === clean));

	/** What the extensions say about a name; null until one was asked about. */
	let checked = $state<{ name: string; warnings: string[] } | null>(null);
	const warnings = $derived(checked?.name === clean && !unchanged ? checked.warnings : []);

	async function check(what: string): Promise<string[]> {
		const found = await extensionProductWarnings({ brand, uploads, name: what });
		if (what === clean) checked = { name: what, warnings: found };
		return found;
	}

	// Asked once the typing stands still.
	$effect(() => {
		const what = clean;
		if (unchanged) return;
		const timer = setTimeout(() => void check(what), 350);
		return () => clearTimeout(timer);
	});

	async function save() {
		if (saving || unchanged) return;
		saving = true;
		error = '';
		const next = clean;
		try {
			// Pressed before the answer was there: a warning is shown first, and saving takes another press.
			if (checked?.name !== next && (await check(next)).length > 0) return;
			for (const u of uploads) {
				if (u.product === next) continue;
				await updateJobProduct(u.job, next);
				dashData.targets = dashData.targets.map((t) => (t.job === u.job ? { ...t, product: next } : t));
				logAction('upload', 'Changed the project name', `${title}: ${u.product ? `“${u.product}”` : 'none'} → ${next ? `“${next}”` : 'none'}`, {
					job: u.job
				});
			}
			if (submissions.length > 0) await renamePlaces(submissions, next);
			open = false;
		} catch (err) {
			error = err instanceof Error ? err.message : String(err);
		} finally {
			saving = false;
		}
	}

	let field = $state<HTMLInputElement | null>(null);
	$effect(() => {
		void tick().then(() => field?.select());
	});
</script>

<div use:portal>
	<Modal bind:open title="Project name" subtitle={title} width="560px">
		<input
			class="input"
			type="text"
			maxlength="200"
			autocomplete="off"
			list="known-projects"
			placeholder="The game this video is about"
			aria-label="Project name"
			bind:this={field}
			bind:value={name}
			onkeydown={(event) => {
				if (event.key !== 'Enter') return;
				event.preventDefault();
				void save();
			}}
		/>
		<datalist id="known-projects">
			{#each known as one (one)}<option value={one}></option>{/each}
		</datalist>
		{#if uploads.length > 1}<p class="hint">Changes on all {uploads.length} uploads of this project.</p>{/if}
		<div aria-live="polite">
			{#each warnings as warning (warning)}<p class="warn">{warning}</p>{/each}
		</div>
		{#if error}<p class="bad">Not saved: {error}</p>{/if}

		{#snippet footer()}
			<button class="btn btn-ghost" onclick={() => (open = false)}>Cancel</button>
			<button class="btn btn-primary" onclick={save} disabled={unchanged || saving}>
				{saving ? 'Saving…' : warnings.length > 0 ? 'Save anyway' : before && !clean ? 'Remove name' : 'Save'}
			</button>
		{/snippet}
	</Modal>
</div>

<style>
	.bad,
	.warn,
	.hint {
		margin: 10px 2px 0;
		font-size: 12.5px;
		line-height: 1.45;
	}

	.hint {
		color: var(--text-faint);
	}

	.warn {
		color: var(--warn);
	}

	.bad {
		color: var(--danger);
	}
</style>
