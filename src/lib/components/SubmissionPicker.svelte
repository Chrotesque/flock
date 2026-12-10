<script lang="ts">
	import PlatformIcon from './PlatformIcon.svelte';
	import { draft } from '$lib/stores/draft.svelte';
	import { brands } from '$lib/stores/brands.svelte';
	import { loadSubmissionPosts } from '$lib/repo';
	import { CHOICE_DAYS, submissionChoices, type SubmissionChoice } from '$lib/submissions';

	/**
	 * The Details step's *Submission* box, for an upload to a single platform:
	 * which of the brand's uploads of the last month it is counted with on the
	 * Dashboard (submissions.ts) — a TikTok video replacing one deleted there,
	 * say. None by default.
	 */
	let choices = $state<SubmissionChoice[]>([]);
	let error = $state('');
	let loaded = $state(false);

	$effect(() => {
		const brand = brands.currentId;
		loaded = false;
		loadSubmissionPosts(CHOICE_DAYS)
			.then((posts) => {
				if (brand !== brands.currentId) return;
				choices = submissionChoices(posts, brand, Date.now());
				error = '';
			})
			.catch((err) => (error = err instanceof Error ? err.message : String(err)))
			.finally(() => (loaded = true));
	});

	const chosen = $derived(draft.submission ? choices.find((c) => c.job === draft.submission!.job) : undefined);

	function day(ms: number): string {
		return new Date(ms).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
	}

	function pick(job: string) {
		const choice = choices.find((c) => c.job === job);
		draft.submission = choice ? { job: choice.job, label: choice.label } : null;
	}
</script>

<select
	class="input"
	aria-label="Submission this upload joins"
	value={draft.submission?.job ?? ''}
	onchange={(e) => pick(e.currentTarget.value)}
	disabled={!loaded && choices.length === 0}
>
	<option value="">None — a submission of its own</option>
	{#each choices as choice (choice.job)}
		<option value={choice.job}>{choice.label} · {day(choice.at)}{choice.uploads > 1 ? ` · ${choice.uploads} uploads` : ''}</option>
	{/each}
</select>
{#if chosen}
	<p class="note">
		<span class="icons">
			{#each chosen.platforms as p (p)}<PlatformIcon platform={p} size={12} />{/each}
		</span>
		Counted with it as one row on the Dashboard.
	</p>
{:else if draft.submission}
	<p class="note">{draft.submission.label}</p>
{/if}
{#if error}
	<p class="note bad">Could not list the uploads — {error}</p>
{:else if loaded && choices.length === 0}
	<p class="note">No uploads of this brand in the last {CHOICE_DAYS} days.</p>
{/if}

<style>
	.note {
		margin: 6px 0 0;
		font-size: 11.5px;
		line-height: 1.4;
		color: var(--text-dim);
		display: flex;
		align-items: center;
		gap: 6px;
		flex-wrap: wrap;
	}

	.note.bad {
		color: var(--danger);
	}

	.icons {
		display: inline-flex;
		gap: 3px;
	}
</style>
