<script lang="ts">
	import { extensionTabs, installedExtensions } from '$lib/extensions';
	import { extensionSwitches } from '$lib/stores/extensions.svelte';
	import Checkbox from './Checkbox.svelte';

	/**
	 * Settings → Extensions' first tab: every extension in this build with what
	 * it does, what it is changing right now, and its switch — for everyone on
	 * this flock, the worker included. With none, how to add one.
	 */
	let { onopen }: { onopen: (tab: string) => void } = $props();

	const GUIDE = 'https://github.com/Chrotesque/flock/blob/master/EXTENSIONS.md';
	const tabs = $derived(extensionTabs());
	const tabOf = (id: string) => tabs.find((t) => t.modules.some((m) => m.id === id))?.label;
</script>

{#if installedExtensions.length === 0}
	<p class="hint">
		None in this build. An extension is a file in the <code>src/extensions/</code> folder of the flock
		you build yourself: it can add settings, pages, Dashboard buttons and popups, and run in the
		worker. <a href={GUIDE} target="_blank" rel="noreferrer">How to write one ↗</a>
	</p>
{:else}
	<p class="hint">
		A switch holds for everyone on this flock, and the worker follows it within seconds. Settings are
		kept while one is off. <a href={GUIDE} target="_blank" rel="noreferrer">How to write one ↗</a>
	</p>
	{#if extensionSwitches.error}
		<p class="hint bad">Could not save that switch — {extensionSwitches.error}</p>
	{/if}
	<ul>
		{#each installedExtensions as ext (ext.id)}
			{@const on = extensionSwitches.isOn(ext.id)}
			{@const tab = tabOf(ext.id)}
			<li class:off={!on}>
				<Checkbox
					checked={on}
					disabled={extensionSwitches.off === null}
					ariaLabel="{ext.title} on"
					onchange={(next) => void extensionSwitches.setOn(ext.id, ext.title, next)}
				/>
				<div class="what">
					<strong>{ext.title}</strong>
					{#if ext.description}<p>{ext.description}</p>{/if}
					{#if on}
						{#each ext.active?.() ?? [] as line (line)}<p class="now">{line}</p>{/each}
					{/if}
				</div>
				{#if tab}
					<button class="btn sm" onclick={() => onopen(tab)}>Settings</button>
				{/if}
			</li>
		{/each}
	</ul>
{/if}

<style>
	.hint {
		margin: 0 0 16px;
		max-width: 78ch;
		font-size: 12.5px;
		line-height: 1.55;
		color: var(--text-dim);
	}

	.hint a {
		color: var(--pink-soft);
	}

	.hint.bad {
		color: var(--danger);
	}

	code {
		font-family: var(--mono);
		font-size: 11.5px;
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		display: flex;
		align-items: flex-start;
		gap: 13px;
		padding: 13px 0;
		border-top: 1px solid var(--border);
	}

	.what {
		flex: 1;
		min-width: 0;
	}

	strong {
		font-size: 13.5px;
		font-weight: 620;
	}

	li p {
		margin: 3px 0 0;
		max-width: 78ch;
		font-size: 12.5px;
		line-height: 1.5;
		color: var(--text-dim);
	}

	li .now {
		font-size: 11.5px;
		color: var(--purple);
	}

	li.off strong {
		color: var(--text-dim);
	}

	li.off p {
		color: var(--text-faint);
	}
</style>
