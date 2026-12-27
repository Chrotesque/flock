<script lang="ts">
	import { tileOf, workWords, type WorkerDot, type WorkerTask } from '$lib/workerstatus';

	/**
	 * The workers in the sidebar (v0.28.8, the user's design; two bare dots
	 * before): a tile each, PC and NAS, or one for a setup with a lone worker.
	 * A PC that is off gets a red dot; a whole red tile is for the one that publishes. While
	 * one is at work a line under them says at what, in the room the rail
	 * keeps there anyway, so nothing moves. A press opens To finish, whose
	 * Worker section has it all.
	 */
	let {
		dots,
		tasks,
		now,
		onopen
	}: {
		dots: WorkerDot[];
		tasks: WorkerTask[];
		now: number;
		onopen: (event: MouseEvent) => void;
	} = $props();

	const PC = 'M3 5a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM7 20h10M9 16v4M15 16v4';
	const SERVER =
		'M3 7a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v2a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM3 15a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v2a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM7 8v.01M7 16v.01';

	const words = $derived(workWords(tasks, now));
</script>

<section class="workers" aria-label="Worker status">
	<div class="tiles" class:one={dots.length === 1}>
		{#each dots as dot (dot.role)}
			{@const tile = tileOf(dot)}
			<button class="tile {tile.look}" title={dot.title} aria-label={dot.title} onclick={onopen}>
				<svg viewBox="0 0 24 24" width="17" height="17" fill="none" aria-hidden="true">
					<path d={dot.role === 'local' ? PC : SERVER} stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
				</svg>
				<span class="name">{tile.name}</span>
				{#if tile.word}<span class="word">{tile.word}</span>{:else}<span class="dot"></span>{/if}
			</button>
		{/each}
	</div>
	{#if words}<p class="work" title={words}>{words}</p>{/if}
</section>

<style>
	.workers {
		position: relative;
		min-width: 0;
	}

	.tiles {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 6px;
	}

	.tiles.one {
		grid-template-columns: 1fr;
	}

	.tile {
		display: flex;
		align-items: center;
		gap: 7px;
		min-width: 0;
		height: 36px;
		padding: 0 10px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		font: inherit;
		font-size: 13px;
		font-weight: 560;
		color: var(--text);
		white-space: nowrap;
		transition:
			border-color 0.14s,
			background 0.14s;
	}

	.tile:hover {
		background: var(--surface-3);
	}

	.tile svg {
		flex: none;
		color: var(--text-dim);
	}

	.dot {
		flex: none;
		width: 8px;
		height: 8px;
		margin-left: auto;
		border-radius: 50%;
		background: var(--ok);
		box-shadow: 0 0 6px rgba(52, 211, 153, 0.55);
	}

	.off .dot {
		background: var(--danger);
		box-shadow: 0 0 6px rgba(248, 113, 113, 0.45);
	}

	.word {
		margin-left: auto;
		font-size: 11px;
		font-weight: 500;
	}

	.off {
		border-style: dashed;
		background: transparent;
		color: var(--text-dim);
	}

	.down {
		border-color: var(--danger);
	}

	.covering {
		border-color: var(--warn);
	}

	.down,
	.down svg {
		color: var(--danger);
	}

	.covering,
	.covering svg {
		color: var(--warn);
	}

	/* "Covering" beside the icon and name fills half the rail to the edge. */
	.covering {
		gap: 5px;
		padding: 0 7px;
	}

	.covering .word {
		font-size: 10px;
	}

	/* Hangs in the gap to Log and Settings. */
	.work {
		position: absolute;
		top: calc(100% + 3px);
		left: 2px;
		right: 2px;
		margin: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 11px;
		line-height: 1.35;
		color: var(--text-dim);
		font-variant-numeric: tabular-nums;
	}

	@media (max-width: 860px) {
		.work {
			display: none;
		}
	}
</style>
