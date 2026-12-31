<script lang="ts">
	import type { PhoneTab } from '$lib/stores/phone.svelte';

	/**
	 * A phone's navigation: a button per page along the bottom of the screen
	 * (+layout.svelte lists them). It is `--phone-bar` high (app.css), which
	 * whatever is pinned to the bottom of the screen adds to its own distance.
	 */
	let { tabs, onagain }: {
		tabs: PhoneTab[];
		/** The page already open was tapped. */
		onagain: () => void;
	} = $props();
</script>

{#snippet inside(tab: PhoneTab)}
	<span class="mark">
		{#if tab.logo}
			<svg viewBox={tab.logo.viewBox} width="22" height="22" aria-hidden="true">
				<path d={tab.logo.path} fill="currentColor" fill-rule="evenodd" />
			</svg>
		{:else}
			<svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true">
				<path d={tab.icon} stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
			</svg>
		{/if}
		{#if tab.dot}<span class="dot"></span>{/if}
	</span>
	<span class="name">{tab.label}</span>
{/snippet}

<nav aria-label="Pages">
	{#each tabs as tab (tab.label)}
		{#if tab.href}
			<a
				href={tab.href}
				class:active={tab.active}
				aria-current={tab.active ? 'page' : undefined}
				aria-label={tab.dot ? `${tab.label}, ${tab.dot}` : undefined}
				onclick={(event) => {
					if (new URL(tab.href ?? '', location.href).href !== location.href) return;
					event.preventDefault();
					onagain();
				}}
			>
				{@render inside(tab)}
			</a>
		{:else}
			<span class="off" role="link" aria-disabled="true">{@render inside(tab)}</span>
		{/if}
	{/each}
</nav>

<style>
	nav {
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: minmax(0, 1fr);
		height: var(--phone-bar);
		padding: 0 4px env(safe-area-inset-bottom);
		border-top: 1px solid var(--border);
		background: var(--bg-elev);
	}

	a,
	.off {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 3px;
		min-width: 0;
		text-decoration: none;
		color: var(--text-dim);
		-webkit-tap-highlight-color: transparent;
	}

	a:active {
		color: var(--text);
	}

	a.active {
		color: var(--pink-soft);
	}

	a:focus-visible {
		outline: 2px solid var(--pink);
		outline-offset: -3px;
		border-radius: var(--radius-sm);
	}

	/* Not there yet. */
	.off {
		color: var(--text-faint);
		opacity: 0.55;
	}

	.mark {
		position: relative;
		display: grid;
	}

	.dot {
		position: absolute;
		top: -2px;
		right: -5px;
		width: 9px;
		height: 9px;
		border: 1.5px solid var(--bg-elev);
		border-radius: 50%;
		background: var(--pink);
	}

	.name {
		max-width: 100%;
		overflow: hidden;
		font-size: 10px;
		font-weight: 560;
		line-height: 1.2;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
