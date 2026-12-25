<script lang="ts">
	import type { InstalledExtension } from '$lib/extensions';
	import { extensionSwitches } from '$lib/stores/extensions.svelte';
	import Checkbox from './Checkbox.svelte';

	/**
	 * Last on an extension's own tab: whether its part in the worker runs, for
	 * everyone on this flock. There rather than beside "Show for me" in the
	 * list, so nobody turns it off by accident (the user's call, 0.27.4).
	 */
	let { ext }: { ext: InstalledExtension } = $props();
	let error = $state('');
</script>

{#if ext.background}
	<div class="everyone">
		<p class="head">For everyone</p>
		<Checkbox
			checked={extensionSwitches.background.isOn(ext.id)}
			disabled={extensionSwitches.background.off === null}
			label="Runs in the background"
			ariaLabel="{ext.title}: runs in the background, for everyone"
			onchange={async (next) => (error = await extensionSwitches.background.setOn(ext.id, ext.title, next))}
		/>
		<p class="does">
			{ext.background}, on the worker, whoever shows the extension. Turning it off stops that for every profile.
		</p>
		{#if error}<p class="does bad">Could not save that switch — {error}</p>{/if}
	</div>
{/if}

<style>
	.everyone {
		margin-top: 28px;
		padding-top: 16px;
		border-top: 1px solid var(--border);
	}

	p {
		margin: 0;
	}

	.head {
		margin-bottom: 9px;
		font-size: 11px;
		font-weight: 650;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--text-faint);
	}

	.does {
		margin: 4px 0 0 27px;
		font-size: 12px;
		line-height: 1.5;
		color: var(--text-dim);
	}

	.bad {
		color: var(--danger);
	}
</style>
