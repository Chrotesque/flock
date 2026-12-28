<script lang="ts">
	import { onMount } from 'svelte';
	import type { Snippet } from 'svelte';
	import { portal } from '$lib/portal';

	/**
	 * A phone's dialog: it rises from the bottom edge, as tall as it needs up
	 * to most of the screen, and scrolls inside. Closed by pulling its top
	 * down, a tap beside it, its × or Esc; whoever opens it also closes it on
	 * Back (page.state), so `onclose` only asks.
	 */
	let {
		label,
		onclose,
		children,
		footer
	}: {
		label: string;
		onclose: () => void;
		children: Snippet;
		/** Stays at the bottom while the rest scrolls. */
		footer?: Snippet;
	} = $props();

	/** Pulled further than this, letting go closes it. */
	const CLOSE_PX = 90;

	let sheet = $state<HTMLElement | null>(null);
	let pulled = $state(0);
	let from = $state<number | null>(null);

	function down(event: PointerEvent) {
		if ((event.target as HTMLElement).closest('button')) return;
		from = event.clientY;
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
	}

	function move(event: PointerEvent) {
		if (from !== null) pulled = Math.max(0, event.clientY - from);
	}

	function up() {
		if (from === null) return;
		from = null;
		if (pulled > CLOSE_PX) onclose();
		else pulled = 0;
	}

	function onKey(event: KeyboardEvent) {
		if (event.key !== 'Escape') return;
		event.stopPropagation();
		onclose();
	}

	onMount(() => {
		const before = document.activeElement as HTMLElement | null;
		sheet?.focus({ preventScroll: true });
		return () => before?.focus?.({ preventScroll: true });
	});
</script>

<svelte:window onkeydown={onKey} />

<div class="layer" use:portal>
	<button class="backdrop" tabindex="-1" aria-label="Close" onclick={onclose}></button>
	<div
		class="sheet"
		class:held={from !== null}
		bind:this={sheet}
		role="dialog"
		aria-modal="true"
		aria-label={label}
		tabindex="-1"
		style:transform={pulled ? `translateY(${pulled}px)` : undefined}
	>
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div class="grab" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}>
			<span class="bar"></span>
			<button class="close" aria-label="Close" onclick={onclose}>
				<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
					<path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
				</svg>
			</button>
		</div>
		<div class="body">
			{@render children()}
		</div>
		{#if footer}
			<div class="foot">{@render footer()}</div>
		{/if}
	</div>
</div>

<style>
	.layer {
		position: fixed;
		inset: 0;
		z-index: 70;
		display: flex;
		align-items: flex-end;
	}

	.backdrop {
		position: absolute;
		inset: 0;
		padding: 0;
		background: rgba(6, 5, 12, 0.68);
		cursor: default;
	}

	.sheet {
		position: relative;
		display: flex;
		flex-direction: column;
		width: 100%;
		max-height: 86vh;
		max-height: 86dvh;
		border: 1px solid var(--border-strong);
		border-bottom: none;
		border-radius: var(--radius-lg) var(--radius-lg) 0 0;
		background: var(--surface);
		box-shadow: 0 -12px 50px rgba(0, 0, 0, 0.55);
		transition: transform 0.18s ease-out;
	}

	.sheet:focus {
		outline: none;
	}

	.sheet.held {
		transition: none;
	}

	/* The whole top pulls, not just the bar in it. */
	.grab {
		position: relative;
		flex: none;
		display: flex;
		justify-content: center;
		height: 46px;
		padding-top: 9px;
		touch-action: none;
	}

	.bar {
		width: 38px;
		height: 4px;
		border-radius: 999px;
		background: var(--border-strong);
	}

	.close {
		position: absolute;
		top: 2px;
		right: 6px;
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		padding: 0;
		color: var(--text-dim);
	}

	.body {
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 0 16px calc(22px + env(safe-area-inset-bottom));
	}

	.foot {
		flex: none;
		padding: 10px 16px calc(12px + env(safe-area-inset-bottom));
		border-top: 1px solid var(--border);
	}

	@media (prefers-reduced-motion: no-preference) {
		.backdrop {
			animation: fade 0.16s ease;
		}

		.sheet {
			animation: rise 0.24s cubic-bezier(0.2, 0.8, 0.3, 1);
		}
	}

	@keyframes fade {
		from {
			opacity: 0;
		}
	}

	@keyframes rise {
		from {
			transform: translateY(60%);
		}
	}
</style>
