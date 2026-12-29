<script lang="ts">
	import { onMount } from 'svelte';
	import { PLATFORMS } from '$lib/platforms';
	import type { StatPlatform } from '$lib/releases';
	import PlatformIcon from './PlatformIcon.svelte';

	/**
	 * What a column of the Dashboard's list sorts by, opened by its header:
	 * every platform together, or one platform's own number. The choice in
	 * effect carries its arrow, and picking it again turns the order round.
	 */
	let {
		label,
		platforms,
		current,
		reversed,
		words,
		anchor,
		pick,
		close
	}: {
		label: string;
		platforms: StatPlatform[];
		/** null is All; undefined when the list is sorted by another column. */
		current: StatPlatform | null | undefined;
		reversed: boolean;
		/** What a press on a choice gives: "most first". */
		words: (choice: StatPlatform | null) => string;
		/** The header pressed: the menu hangs under it. */
		anchor: HTMLElement;
		pick: (choice: StatPlatform | null) => void;
		close: () => void;
	} = $props();

	const WIDTH = 164;
	const box = $derived(anchor.getBoundingClientRect());
	const left = $derived(Math.max(8, Math.min(box.right - WIDTH, innerWidth - WIDTH - 8)));
	const choices = $derived<(StatPlatform | null)[]>([null, ...platforms]);

	let menu = $state<HTMLElement | null>(null);
	const items = () => [...(menu?.querySelectorAll<HTMLButtonElement>('button') ?? [])];

	onMount(() => {
		const list = items();
		(list.find((b) => b.getAttribute('aria-checked') === 'true') ?? list[0])?.focus({ preventScroll: true });
		// It hangs on the header, which moves with the page.
		addEventListener('scroll', close, { capture: true, passive: true });
		addEventListener('resize', close);
		return () => {
			removeEventListener('scroll', close, { capture: true });
			removeEventListener('resize', close);
		};
	});

	function onkeydown(event: KeyboardEvent) {
		if (event.key === 'Escape' || event.key === 'Tab') {
			if (event.key === 'Escape') event.preventDefault();
			event.stopPropagation();
			anchor.focus({ preventScroll: true });
			close();
			return;
		}
		const list = items();
		const at = list.indexOf(document.activeElement as HTMLButtonElement);
		const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: list.length - 1 }[event.key];
		if (to === undefined) return;
		event.preventDefault();
		list[(to + list.length) % list.length]?.focus();
	}
</script>

<div
	class="sortmenu"
	role="menu"
	tabindex="-1"
	aria-label="Sort by {label.toLowerCase()}"
	bind:this={menu}
	style:top="{box.bottom + 6}px"
	style:left="{left}px"
	style:width="{WIDTH}px"
	{onkeydown}
>
	{#each choices as choice (choice)}
		{@const on = choice === current}
		<button role="menuitemradio" aria-checked={on} class:on title={words(choice)} onclick={() => pick(choice)}>
			<span class="mark">{#if choice}<PlatformIcon platform={choice} size={14} />{/if}</span>
			<span class="name">{choice ? PLATFORMS[choice].label : 'All'}</span>
			{#if on}<span class="dir" aria-hidden="true">{reversed ? '↑' : '↓'}</span>{/if}
		</button>
	{/each}
</div>

<style>
	.sortmenu {
		position: fixed;
		z-index: 90;
		display: grid;
		gap: 2px;
		padding: 6px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface-3);
		box-shadow: var(--shadow);
		outline: none;
	}

	button {
		display: flex;
		align-items: center;
		gap: 9px;
		padding: 7px 9px;
		border: 0;
		border-radius: 6px;
		background: none;
		color: var(--text-dim);
		font: inherit;
		font-size: 13px;
		text-align: left;
		cursor: pointer;
	}

	button.on {
		color: var(--text);
		font-weight: 600;
	}

	button:hover,
	button:focus-visible {
		background: var(--accent-grad-soft);
		color: var(--text);
		outline: none;
	}

	.mark {
		display: grid;
		place-items: center;
		width: 14px;
		height: 14px;
	}

	.name {
		flex: 1;
	}

	.dir {
		color: var(--pink-soft);
	}
</style>
