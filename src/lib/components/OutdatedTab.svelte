<script lang="ts">
	import { ago } from '$lib/dashboard';
	import { phone } from '$lib/stores/phone.svelte';

	/**
	 * Hangs from the window's top edge while a page shows what it read on the
	 * last visit (pagecache.ts), and stays there while the page scrolls: how old
	 * it is, and whether the fresh read is under way or failed.
	 */
	let {
		what,
		readAt,
		now,
		updating
	}: {
		/** What is old: "Numbers", "Schedule". */
		what: string;
		/** When it was read, in ms. */
		readAt: number;
		now: number;
		updating: boolean;
	} = $props();

	const age = $derived(ago(now - readAt));
</script>

<p class="outdated" class:failed={!updating} role="status" title="Read {new Date(readAt).toLocaleString()}">
	<i aria-hidden="true"></i>
	{#if phone.current}{age} old{:else}{what} from {age} ago · {updating ? 'updating…' : 'could not update'}{/if}
</p>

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

	@media (prefers-reduced-motion: no-preference) {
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
