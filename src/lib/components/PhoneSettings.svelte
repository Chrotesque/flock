<script lang="ts">
	import { extensionPhoneSettings, type InstalledExtension } from '$lib/extensions';
	import { appUpdate } from '$lib/stores/appupdate.svelte';
	import { extensionSwitches } from '$lib/stores/extensions.svelte';
	import { updateReload } from '$lib/stores/updatereload.svelte';
	import { users } from '$lib/stores/users.svelte';
	import { VERSION } from '$lib/version';
	import SwitchRow from './SwitchRow.svelte';

	/**
	 * Settings on a phone: only what is worth reaching from there. A newer
	 * flock, the extensions' switches that stop something going wrong
	 * (extensions.ts `PhoneSettings`), and which profile this browser is on.
	 * An address naming a section still opens the wide page (settings/+page.svelte).
	 */
	const extensions = $derived(extensionPhoneSettings());
	const RELOAD_ICON = 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4';

	let failed = $state<Record<string, string>>({});
	let switchError = $state('');

	async function setBackground(ext: InstalledExtension, on: boolean) {
		failed[ext.id] = await extensionSwitches.background.setOn(ext.id, ext.title, on);
	}

	async function use(line: (typeof users.lines)[number]) {
		if (line.you) return;
		switchError = '';
		try {
			await users.use(line.user);
		} catch (err) {
			switchError = err instanceof Error ? err.message : String(err);
		}
	}
</script>

<header>
	<h1>Settings</h1>
	<span class="ver">v{VERSION}</span>
</header>

{#if appUpdate.available}
	<button class="update" aria-disabled={appUpdate.uploading} onclick={() => updateReload.press()}>
		<svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
			<path d={RELOAD_ICON} stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
		</svg>
		<span>
			<strong>Update available!</strong>
			{appUpdate.uploading ? 'Reload once the upload is done' : updateReload.armed ? 'Again to reload: the draft is lost' : 'Tap to reload'}
		</span>
	</button>
{/if}

{#each extensions as ext (ext.id)}
	{@const Part = ext.PhoneSettings}
	{@const running = !ext.background || extensionSwitches.background.isOn(ext.id)}
	<section>
		<h2>{ext.title}</h2>
		{#if ext.background}
			<SwitchRow
				label="Runs in the background"
				sub={running ? 'For every brand. Off stops all of it within about a minute.' : 'Stopped for every brand and every profile.'}
				checked={running}
				disabled={extensionSwitches.background.off === null}
				onchange={(on) => void setBackground(ext, on)}
			/>
			{#if failed[ext.id]}<p class="bad" role="alert">Not saved: {failed[ext.id]}</p>{/if}
		{/if}
		<div class="part" class:stopped={!running}><Part /></div>
	</section>
{/each}

<section>
	<h2>Profile on this phone</h2>
	{#if users.error}
		<p class="bad">Could not read the profiles: {users.error}</p>
	{/if}
	<ul>
		{#each users.lines as line (line.user.id)}
			<li>
				<button aria-pressed={line.you} onclick={() => void use(line)}>
					{line.user.name}
					{#if line.you}
						<svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
							<path d="m5 12.5 4.5 4.5L19 7.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
						</svg>
					{/if}
				</button>
			</li>
		{/each}
	</ul>
	{#if switchError}<p class="bad" role="alert">{switchError}</p>{/if}
</section>

<p class="rest">Everything else is in Settings on a wider screen.</p>

<style>
	header {
		display: flex;
		align-items: baseline;
		gap: 10px;
		margin-bottom: 18px;
	}

	h1 {
		font-size: 22px;
	}

	.ver {
		font-family: var(--mono);
		font-size: 12px;
		color: var(--text-dim);
	}

	.update {
		display: flex;
		align-items: center;
		gap: 13px;
		width: 100%;
		min-height: 60px;
		margin-bottom: 14px;
		padding: 8px 16px;
		border: 1px solid var(--pink);
		border-radius: var(--radius);
		background: var(--accent-grad-soft);
		text-align: left;
		font-size: 13px;
		line-height: 1.4;
		color: var(--text-dim);
	}

	.update svg {
		flex: none;
		color: var(--pink-soft);
	}

	.update strong {
		display: block;
		font-size: 15px;
		color: var(--text);
	}

	section {
		margin-bottom: 14px;
		padding: 14px 16px 8px;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
	}

	h2 {
		margin-bottom: 4px;
		font-size: 13px;
		font-weight: 600;
		letter-spacing: 0;
		color: var(--text-dim);
	}

	/* Kept as they are, but nothing acts on them. */
	.stopped {
		opacity: 0.5;
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li + li {
		border-top: 1px solid var(--border);
	}

	li button {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		width: 100%;
		min-height: 48px;
		padding: 0;
		text-align: left;
		font-size: 15px;
		color: var(--text-dim);
	}

	li button[aria-pressed='true'] {
		font-weight: 600;
		color: var(--text);
	}

	li svg {
		color: var(--pink);
	}

	p {
		margin: 0;
	}

	.bad {
		padding: 4px 0 8px;
		font-size: 13px;
		color: var(--danger);
	}

	.rest {
		padding: 4px 2px 0;
		font-size: 12.5px;
		color: var(--text-dim);
	}
</style>
