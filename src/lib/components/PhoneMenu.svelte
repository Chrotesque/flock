<script lang="ts">
	import { brands } from '$lib/stores/brands.svelte';

	/**
	 * What the bar's Settings button opens on a phone: the brand every page
	 * shows there (stores/brands.svelte.ts), and the way to Settings. Only
	 * there with several brands (PhoneBar.svelte).
	 */
	let {
		href,
		icon,
		current,
		dot,
		onclose,
		onagain
	}: {
		/** Settings' address. */
		href: string;
		icon: string;
		/** The Settings page is open. */
		current: boolean;
		/** What waits there, or nothing. */
		dot?: string;
		onclose: () => void;
		/** Settings was pressed while it is open. */
		onagain: () => void;
	} = $props();

	let root = $state<HTMLElement | null>(null);
	$effect(() => root?.querySelector<HTMLElement>('[aria-checked=true]')?.focus({ preventScroll: true }));

	function pick(id: string) {
		brands.select(id);
		onclose();
	}
</script>

<svelte:window onkeydown={(event) => event.key === 'Escape' && onclose()} />

<!-- Takes the tap beside it, so nothing under it is pressed by accident. -->
<button class="beside" tabindex="-1" aria-label="Close" onclick={onclose}></button>

<div class="menu" id="phone-brand-menu" bind:this={root}>
	<p id="phone-brand">Brand</p>
	<div role="radiogroup" aria-labelledby="phone-brand">
		{#each brands.ordered as brand (brand.id)}
			{@const on = brand.id === brands.currentId}
			{@const why = brands.locked(brand.id)}
			<button class="brand" class:on role="radio" aria-checked={on} disabled={Boolean(why)} title={why || undefined} onclick={() => pick(brand.id)}>
				<span>{brand.name}</span>
				{#if on}
					<svg viewBox="0 0 24 24" width="19" height="19" fill="none" aria-hidden="true">
						<path d="m5 12.5 4.5 4.5L19 7.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
					</svg>
				{/if}
			</button>
		{/each}
	</div>
	<a
		{href}
		aria-current={current ? 'page' : undefined}
		aria-label={dot ? `Settings, ${dot}` : undefined}
		onclick={(event) => {
			onclose();
			if (new URL(href, location.href).href !== location.href) return;
			event.preventDefault();
			onagain();
		}}
	>
		Settings
		<span class="gear" class:dot={Boolean(dot)}>
			<svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
				<path d={icon} stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
			</svg>
		</span>
	</a>
</div>

<style>
	.beside {
		position: fixed;
		inset: 0 0 var(--phone-bar);
		z-index: 40;
		padding: 0;
		background: rgba(6, 5, 12, 0.45);
		cursor: default;
	}

	.menu {
		position: fixed;
		right: 8px;
		bottom: calc(var(--phone-bar) + 8px);
		z-index: 41;
		width: 160px;
		max-height: calc(100dvh - var(--phone-bar) - 24px);
		overflow-y: auto;
		padding: 6px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface-2);
		box-shadow: var(--shadow);
	}

	/* Its word between two dashed lines. */
	p {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 6px 4px 5px;
		font-size: 12px;
		color: var(--text-dim);
	}

	p::before,
	p::after {
		content: '';
		flex: 1;
		border-top: 1px dashed var(--border-strong);
	}

	/* As much room left of the name as the tick takes right of it, so it stands in the middle. */
	.brand {
		position: relative;
		display: block;
		width: 100%;
		min-height: 46px;
		padding: 0 27px;
		border-radius: var(--radius-sm);
		text-align: center;
		font-size: 15px;
		color: var(--text-dim);
	}

	.brand span {
		display: block;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.brand.on {
		background: var(--accent-grad-soft);
		font-weight: 600;
		color: var(--text);
	}

	.brand svg {
		position: absolute;
		top: calc(50% - 9.5px);
		right: 7px;
		color: var(--pink);
	}

	a {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 10px;
		min-height: 48px;
		margin-top: 6px;
		padding: 0 10px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-sm);
		text-decoration: none;
		font-size: 15px;
		font-weight: 600;
		color: var(--text);
	}

	.gear {
		position: relative;
		display: grid;
		color: var(--text-dim);
	}

	/* An update waits there, as on the bar. */
	.gear.dot::after {
		content: '';
		position: absolute;
		top: -2px;
		right: -3px;
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--pink);
	}
</style>
