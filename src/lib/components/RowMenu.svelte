<script lang="ts">
	import { onMount } from 'svelte';
	import { portal } from '$lib/portal';

	/**
	 * A Dashboard row's right-click menu: rename, hide, comment, and what
	 * extensions add, under a header per group (entries of one come together). Outside Edit mode every line but theirs (`always`) is
	 * there but greyed, with a note; the Dashboard pulses
	 * its Edit button meanwhile, and turning it on wakes the open menu.
	 * Closes on a press elsewhere (the Edit button aside), Esc or a scroll.
	 */
	interface Item {
		/** The header it stands under. */
		group: string;
		label: string;
		/** Why it cannot be used on this video, '' when it can. */
		off?: string;
		title?: string;
		/** Usable outside Edit mode too. */
		always?: boolean;
		/** Asks first: the line says this until a second press, within two seconds. */
		confirm?: string;
		act: () => void;
	}

	let {
		title,
		items,
		editing,
		x,
		y,
		close
	}: { title: string; items: Item[]; editing: boolean; x: number; y: number; close: () => void } = $props();

	const groups = $derived(
		[...new Set(items.map((item) => item.group))].map((name) => ({ name, items: items.filter((item) => item.group === name) }))
	);
	const keyOf = (item: Item) => `${item.group}/${item.label}`;

	let sure = $state('');
	let timer: ReturnType<typeof setTimeout> | undefined;
	function press(item: Item) {
		clearTimeout(timer);
		if (item.confirm && sure !== keyOf(item)) {
			sure = keyOf(item);
			timer = setTimeout(() => (sure = ''), 2000);
			return;
		}
		close();
		item.act();
	}

	let node = $state<HTMLElement | null>(null);
	let width = $state(0);
	let height = $state(0);
	const left = $derived(Math.max(8, Math.min(x, window.innerWidth - width - 8)));
	const top = $derived(Math.max(8, Math.min(y, window.innerHeight - height - 8)));

	onMount(() => {
		const back = document.activeElement as HTMLElement | null;
		node?.focus({ preventScroll: true });
		const pressed = (event: PointerEvent) => {
			const target = event.target as HTMLElement;
			if (!node?.contains(target) && !target.closest('.btn.edit')) close();
		};
		const key = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				event.preventDefault();
				event.stopPropagation();
				close();
				back?.focus({ preventScroll: true });
			} else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				const usable = [...(node?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
				if (usable.length === 0) return;
				event.preventDefault();
				const at = usable.indexOf(document.activeElement as HTMLButtonElement);
				const step = event.key === 'ArrowDown' ? 1 : -1;
				usable[at < 0 ? (step > 0 ? 0 : usable.length - 1) : (at + step + usable.length) % usable.length].focus();
			}
		};
		window.addEventListener('pointerdown', pressed, true);
		window.addEventListener('keydown', key, true);
		window.addEventListener('scroll', close, true);
		window.addEventListener('resize', close);
		return () => {
			clearTimeout(timer);
			window.removeEventListener('pointerdown', pressed, true);
			window.removeEventListener('keydown', key, true);
			window.removeEventListener('scroll', close, true);
			window.removeEventListener('resize', close);
		};
	});
</script>

<div
	class="menu"
	role="menu"
	tabindex="-1"
	aria-label="“{title}”"
	use:portal
	bind:this={node}
	bind:offsetWidth={width}
	bind:offsetHeight={height}
	style:left="{left}px"
	style:top="{top}px"
>
	<p class="what">{title}</p>
	{#each groups as group (group.name)}
		<div class="group" role="group" aria-label={group.name}>
			<p class="head" aria-hidden="true">{group.name}</p>
			{#each group.items as item (item.label)}
				<button
					role="menuitem"
					disabled={!(editing || item.always) || Boolean(item.off)}
					title={editing || item.always ? item.off || item.title : ''}
					class:sure={sure === keyOf(item)}
					onclick={() => press(item)}>{sure === keyOf(item) ? item.confirm : item.label}</button
				>
			{/each}
		</div>
	{/each}
	{#if !editing}
		<p class="note">{items.some((item) => item.always) ? 'The rest needs Edit mode' : 'Edit mode is required'}: press the pulsing button twice.</p>
	{/if}
</div>

<style>
	.menu {
		position: fixed;
		z-index: 90;
		width: 236px;
		display: grid;
		gap: 2px;
		padding: 6px;
		border-radius: var(--radius);
		border: 1px solid var(--border-strong);
		background: var(--surface-3);
		box-shadow: var(--shadow);
		outline: none;
	}

	.what {
		margin: 0;
		padding: 4px 9px 7px;
		font-size: 12px;
		font-weight: 600;
		color: var(--text-dim);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.group {
		display: grid;
		gap: 1px;
		padding-top: 6px;
		border-top: 1px solid var(--border);
	}

	.group + .group {
		margin-top: 4px;
	}

	.head {
		margin: 0;
		padding: 2px 9px 3px;
		font-size: 11px;
		font-weight: 600;
		color: #b99cf5;
	}

	button {
		padding: 6px 9px 6px 18px;
		border: 0;
		border-radius: 6px;
		background: none;
		color: var(--text);
		font: inherit;
		font-size: 13px;
		text-align: left;
		cursor: pointer;
	}

	button:hover:not(:disabled),
	button:focus-visible {
		background: var(--accent-grad-soft);
		outline: none;
	}

	button.sure,
	button.sure:hover:not(:disabled) {
		background: var(--pink);
		color: #fff;
	}

	button:disabled {
		color: var(--text-faint);
		cursor: default;
	}

	.note {
		margin: 4px 0 0;
		padding: 7px 9px 4px;
		border-top: 1px solid var(--border);
		font-size: 11.5px;
		line-height: 1.4;
		color: var(--pink-soft);
	}
</style>
