<script lang="ts">
	import { extensionTabs, installedExtensions } from '$lib/extensions';
	import { extensionSwitches } from '$lib/stores/extensions.svelte';
	import Checkbox from './Checkbox.svelte';

	/**
	 * Settings → Extensions' first tab: every extension in this build with what
	 * it does, what it is changing right now, and its switches — whether this
	 * profile shows it and, for one that also works in the worker, whether that
	 * runs, for everyone on this flock. With none, how to add one.
	 */
	let { onopen }: { onopen: (tab: string) => void } = $props();

	const GUIDE = 'https://github.com/Chrotesque/flock/blob/master/EXTENSIONS.md';
	const tabs = $derived(extensionTabs());
	let error = $state('');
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
		<em>Show for me</em> is your profile's own. Some extensions also work in the background, once for
		everyone on this flock: that has its own switch, which the worker follows within seconds. Settings
		are kept while one is off. <a href={GUIDE} target="_blank" rel="noreferrer">How to write one ↗</a>
	</p>
	{#if error}
		<p class="hint bad">Could not save that switch — {error}</p>
	{/if}
	<ul>
		{#each installedExtensions as ext (ext.id)}
			{@const on = extensionSwitches.shown.isOn(ext.id)}
			{@const tab = tabOf(ext.id)}
			<li class:off={!on}>
				<div class="what">
					<strong>{ext.title}</strong>
					{#if ext.description}<p>{ext.description}</p>{/if}
					{#if on && (!ext.background || extensionSwitches.background.isOn(ext.id))}
						{#each ext.active?.() ?? [] as line (line)}<p class="now">{line}</p>{/each}
					{/if}
				</div>
				<div class="switches">
					<Checkbox
						checked={on}
						disabled={extensionSwitches.shown.off === null}
						label="Show for me"
						ariaLabel="{ext.title}: show for me"
						onchange={async (next) => (error = await extensionSwitches.shown.setOn(ext.id, ext.title, next))}
					/>
					{#if ext.background}
						<div>
							<Checkbox
								checked={extensionSwitches.background.isOn(ext.id)}
								disabled={extensionSwitches.background.off === null}
								label="Runs in the background"
								ariaLabel="{ext.title}: runs in the background, for everyone"
								onchange={async (next) => (error = await extensionSwitches.background.setOn(ext.id, ext.title, next))}
							/>
							<p class="does">For everyone: {ext.background.charAt(0).toLowerCase() + ext.background.slice(1)}</p>
						</div>
					{/if}
				</div>
				<div class="open">
					{#if tab}<button class="btn sm" onclick={() => onopen(tab)}>Settings</button>{/if}
				</div>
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

	.switches {
		display: grid;
		gap: 8px;
		flex: none;
		width: 270px;
	}

	li .does {
		margin: 1px 0 0 27px;
		font-size: 11.5px;
	}

	.open {
		flex: none;
		width: 90px;
		text-align: right;
	}

	@media (max-width: 1000px) {
		li {
			flex-wrap: wrap;
		}

		.what {
			flex-basis: 100%;
		}
	}

	li.off strong {
		color: var(--text-dim);
	}

	li.off .what p {
		color: var(--text-faint);
	}
</style>
