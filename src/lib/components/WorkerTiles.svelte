<script lang="ts">
	import { base } from '$app/paths';
	import { ringOf, tileOf, type WorkerDot } from '$lib/workerstatus';

	/**
	 * The workers in the sidebar (v0.28.8, the user's design): a tile each,
	 * PC and NAS, or one for a setup with a lone worker, both leading to the
	 * Worker page (v0.29.0). While one is at work a green ring round its dot
	 * says how far, turning when nothing does. A PC that is off gets a red
	 * dot; a whole red tile is for the one that publishes. A grey dot until
	 * the heartbeats are read.
	 */
	let { dots, active }: { dots: WorkerDot[]; active: boolean } = $props();

	/** The ring's length: radius 7. */
	const ROUND = 2 * Math.PI * 7;

	const PC = 'M3 5a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM7 20h10M9 16v4M15 16v4';
	const SERVER =
		'M3 7a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v2a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM3 15a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v2a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM7 8v.01M7 16v.01';
</script>

<section class="workers" aria-label="Worker status">
	<div class="tiles" class:one={dots.length === 1}>
		{#each dots as dot (dot.role)}
			{@const tile = tileOf(dot)}
			{@const ring = ringOf(dot.tasks ?? [])}
			{@const said = `${dot.title}${ring ? `, at work${ring.progress === null ? '' : ` (${Math.round(ring.progress)}%)`}` : ''}`}
			<a class="tile {tile.look}" class:active href="{base}/worker" title={said} aria-label={said} aria-current={active ? 'page' : undefined}>
				<svg viewBox="0 0 24 24" width="17" height="17" fill="none" aria-hidden="true">
					<path d={dot.role === 'local' ? PC : SERVER} stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
				</svg>
				<span class="name">{tile.name}</span>
				{#if ring}
					<svg class="ring" class:turning={ring.progress === null} viewBox="0 0 18 18" width="18" height="18" fill="none" aria-hidden="true">
						<circle class="track" cx="9" cy="9" r="7" />
						<circle class="arc" cx="9" cy="9" r="7" stroke-dasharray="{(ROUND * (ring.progress ?? 28)) / 100} {ROUND}" />
						<circle class="core" cx="9" cy="9" r="3.5" />
					</svg>
				{:else if tile.word}<span class="word">{tile.word}</span>{:else}<span class="dot"></span>{/if}
			</a>
		{/each}
	</div>
</section>

<style>
	.workers {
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
		font-size: 13px;
		font-weight: 560;
		color: var(--text-dim);
		white-space: nowrap;
		text-decoration: none;
		transition:
			background 0.15s,
			color 0.15s;
	}

	.tile:hover {
		background: var(--surface-2);
		color: var(--text);
	}

	.tile.active {
		background: var(--accent-grad-soft);
		border-color: rgba(255, 77, 158, 0.5);
		color: var(--text);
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

	/* As far right as the dot is, with room for its ring. */
	.tile .ring {
		margin: 0 -5px 0 auto;
		color: var(--ok);
	}

	.covering .ring {
		color: var(--warn);
	}

	.ring circle {
		stroke: currentColor;
		stroke-width: 2;
	}

	.ring .track {
		opacity: 0.22;
	}

	.ring .arc {
		stroke-linecap: round;
		transform: rotate(-90deg);
		transform-origin: center;
		transition: stroke-dasharray 0.6s ease;
	}

	.ring .core {
		fill: currentColor;
		stroke: none;
	}

	.ring.turning {
		animation: turn 1.6s linear infinite;
	}

	@keyframes turn {
		to {
			transform: rotate(360deg);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.ring.turning {
			animation: none;
		}
	}

	.off .dot {
		background: var(--danger);
		box-shadow: 0 0 6px rgba(248, 113, 113, 0.45);
	}

	/* Not read yet. */
	.unknown .dot {
		background: var(--text-faint);
		box-shadow: none;
	}

	.word {
		margin-left: auto;
		font-size: 11px;
		font-weight: 500;
	}

	.off,
	.down {
		border-style: dashed;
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
	.tile.covering svg {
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
</style>
