<script lang="ts">
	import { tick } from 'svelte';
	import { portal } from '$lib/portal';
	import { brands } from '$lib/stores/brands.svelte';
	import { projects } from '$lib/stores/projects.svelte';
	import { draft } from '$lib/stores/draft.svelte';
	import { groupProjects, projectState } from '$lib/projects';
	import { folderName } from '$lib/folders';

	/**
	 * The sidebar's New projects: a line per brand with how many projects wait
	 * for it, and whether they are new, started or mixed. Hovering one opens
	 * its projects beside the rail at once, and they are opened from there. A
	 * click or Enter opens the popup too and moves into it, for the keyboard.
	 */
	let {
		armed,
		onopen
	}: {
		/** The project whose press has to be repeated (it would replace an upload). */
		armed: string | null;
		/** Opens a project; false when it wants a second press first. */
		onopen: (id: string) => boolean;
	} = $props();

	const STATE_WORDS = { new: 'New', started: 'Started', mixed: 'Mixed' } as const;
	/** How long the popup outlasts the pointer, so it can cross the gap to it. */
	const LEAVE_MS = 180;
	const EDGE = 8;

	let groups = $derived(groupProjects(projects.listed, brands.ordered));
	let openKey = $state<string | null>(null);
	let open = $derived(groups.find((g) => g.key === openKey) ?? null);

	let list = $state<HTMLElement>();
	let popup = $state<HTMLElement>();
	let place = $state({ left: 0, top: 0 });
	let timer: ReturnType<typeof setTimeout> | null = null;

	function wait(then: (() => void) | null) {
		if (timer) clearTimeout(timer);
		timer = then ? setTimeout(then, LEAVE_MS) : null;
	}

	function show(key: string) {
		wait(null);
		openKey = key;
	}

	function close() {
		wait(null);
		openKey = null;
	}

	/**
	 * Another brand's line under the pointer switches to it at once, unless
	 * the pointer is on its way right, into the open popup.
	 */
	function over(event: PointerEvent, key: string) {
		if (openKey === key) wait(null);
		else if (openKey && event.movementX > Math.abs(event.movementY) / 2) {
			if (!timer) wait(() => show(key));
		} else show(key);
	}

	const rowOf = (key: string) => list?.querySelector<HTMLElement>(`[data-group="${CSS.escape(key)}"]`);

	async function enter(key: string) {
		show(key);
		await tick();
		popup?.querySelector('button')?.focus();
	}

	function press(id: string) {
		if (onopen(id)) close();
	}

	function onkeydown(event: KeyboardEvent) {
		if (event.key !== 'Escape' || !openKey) return;
		event.stopPropagation();
		if (popup?.contains(document.activeElement)) rowOf(openKey)?.focus();
		close();
	}

	/** Focus gone to neither the lines nor the popup closes it. */
	function onfocusout(event: FocusEvent) {
		const to = event.relatedTarget as Node | null;
		if (to && !popup?.contains(to) && !list?.contains(to)) close();
	}

	// Beside the rail, level with its line, and kept on the screen. Placed
	// again when its projects change, since that changes its height.
	$effect(() => {
		if (!open || !popup) return;
		const row = rowOf(open.key)?.getBoundingClientRect();
		if (!row) return;
		const { offsetWidth, offsetHeight } = popup;
		place = {
			left: Math.max(EDGE, Math.min(row.right + 10, window.innerWidth - offsetWidth - EDGE)),
			top: Math.max(EDGE, Math.min(row.top - 9, window.innerHeight - offsetHeight - EDGE))
		};
	});

	$effect(() => () => wait(null));
</script>

<svelte:window onresize={close} />

<ul bind:this={list} class="brandlist" {onfocusout}>
	{#each groups as group (group.key)}
		<li>
			<button
				class="line"
				class:current={group.rows.some((row) => row.id === draft.project)}
				class:open={openKey === group.key}
				data-group={group.key}
				aria-haspopup="true"
				aria-expanded={openKey === group.key}
				onpointerenter={(event) => over(event, group.key)}
				onpointermove={(event) => openKey !== group.key && over(event, group.key)}
				onpointerleave={() => wait(close)}
				onclick={() => enter(group.key)}
				{onkeydown}
			>
				<span class="name">{group.name}</span>
				<span class="amount">({group.rows.length})</span>
				<span class="badge {group.state}">{STATE_WORDS[group.state]}</span>
			</button>
		</li>
	{/each}
</ul>

{#if open}
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<div
		use:portal
		bind:this={popup}
		class="popup"
		role="group"
		aria-label="{open.name}: ready to upload"
		style="left: {place.left}px; top: {place.top}px"
		onpointerenter={() => wait(null)}
		onpointerleave={() => wait(close)}
		{onfocusout}
		{onkeydown}
	>
		<p class="head">{open.name}</p>
		<ul class="scroll">
			{#each open.rows as row (row.id)}
				{@const state = projectState(row) === 'started' ? 'started' : 'new'}
				<li>
					<button
						class="line"
						class:current={draft.project === row.id}
						class:armed={armed === row.id}
						title={armed === row.id
							? 'Press again: the upload open now belongs to no project and would be replaced'
							: `In ${folderName(row.root)}`}
						onclick={() => press(row.id)}
					>
						<span class="name">{armed === row.id ? 'Press again to replace' : row.name}</span>
						<span class="badge {state}">{STATE_WORDS[state]}</span>
					</button>
				</li>
			{/each}
		</ul>
	</div>
{/if}

<style>
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 2px;
	}

	.line {
		display: flex;
		align-items: center;
		gap: 6px;
		width: 100%;
		min-width: 0;
		padding: 7px 6px 7px 11px;
		text-align: left;
		font: inherit;
		font-size: 12px;
		line-height: 1.3;
		color: var(--text-dim);
		background: none;
		border: none;
		border-radius: 8px;
		cursor: pointer;
	}

	.line:hover,
	.line.open {
		background: var(--surface-2);
		color: var(--text);
	}

	.line.current {
		background: var(--accent-grad-soft);
		box-shadow: inset 0 0 0 1px rgba(255, 77, 158, 0.25);
		color: var(--text);
	}

	.name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.amount {
		flex: none;
		color: var(--text-faint);
		font-variant-numeric: tabular-nums;
	}

	.badge {
		flex: none;
		margin-left: auto;
		padding: 1px 7px;
		border-radius: 999px;
		font-size: 10px;
		font-weight: 600;
		background: var(--surface-2);
		color: var(--text-faint);
	}

	.badge.new {
		background: var(--accent-grad-soft);
		color: var(--pink-soft);
	}

	/* Both at once: Started's ground, New's colour. */
	.badge.mixed {
		color: var(--pink-soft);
	}

	/* On a lit line Started's own ground would vanish. */
	.line:hover .badge:not(.new),
	.line.open .badge:not(.new) {
		background: var(--bg-elev);
	}

	.popup {
		position: fixed;
		z-index: 90;
		width: max-content;
		min-width: 220px;
		max-width: min(380px, calc(100vw - 16px));
		padding: 8px;
		background: var(--bg-elev);
		border: 1px solid var(--border-strong);
		border-radius: 12px;
		box-shadow: 0 18px 44px rgba(0, 0, 0, 0.6);
	}

	.popup ul {
		max-height: min(60vh, 520px);
		overflow-y: auto;
	}

	/* The whole name here: the rail is where it had to be cut. */
	.popup .name {
		white-space: normal;
		overflow-wrap: anywhere;
	}

	.popup .badge {
		margin-left: auto;
	}

	.popup .line {
		gap: 18px;
	}

	.popup .line.armed {
		color: var(--warn);
	}

	.head {
		margin: 0;
		padding: 3px 11px 7px;
		font-size: 11px;
		font-weight: 650;
		color: var(--text-faint);
	}
</style>
