<script lang="ts">
	import Modal from './Modal.svelte';
	import { portal } from '$lib/portal';
	import type { WaitingCover } from '$lib/extensions';
	import { loadUploadCover, loadYouTubeCover, type ChangeAsk } from '$lib/repo';
	import { videoChanges } from '$lib/stores/videochanges.svelte';
	import { coverProblem } from '$lib/videochanges';

	/**
	 * Gives a video that is on YouTube another cover, from the Dashboard's Edit
	 * mode (videochanges.ts): one an extension keeps for it (a later cover), the
	 * one it was uploaded with, or a picture from this computer. Once asked, it
	 * follows the worker's answer live.
	 */
	let {
		ask,
		record,
		upright,
		waiting,
		onclose
	}: {
		ask: ChangeAsk;
		/** The video's stats row, for the cover it has now. */
		record: string;
		/** A Short: its cover is upright. */
		upright: boolean;
		waiting: () => WaitingCover[];
		onclose: () => void;
	} = $props();

	let open = $state(true);
	$effect(() => {
		if (!open) onclose();
	});

	interface Choice {
		id: string;
		url: string;
		label: string;
		file: () => Promise<File | null>;
		later?: WaitingCover;
	}

	let now = $state('');
	let uploaded = $state<Choice | null>(null);
	let mine = $state<Choice | null>(null);
	$effect(() => {
		void loadYouTubeCover(record).then((url) => (now = url)).catch(() => {});
		if (ask.job) {
			void loadUploadCover(ask.job).then((c) => {
				if (c) uploaded = { id: 'upload', url: c.url, label: 'From the upload', file: c.file };
			});
		}
	});
	$effect(() => () => {
		if (mine) URL.revokeObjectURL(mine.url);
	});

	// Those still waiting first; one used before can be put back.
	const later = $derived(
		waiting()
			.map((w) => ({ id: w.id, url: w.url, label: w.used ? 'Used before' : 'Later cover', file: w.file, later: w }))
			.sort((a, b) => Number(a.later.used) - Number(b.later.used))
	);
	const choices = $derived<Choice[]>([...(mine ? [mine] : []), ...later, ...(uploaded ? [uploaded] : [])]);
	let picked = $state('');
	const choice = $derived(choices.find((c) => c.id === picked));

	let input = $state<HTMLInputElement | null>(null);
	let over = $state(false);
	let error = $state('');

	function take(file: File | undefined) {
		if (!file || asked) return;
		error = coverProblem(file);
		if (error) return;
		if (mine) URL.revokeObjectURL(mine.url);
		mine = { id: 'mine', url: URL.createObjectURL(file), label: 'Your picture', file: async () => file };
		picked = 'mine';
	}

	/* ---- once asked ---- */

	let asked = $state('');
	let sending = $state(false);
	const answer = $derived(asked ? videoChanges.rows.find((r) => r.id === asked) : undefined);
	let taken: WaitingCover | null = null;

	async function replace() {
		const from = choice;
		if (!from || sending || asked) return;
		sending = true;
		error = '';
		try {
			const file = await from.file();
			if (!file) throw new Error('The picture could not be read.');
			const problem = coverProblem(file);
			if (problem) throw new Error(problem);
			asked = (await videoChanges.setCover(ask, file)).id;
			// Used now, so its extension does not put it in a second time.
			if (from.later && !from.later.used) {
				taken = from.later;
				await from.later.use(true).catch(() => {});
			}
		} catch (err) {
			error = err instanceof Error ? err.message : String(err);
		} finally {
			sending = false;
		}
	}

	$effect(() => {
		if (answer?.status !== 'failed' || !taken) return;
		void taken.use(false).catch(() => {});
		taken = null;
	});
</script>

<div use:portal>
	<Modal bind:open title="Replace cover" subtitle={ask.title} width="640px">
		<div
			class="body"
			class:over
			class:upright
			role="group"
			aria-label="Covers for “{ask.title}”"
			ondragover={(e) => {
				e.preventDefault();
				over = true;
			}}
			ondragleave={() => (over = false)}
			ondrop={(e) => {
				e.preventDefault();
				over = false;
				take(e.dataTransfer?.files[0]);
			}}
		>
			<figure class="now">
				{#if now}<img src={now} alt="" />{:else}<span class="blank"></span>{/if}
				<figcaption>On YouTube now</figcaption>
			</figure>
			<div class="choices" role="radiogroup" aria-label="The new cover">
				{#each choices as c (c.id)}
					<button role="radio" aria-checked={picked === c.id} disabled={Boolean(asked)} onclick={() => (picked = c.id)}>
						<img src={c.url} alt="" />
						<span>{c.label}</span>
					</button>
				{/each}
				<button class="add" disabled={Boolean(asked)} onclick={() => input?.click()}>
					<span class="blank">+</span>
					<span>{mine ? 'Another picture' : 'Choose a picture'}</span>
				</button>
			</div>
			<input
				bind:this={input}
				type="file"
				accept="image/jpeg,image/png"
				hidden
				onchange={(e) => {
					take(e.currentTarget.files?.[0]);
					e.currentTarget.value = '';
				}}
			/>
		</div>

		{#if error}
			<p class="bad">{error}</p>
		{:else if !asked}
			<p class="hint">JPEG or PNG, up to 10 MB. YouTube spends 50 units of today's quota on it.</p>
		{:else if !answer || answer.status === 'pending'}
			<p class="wait">Waiting for the worker…</p>
		{:else if answer.status === 'done'}
			<p class="ok">Replaced. YouTube may take a few minutes to show it everywhere.</p>
		{:else}
			<p class="bad">{answer.error || 'Not replaced.'}</p>
		{/if}

		{#snippet footer()}
			{#if asked}
				<button class="btn" onclick={() => (open = false)}>Close</button>
			{:else}
				<button class="btn btn-ghost" onclick={() => (open = false)}>Cancel</button>
				<button class="btn btn-primary" onclick={replace} disabled={!choice || sending}>{sending ? 'Asking…' : 'Replace cover'}</button>
			{/if}
		{/snippet}
	</Modal>
</div>

<style>
	.body {
		--h: 118px;
		display: flex;
		gap: 18px;
		border-radius: var(--radius-sm);
	}

	.body.upright {
		--h: 190px;
	}

	.over {
		outline: 2px dashed var(--pink);
		outline-offset: 6px;
	}

	figure {
		flex: none;
		margin: 0;
		padding: 4px 18px 0 0;
		border-right: 1px solid var(--border);
	}

	.choices {
		display: flex;
		flex-wrap: wrap;
		align-content: flex-start;
		gap: 10px;
		min-width: 0;
	}

	.choices button {
		display: grid;
		justify-items: center;
		gap: 5px;
		padding: 3px;
		border: 1px solid transparent;
		border-radius: var(--radius-sm);
		background: none;
		cursor: pointer;
	}

	.choices button:hover:not(:disabled) {
		border-color: var(--border-strong);
	}

	.choices button[aria-checked='true'] {
		border-color: var(--pink);
		box-shadow: 0 0 0 1px var(--pink);
	}

	.choices button:disabled {
		cursor: default;
	}

	.choices button:disabled:not([aria-checked='true']) {
		opacity: 0.45;
	}

	img,
	.blank {
		display: block;
		height: var(--h);
		border-radius: 6px;
	}

	img {
		max-width: 212px;
		object-fit: contain;
		background: var(--surface);
	}

	.blank {
		display: grid;
		place-items: center;
		width: calc(var(--h) * 16 / 9);
		border: 1px dashed var(--border-strong);
		font-size: 22px;
		color: var(--text-faint);
	}

	.upright .blank {
		width: calc(var(--h) * 9 / 16);
	}

	figcaption,
	.choices button > span:last-child {
		font-size: 11.5px;
		color: var(--text-dim);
	}

	figcaption {
		margin-top: 5px;
		text-align: center;
	}

	p {
		margin: 14px 0 0;
		font-size: 12.5px;
	}

	.hint {
		color: var(--text-faint);
	}

	.wait {
		color: var(--pink-soft);
	}

	.ok {
		color: var(--ok);
	}

	.bad {
		color: var(--danger);
	}

	@media (max-width: 640px) {
		.body {
			flex-direction: column;
		}

		figure {
			border-right: 0;
			padding: 0;
		}
	}
</style>
