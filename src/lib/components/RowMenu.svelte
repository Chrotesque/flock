<script lang="ts" module>
	export interface MenuItem {
		/** The header it stands under. */
		group: string;
		label: string;
		title?: string;
		/** Asks first: the line says each of these in turn, two seconds at most, and the press on the last does it. */
		confirm?: string[];
		/** Opens these under the line instead; pressing one does it. */
		choices?: { label: string; /** Read out in place of the label. */ words?: string; title?: string; act: () => void }[];
		act: () => void;
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import { portal } from '$lib/portal';
	import BottomSheet from './BottomSheet.svelte';

	/**
	 * A Dashboard row's right-click menu: only what can be used on this video
	 * right now, under a header per group. Outside Edit mode that is what
	 * extensions add; the Dashboard pulses its Edit button meanwhile, and
	 * turning it on brings the rest into the open menu. Closes on a press
	 * elsewhere (the Edit button aside), Esc or a scroll. On a phone, where
	 * holding a row opens it, it is a `sheet` from the bottom edge instead.
	 */

	let {
		title,
		items,
		x,
		y,
		sheet = false,
		close
	}: { title: string; items: MenuItem[]; x: number; y: number; sheet?: boolean; close: () => void } = $props();

	const groups = $derived(
		[...new Set(items.map((item) => item.group))].map((name) => ({ name, items: items.filter((item) => item.group === name) }))
	);
	const keyOf = (item: MenuItem) => `${item.group}/${item.label}`;

	/** The line asking, and how many times it was pressed. */
	let asked = $state({ key: '', times: 0 });
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timesOf = (item: MenuItem) => (asked.key === keyOf(item) ? asked.times : 0);
	/** The line whose choices are open. */
	let opened = $state('');

	function press(item: MenuItem) {
		if (item.choices) {
			opened = opened === keyOf(item) ? '' : keyOf(item);
			return;
		}
		clearTimeout(timer);
		const times = timesOf(item);
		if (times < (item.confirm?.length ?? 0)) {
			asked = { key: keyOf(item), times: times + 1 };
			timer = setTimeout(() => (asked = { key: '', times: 0 }), 2000);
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
		// The sheet closes itself.
		if (sheet) return () => clearTimeout(timer);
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
				const usable = [...(node?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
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

{#snippet groupList()}
	{#each groups as group (group.name)}
		<div class="group" role="group" aria-label={group.name}>
			<p class="head" aria-hidden="true">{group.name}</p>
			{#each group.items as item (item.label)}
				<button
					role="menuitem"
					title={item.title}
					class:sure={timesOf(item) > 0}
					class:opened={opened === keyOf(item)}
					aria-expanded={item.choices ? opened === keyOf(item) : undefined}
					onclick={() => press(item)}>{timesOf(item) > 0 ? item.confirm![timesOf(item) - 1] : item.label}</button
				>
				{#if item.choices && opened === keyOf(item)}
					<div class="choices" role="group" aria-label={item.label} style:--n={item.choices.length}>
						{#each item.choices as choice (choice.label)}
							<button
								role="menuitem"
								title={choice.title}
								aria-label={choice.words}
								onclick={() => {
									close();
									choice.act();
								}}>{choice.label}</button
							>
						{/each}
					</div>
				{/if}
			{/each}
		</div>
	{/each}
{/snippet}

{#if sheet}
	<BottomSheet label="“{title}”" onclose={close}>
		<div class="insheet" role="menu" tabindex="-1" aria-label="“{title}”">
			<p class="what">{title}</p>
			{@render groupList()}
		</div>
	</BottomSheet>
{:else}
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
		{@render groupList()}
	</div>
{/if}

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

	button:hover,
	button:focus-visible {
		background: var(--accent-grad-soft);
		outline: none;
	}

	button.opened {
		background: var(--accent-grad-soft);
	}

	.choices {
		display: grid;
		grid-template-columns: repeat(var(--n), 1fr);
		gap: 4px;
		padding: 4px 9px 6px 18px;
	}

	.choices button {
		padding: 5px 0;
		border: 1px solid var(--border-strong);
		font-size: 12px;
		text-align: center;
	}

	.choices button:hover,
	.choices button:focus-visible {
		border-color: var(--pink);
	}

	/* ---- on a phone ---- */

	.insheet {
		display: grid;
		gap: 4px;
		outline: none;
	}

	.insheet .what {
		padding: 0 4px 10px;
		font-size: 14px;
		white-space: normal;
	}

	.insheet .head {
		padding-inline: 4px;
		font-size: 12px;
	}

	.insheet button {
		min-height: 46px;
		padding: 10px 12px;
		font-size: 16px;
		touch-action: manipulation;
	}

	.insheet .choices {
		gap: 6px;
		padding: 4px 0 8px;
	}

	.insheet .choices button {
		padding: 0;
		font-size: 14px;
	}

	button.sure,
	button.sure:hover {
		background: var(--pink);
		color: #fff;
	}
</style>
