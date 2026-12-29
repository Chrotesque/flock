<script lang="ts">
	import type { Release } from '$lib/releases';

	/** Videos of a format test or of Standard, newest first: thumbnail, product, title and a note, with a button in front where one can be put in or taken out. */
	let {
		videos,
		productOf,
		note,
		action,
		actionLabel = '',
		canAct = () => true,
		disabled = false,
		onaction
	}: {
		videos: Release[];
		productOf: (r: Release) => string;
		note: (r: Release) => string;
		action?: '+' | '×';
		/** What the button does, for its tooltip. */
		actionLabel?: string;
		canAct?: (r: Release) => boolean;
		disabled?: boolean;
		onaction?: (r: Release) => void;
	} = $props();

	const newest = $derived([...videos].sort((a, b) => b.at - a.at));
</script>

<ul class="videos" class:act={action}>
	{#each newest as r (r.key)}
		<li>
			{#if r.thumb}<img src={r.thumb} alt="" loading="lazy" />{:else}<span class="noimg"></span>{/if}
			{#if action}
				{#if canAct(r)}
					<button class:out={action === '×'} title={actionLabel} aria-label="{actionLabel}: {r.title}" {disabled} onclick={() => onaction?.(r)}>{action}</button>
				{:else}<span></span>{/if}
			{/if}
			<span class="vp" title={productOf(r)}>{productOf(r)}</span>
			<span class="vt" title={r.title}>{r.title}</span>
			<span class="vd">{note(r)}</span>
		</li>
	{/each}
</ul>

<style>
	/* One grid per list, so products and titles line up down it. */
	.videos {
		list-style: none;
		margin: 0;
		padding: 0 14px 0 0;
		max-height: 260px;
		overflow-y: auto;
		display: grid;
		grid-template-columns: 40px minmax(0, max-content) minmax(0, 1fr) auto;
		align-content: start;
		column-gap: 10px;
		row-gap: 4px;
		scrollbar-width: thin;
		scrollbar-color: var(--surface-3) transparent;
	}

	.videos.act {
		grid-template-columns: 40px auto minmax(0, max-content) minmax(0, 1fr) auto;
	}

	li {
		grid-column: 1 / -1;
		display: grid;
		grid-template-columns: subgrid;
		align-items: center;
		font-size: 12px;
	}

	img,
	.noimg {
		width: 40px;
		height: 23px;
		object-fit: cover;
		border-radius: 3px;
		background: var(--surface-3);
	}

	.vp,
	.vt {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.vp {
		max-width: 180px;
		font-weight: 600;
	}

	.vt {
		color: var(--text-dim);
	}

	.vd {
		color: var(--text-faint);
		font-size: 11px;
		white-space: nowrap;
	}

	button {
		--act: var(--ok);
		border: 1px solid color-mix(in srgb, var(--act) 45%, transparent);
		background: color-mix(in srgb, var(--act) 12%, transparent);
		color: var(--act);
		border-radius: 6px;
		width: 22px;
		height: 20px;
		padding: 0;
		font-size: 13px;
		line-height: 1;
	}

	button.out {
		--act: var(--danger);
	}

	button:hover:not(:disabled) {
		border-color: var(--act);
		background: color-mix(in srgb, var(--act) 26%, transparent);
	}
</style>
