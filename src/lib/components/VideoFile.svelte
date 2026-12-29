<script lang="ts">
	import { base } from '$app/paths';
	import { formatBytes, formatDuration } from '$lib/format';
	import { loadPlayerJob } from '$lib/repo';
	import { copyOf } from '$lib/storedcopy';

	/**
	 * Under an opened row's curve: how long the video runs, where its copy is on
	 * the NAS, and the way to its upload's overview. The place comes from the
	 * upload itself, so it is known whether or not the worker can play it.
	 */
	let {
		job,
		seconds,
		size = 0
	}: {
		/** The flock upload, '' for a video that went out some other way. */
		job: string;
		/** Its length, 0 while not known. */
		seconds: number;
		/** The copy's size as the worker found it, 0 while not known. */
		size?: number;
	} = $props();

	type Place = { path: string } | { words: string };
	let place = $state<Place>({ words: 'Reading…' });

	// The prop is read anew with every refresh of the list; this passes only a real change on.
	const id = $derived(job);
	$effect(() => {
		const wanted = id;
		if (!wanted) {
			place = { words: 'Not uploaded through flock' };
			return;
		}
		let gone = false;
		place = { words: 'Reading…' };
		loadPlayerJob(wanted)
			.then((row) => {
				if (gone) return;
				const copy = row ? copyOf(row) : null;
				if (!copy) place = { words: 'Its upload was deleted from flock' };
				else if (copy.state === 'stored') place = { path: copy.path };
				else place = { words: copy.state === 'pending' ? 'Not copied to the NAS yet' : 'The upload had no NAS folder' };
			})
			.catch(() => {
				if (!gone) place = { words: 'Its upload could not be read' };
			});
		return () => {
			gone = true;
		};
	});
</script>

<div class="file">
	<dl>
		<dt>Runtime</dt>
		<dd>{formatDuration(seconds) || '—'}</dd>
		<dt>Saved at</dt>
		{#if 'path' in place}
			<dd><span class="path">{place.path}</span>{#if size > 0}<span class="size">{formatBytes(size)}</span>{/if}</dd>
		{:else}
			<dd class="words">{place.words}</dd>
		{/if}
	</dl>
	{#if job}
		<a class="act" href="{base}/log/upload?job={encodeURIComponent(job)}">
			<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M3 2.5h7L13 5.5V13.5H3zM5.5 7h5M5.5 10h5" /></svg>
			Upload overview
		</a>
	{/if}
</div>

<style>
	.file {
		display: grid;
		justify-items: start;
		gap: 10px;
		margin-top: 12px;
	}

	dl {
		display: grid;
		grid-template-columns: max-content minmax(0, 1fr);
		gap: 4px 14px;
		margin: 0;
		font-size: 12px;
	}

	dt {
		color: var(--text-dim);
	}

	dd {
		margin: 0;
		color: var(--text);
		font-variant-numeric: tabular-nums;
	}

	.path {
		font-family: var(--mono);
		font-size: 11.5px;
		overflow-wrap: anywhere;
	}

	.size {
		margin-left: 10px;
		color: var(--text-faint);
		white-space: nowrap;
	}

	.words {
		color: var(--text-faint);
	}

	/* As the platforms' Link and Info below (VideoHistory). */
	.act {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 5px 11px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: var(--text-dim);
		font-size: 12px;
		line-height: 1.3;
		text-decoration: none;
	}

	.act:hover,
	.act:focus-visible {
		color: var(--text);
		border-color: var(--pink-soft);
	}

	.act svg {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.4;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
