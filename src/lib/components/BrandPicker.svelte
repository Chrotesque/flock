<script lang="ts">
	import { tick } from 'svelte';
	import { page } from '$app/state';
	import { brands } from '$lib/stores/brands.svelte';
	import { pickedWords, toggledBrands } from '$lib/brands';

	/**
	 * Which brand the page shows (v0.27.4, the user's design): one menu in the
	 * sidebar in place of the buttons each page had. Where a page can show
	 * several together, every brand has a tick box and the menu says so and
	 * stays open; everywhere else it is an ordinary menu. What a page allows
	 * is its own call (`brands.enter`), as is what it had in view last.
	 * On a phone the Dashboard and the Calendar draw it themselves (`compact`). While To finish is
	 * open it shows and sets that list's brands instead (`brands.borrowed`).
	 */
	let {
		up = false,
		compact = false,
		right = false
	}: {
		/** Opens upwards: it sits low in the sidebar. */
		up?: boolean;
		compact?: boolean;
		/** Its menu lines up with the button's right edge: it sits at the right of a bar. */
		right?: boolean;
	} = $props();

	let open = $state(false);
	let root = $state<HTMLElement | null>(null);
	let trigger = $state<HTMLButtonElement | null>(null);

	const borrowed = $derived(brands.borrowed);
	/** Told apart from `borrowed`, which is new with every tick. */
	const lent = $derived(borrowed !== null);
	const many = $derived(borrowed !== null || brands.mode === 'many');
	const none = $derived(borrowed === null && brands.mode === 'none');
	const picked = $derived(borrowed ? borrowed.picked : brands.picked);
	const all = $derived(picked.length === brands.list.length);
	const words = $derived(
		none
			? 'Every brand'
			: pickedWords(
					picked.map((id) => brands.byId(id)?.name ?? ''),
					brands.list.length
				) || 'No brand'
	);

	// Another page, or a panel over it, may allow something else: start it closed.
	$effect(() => {
		void lent;
		void page.url.pathname;
		void page.url.search;
		open = false;
	});

	async function toggleMenu() {
		open = !open;
		if (!open) return;
		await tick();
		root?.querySelector<HTMLElement>('.menu button:not(:disabled)')?.focus({ preventScroll: true });
	}

	function close(refocus = false) {
		open = false;
		if (refocus) trigger?.focus();
	}

	function only(id: string) {
		if (borrowed) borrowed.set([id]);
		else brands.select(id);
		close(true);
	}

	function toggle(id: string) {
		if (borrowed) borrowed.set(toggledBrands(picked, brands.ordered.map((b) => b.id), id));
		else brands.toggle(id);
	}

	function every() {
		if (borrowed) borrowed.set('all');
		else brands.selectAll();
	}

	function onDown(event: PointerEvent) {
		const target = event.target as HTMLElement;
		// A popup opened from a brand's row (BrandPage `tools`) belongs to the menu.
		if (open && !root?.contains(target) && !target.closest('[data-brand-popup]')) close();
	}

	function onKey(event: KeyboardEvent) {
		if (!open) return;
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			close(true);
		} else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			const all = [...(root?.querySelectorAll<HTMLElement>('.menu .name:not(:disabled), .menu .every') ?? [])];
			const at = all.indexOf(document.activeElement as HTMLElement);
			event.preventDefault();
			all[(at + (event.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
		}
	}
</script>

<svelte:window onpointerdowncapture={onDown} />

{#if brands.multiple}
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="picker" class:up class:compact class:right bind:this={root} onkeydown={onKey}>
		<button
			class="trigger"
			class:open
			bind:this={trigger}
			disabled={none}
			aria-expanded={open}
			aria-label="Brand in view: {words}"
			title={none ? 'This page is not split by brand' : words}
			onclick={toggleMenu}
		>
			<span class="tag">Brand</span>
			<span class="words">{words}</span>
			{#if !none}
				<svg viewBox="0 0 16 16" width="13" height="13" fill="none" aria-hidden="true">
					<path
						d={open !== up ? 'M4 10l4-4 4 4' : 'M4 6l4 4 4-4'}
						stroke="currentColor"
						stroke-width="1.8"
						stroke-linecap="round"
						stroke-linejoin="round"
					/>
				</svg>
			{/if}
		</button>
		{#if open && !none}
			<div class="menu" role="group" aria-label="Brand in view">
				{#if many}
					<p class="how"><strong>Tick as many as you like</strong>, or press a name for just that one.</p>
				{/if}
				{#each brands.ordered as brand (brand.id)}
					{@const on = picked.includes(brand.id)}
					{@const why = borrowed ? '' : brands.locked(brand.id)}
					<div class="row" class:on>
						{#if many}
							<button
								class="box"
								class:on
								role="checkbox"
								aria-checked={on}
								aria-label={brand.name}
								title={on ? (picked.length > 1 ? `Take ${brand.name} out` : 'One brand stays ticked') : `Add ${brand.name}`}
								onclick={() => toggle(brand.id)}
							>
								<span
									>{#if on}<svg viewBox="0 0 16 16" width="12" height="12" fill="none" aria-hidden="true"
											><path d="M3.5 8.5 6.5 11.5 12.5 4.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" /></svg
										>{/if}</span
								>
							</button>
						{/if}
						<button
							class="name"
							aria-pressed={many ? undefined : on}
							disabled={Boolean(why)}
							title={why || (many ? `Only ${brand.name}` : brand.name)}
							onclick={() => only(brand.id)}>{brand.name}</button
						>
						{#if !borrowed}{@render brands.tools?.(brand)}{/if}
					</div>
				{/each}
				{#if many}
					<button class="every" disabled={all} onclick={every}>All brands</button>
				{/if}
			</div>
		{/if}
	</div>
{/if}

<style>
	.picker {
		position: relative;
		min-width: 0;
		z-index: 30;
	}

	.trigger {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		height: 38px;
		padding: 0 11px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--text);
		text-align: left;
		transition: border-color 0.14s;
	}

	.trigger:hover:not(:disabled),
	.trigger.open {
		border-color: var(--pink);
	}

	.trigger:disabled {
		opacity: 1;
		border-color: var(--border);
		background: none;
		color: var(--text-faint);
		cursor: default;
	}

	.tag {
		flex: none;
		font-size: 11px;
		color: var(--text-faint);
	}

	/* Beside the arrow, away from the tag. */
	.words {
		flex: 1;
		min-width: 0;
		text-align: right;
		font-size: 13px;
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.trigger:disabled .words {
		font-weight: 500;
	}

	.trigger svg {
		flex: none;
		color: var(--text-dim);
	}

	.menu {
		position: absolute;
		top: calc(100% + 6px);
		left: 0;
		right: 0;
		display: grid;
		gap: 2px;
		padding: 6px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface-2);
		box-shadow: var(--shadow);
	}

	.up .menu {
		top: auto;
		bottom: calc(100% + 6px);
	}

	.how {
		margin: 3px 6px 6px;
		font-size: 11px;
		line-height: 1.4;
		color: var(--text-dim);
	}

	.how strong {
		font-weight: 650;
		color: var(--text);
	}

	.row {
		display: flex;
		align-items: center;
		border-radius: 7px;
	}

	.row:hover {
		background: var(--surface-3, rgba(255, 255, 255, 0.05));
	}

	.row.on {
		background: var(--accent-grad-soft);
	}

	.box {
		flex: none;
		display: grid;
		place-items: center;
		width: 32px;
		height: 32px;
		padding: 0;
	}

	.box span {
		display: grid;
		place-items: center;
		width: 17px;
		height: 17px;
		border: 1.5px solid var(--text-faint);
		border-radius: 5px;
		color: #fff;
	}

	.box:hover span {
		border-color: var(--pink);
	}

	.box.on span {
		border-color: transparent;
		background: var(--accent-grad);
	}

	.name {
		flex: 1;
		min-width: 0;
		height: 32px;
		padding: 0 9px;
		font-size: 13px;
		text-align: left;
		color: var(--text-dim);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.box + .name {
		padding-left: 2px;
	}

	.row.on .name,
	.name:hover:not(:disabled) {
		color: var(--text);
	}

	.every {
		margin-top: 4px;
		padding: 7px 9px 5px;
		border-top: 1px solid var(--border);
		font-size: 12px;
		text-align: left;
		color: var(--pink-soft);
	}

	.every:disabled {
		color: var(--text-faint);
	}

	/* In a bar rather than the rail: as wide as its words, up to a point. */
	.compact .trigger {
		width: auto;
		max-width: 46vw;
	}

	.compact .tag {
		display: none;
	}

	.compact .menu {
		right: auto;
		width: 240px;
	}

	@media (max-width: 860px) {
		.trigger {
			width: auto;
			max-width: 220px;
		}

		.menu,
		.up .menu {
			top: calc(100% + 6px);
			bottom: auto;
			right: auto;
			width: 240px;
		}

		.compact.right .menu {
			left: auto;
			right: 0;
		}
	}
</style>
