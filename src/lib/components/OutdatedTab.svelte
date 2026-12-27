<script lang="ts">
	import { untrack } from 'svelte';
	import { ago } from '$lib/dashboard';
	import { phone } from '$lib/stores/phone.svelte';

	/**
	 * Hangs from the window's top edge while a page shows what it read on the
	 * last visit (pagecache.ts), and stays there while the page scrolls: how old
	 * it is, and whether the fresh read is under way or failed. Once it is in,
	 * the tab says so in green for a moment and slides out of sight.
	 */
	let {
		old,
		what,
		readAt,
		now,
		updating
	}: {
		/** What is on screen is old. */
		old: boolean;
		/** What is old: "Numbers", "Schedule". */
		what: string;
		/** When it was read, in ms. */
		readAt: number;
		now: number;
		updating: boolean;
	} = $props();

	const age = $derived(ago(now - readAt));

	const DONE_MS = 1500;
	/** The slide's own time, as in the style below. */
	const SLIDE_MS = 350;
	let phase = $state<'' | 'old' | 'done' | 'leaving'>('');

	$effect(() => {
		if (old) {
			phase = 'old';
			return;
		}
		if (untrack(() => phase) === '') return;
		phase = 'done';
		const timers = [
			setTimeout(() => (phase = 'leaving'), DONE_MS),
			setTimeout(() => (phase = ''), DONE_MS + SLIDE_MS)
		];
		return () => timers.forEach(clearTimeout);
	});
</script>

{#if old}
	<p class="outdated" class:failed={!updating} role="status" title="Read {new Date(readAt).toLocaleString()}">
		<i aria-hidden="true"></i>
		{#if phone.current}{age} old{:else}{what} from {age} ago · {updating ? 'updating…' : 'could not update'}{/if}
	</p>
{:else if phase}
	<p class="outdated done" class:leaving={phase === 'leaving'} role="status">
		Successfully updated
		<svg viewBox="0 0 16 16" width="13" height="13" fill="none" aria-hidden="true">
			<path d="M3 8.5l3.4 3.4L13 4.8" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
		</svg>
	</p>
{/if}

<style>
	.outdated {
		position: fixed;
		top: 0;
		/* The middle of what is right of the rail. */
		left: calc(50% + var(--nav-w) / 2);
		z-index: 60;
		transform: translateX(-50%);
		display: inline-flex;
		align-items: center;
		gap: 8px;
		margin: 0;
		padding: 4px 16px 5px;
		border: 1px solid color-mix(in srgb, var(--warn) 45%, var(--bg-elev));
		border-top: none;
		border-radius: 0 0 10px 10px;
		background: color-mix(in srgb, var(--warn) 14%, var(--bg-elev));
		font-size: 12px;
		line-height: 1.4;
		white-space: nowrap;
		color: var(--warn);
	}

	/* The rail lies across the top there. */
	@media (max-width: 860px) {
		.outdated {
			left: 50%;
		}
	}

	i {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: currentColor;
	}

	.failed {
		border-color: color-mix(in srgb, var(--danger) 45%, var(--bg-elev));
		background: color-mix(in srgb, var(--danger) 14%, var(--bg-elev));
		color: var(--danger);
	}

	.done {
		border-color: color-mix(in srgb, var(--ok) 45%, var(--bg-elev));
		background: color-mix(in srgb, var(--ok) 14%, var(--bg-elev));
		color: var(--ok);
	}

	.leaving {
		transform: translate(-50%, -110%);
	}

	@media (prefers-reduced-motion: no-preference) {
		.done {
			transition: transform 0.35s ease-in;
		}

		.outdated:not(.failed) i {
			animation: waiting 1.2s ease-in-out infinite;
		}
	}

	@keyframes waiting {
		50% {
			opacity: 0.25;
		}
	}
</style>
