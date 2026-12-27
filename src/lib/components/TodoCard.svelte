<script lang="ts">
	import CelebrateMedal from './CelebrateMedal.svelte';
	import { TODO_ARROWS, TODO_MARKS, type TodoCardState } from '$lib/todoicon';

	/**
	 * The To finish card (v0.28.8, the user's design): what is left by hand,
	 * in words, with a mark and a border in the state's colour. It is only the
	 * look: the sidebar puts it in its button, Settings → Other explains with
	 * it. A failed post pulses, a best video's medal wobbles.
	 */
	let {
		state,
		words,
		under = 'due',
		live = false
	}: {
		state: TodoCardState;
		words: string;
		/** While open: the state whose mark it keeps. */
		under?: Exclude<TodoCardState, 'open'>;
		/** In a button: it answers to the pointer. */
		live?: boolean;
	} = $props();
	const mark = $derived(state === 'open' ? under : state);
</script>

<span class="card {state}" class:live>
	<span class="mark">
		{#if mark === 'gold'}
			<CelebrateMedal size={22} />
		{:else}
			<svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true">
				<path d={TODO_MARKS[mark]} stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
			</svg>
		{/if}
	</span>
	<span class="words">
		<strong>To finish</strong>
		<span class="line">{words}</span>
	</span>
	<svg class="arrow" viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
		<path d={state === 'open' ? TODO_ARROWS.close : TODO_ARROWS.open} stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
	</svg>
</span>

<style>
	.card {
		--tone: #6f9a87;
		--edge: var(--border-strong);
		--fill: var(--surface-2);
		display: flex;
		align-items: center;
		gap: 11px;
		box-sizing: border-box;
		width: 100%;
		padding: 10px 12px;
		border: 1.5px solid transparent;
		border-radius: 12px;
		/* The border is the second background, so it can be a gradient. */
		background:
			linear-gradient(var(--fill), var(--fill)) padding-box,
			var(--edge-image, linear-gradient(var(--edge), var(--edge))) border-box;
		text-align: left;
		transition:
			box-shadow 0.2s,
			filter 0.2s;
	}

	.mark {
		flex: none;
		display: flex;
		color: var(--tone);
	}

	.mark svg {
		display: block;
	}

	.arrow {
		flex: none;
		margin-left: auto;
		color: var(--tone);
	}

	.words {
		display: grid;
		gap: 1px;
		min-width: 0;
		line-height: 1.35;
	}

	strong {
		font-size: 13.5px;
		font-weight: 600;
		color: var(--text);
	}

	.line {
		font-size: 11.5px;
		color: var(--text-dim);
	}

	.due {
		--tone: #fb8f6b;
		--edge-image: linear-gradient(45deg, var(--warn), var(--pink));
	}

	/* A post did not go out: red, breathing slowly, the words staying readable. */
	.failed {
		--tone: #ff5a5a;
		--edge: #ff2828;
		--fill: #3a1019;
		animation: alarm 2.8s ease-in-out infinite;
	}

	.failed .line {
		color: #ffb3b3;
	}

	.open {
		--tone: #c99bff;
		--edge: var(--purple);
		--fill: #2c1846;
	}

	.gold {
		--tone: var(--gold);
		--edge: var(--gold);
	}

	.live:hover,
	:global(button:focus-visible) > .live {
		filter: brightness(1.15);
		box-shadow: 0 0 16px color-mix(in srgb, var(--tone) 38%, transparent);
	}

	@keyframes alarm {
		0%,
		100% {
			box-shadow:
				0 0 16px rgba(255, 40, 40, 0.5),
				inset 0 0 26px rgba(255, 40, 40, 0.3);
		}
		50% {
			box-shadow:
				0 0 3px rgba(255, 40, 40, 0.12),
				inset 0 0 26px rgba(255, 40, 40, 0);
		}
	}

	/* Hovered it holds still; so it does without motion. */
	.failed.live:hover {
		animation: none;
	}

	@media (prefers-reduced-motion: reduce) {
		.failed {
			animation: none;
			box-shadow: 0 0 12px rgba(255, 40, 40, 0.4);
		}
	}
</style>
