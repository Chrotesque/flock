<script lang="ts">
	import { looseName, ordinal, projectHold, projectNamed, similarProjects, type ProjectInfo, type SubmissionInfo } from '$lib/projectrows';
	import { onDestroy } from 'svelte';
	import SubmissionCard from './SubmissionCard.svelte';
	import { portal } from '$lib/portal';

	/**
	 * Which project and which of its submissions something belongs to
	 * (projectrows.ts): on the Upload page beside the progress row, and in
	 * Move to…. Nothing is preselected: a known name asks for its submission, a
	 * similar one whether that was meant, and a new one needs nothing more.
	 */
	let {
		projects,
		name,
		submission,
		confirmedNew,
		here = '',
		disabled = false,
		stacked = false,
		onname,
		onsubmission,
		onnew
	}: {
		projects: ProjectInfo[];
		name: string;
		submission: string | null;
		confirmedNew: string;
		/** The submission it is in now, marked as such. */
		here?: string;
		disabled?: boolean;
		/** Labels over the fields, one field per line (Move to…). */
		stacked?: boolean;
		onname: (name: string) => void;
		onsubmission: (id: string) => void;
		onnew: (loose: string) => void;
	} = $props();

	const project = $derived(projectNamed(projects, name));
	const similar = $derived(project || confirmedNew === looseName(name) ? [] : similarProjects(projects, name));
	const hold = $derived(projectHold(projects, { name, submission, confirmedNew }));
	const known = $derived(projects.filter((p) => p.named).slice(0, 60));
	const uid = $props.id();

	const day = (at: number) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

	/* ---- hovering a submission: what is in it (SubmissionCard) ---- */

	const CARD = 600;
	let card = $state<{ id: string; left: number; top: number; room: number } | null>(null);
	const carded = $derived(card ? project?.submissions.find((s) => s.id === card!.id) : undefined);
	let timer: ReturnType<typeof setTimeout> | undefined;
	onDestroy(() => clearTimeout(timer));

	function openCard(event: Event, id: string, wait = 200) {
		const button = event.currentTarget as HTMLElement;
		clearTimeout(timer);
		timer = setTimeout(() => {
			const box = button.getBoundingClientRect();
			const below = innerHeight - box.bottom - 20;
			// Under the button; beside the top edge where there is too little room.
			const top = below > 320 ? box.bottom + 8 : 12;
			card = { id, left: Math.max(12, Math.min(box.left, innerWidth - CARD - 12)), top, room: innerHeight - top - 12 };
		}, wait);
	}

	/** Left alone for a moment first, so the pointer can go into the card. */
	function leaveCard() {
		clearTimeout(timer);
		timer = setTimeout(() => (card = null), 220);
	}

	function closeCard() {
		clearTimeout(timer);
		card = null;
	}

	function onKey(event: KeyboardEvent) {
		if (event.key !== 'Escape' || !card) return;
		// The dialog under it stays.
		event.stopPropagation();
		closeCard();
	}

	/** An existing project taken in place of what was typed. */
	function take(p: ProjectInfo) {
		onname(p.name);
	}
</script>

<div class="pick" class:stacked>
	<div class="field">
		<label class="cap" for="{uid}-name">Project</label>
		<div class="namebox" class:open={Boolean(hold) && !project} class:set={!hold}>
			<input
				id="{uid}-name"
				type="text"
				maxlength="200"
				autocomplete="off"
				placeholder="Project name"
				list="{uid}-known"
				value={name}
				{disabled}
				oninput={(event) => onname(event.currentTarget.value)}
			/>
			{#if !hold}
				<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M2.8 8.6 6.3 12 13.2 4.4" /></svg>
			{/if}
		</div>
		<datalist id="{uid}-known">
			{#each known as p (p.key)}<option value={p.name}></option>{/each}
		</datalist>
	</div>

	{#if project}
		<div class="field">
			<span class="cap" id="{uid}-sub">Submission{#if hold}<span class="ask">&nbsp;· choose one</span>{/if}</span>
			<div class="options" class:open={Boolean(hold)} role="radiogroup" aria-labelledby="{uid}-sub">
				<button type="button" role="radio" aria-checked={submission === 'new'} class:on={submission === 'new'} {disabled} title="The project's {ordinal(project.submissions.length + 1)} submission" onclick={() => onsubmission('new')}>
					New ({ordinal(project.submissions.length + 1)})
				</button>
				{#each [...project.submissions].reverse() as s (s.id)}
					<button type="button" role="radio" aria-checked={submission === s.id} class:on={submission === s.id} {disabled} onpointerenter={(event) => openCard(event, s.id)}
						onpointerleave={leaveCard}
						onclick={() => {
							closeCard();
							onsubmission(s.id);
						}}>
						{ordinal(s.n)} <span class="when">{s.id === here ? 'now here' : day(s.at)}</span>
					</button>
				{/each}
			</div>
		</div>
	{:else if similar.length > 0}
		<div class="field">
			<span class="cap ask">Did you mean</span>
			<div class="options open">
				{#each similar as p (p.key)}
					<button type="button" {disabled} title="Use this project" onclick={() => take(p)}>
						{p.name} <span class="when">{p.submissions.length} {p.submissions.length === 1 ? 'submission' : 'submissions'}</span>
					</button>
				{/each}
				<button type="button" class="no" {disabled} onclick={() => onnew(looseName(name))}>No, “{name.trim()}” is new</button>
			</div>
		</div>
	{:else if !hold}
		<div class="field">
			<span class="cap">Submission</span>
			<span class="fresh">New project, 1st submission</span>
		</div>
	{/if}
</div>

<svelte:window onkeydowncapture={onKey} />

{#if card && carded}
	<!-- svelte-ignore a11y_no_static_element_interactions (only keeps the card open while the pointer is in it) -->
	<div
		class="card"
		use:portal
		style:left="{card.left}px"
		style:top="{card.top}px"
		style:width="{CARD}px"
		style:max-height="{card.room}px"
		onpointerenter={() => clearTimeout(timer)}
		onpointerleave={leaveCard}
	>
		{#key carded.id}<SubmissionCard submission={carded} here={carded.id === here} />{/key}
	</div>
{/if}

<style>
	.card {
		position: fixed;
		z-index: 80;
		max-width: calc(100vw - 24px);
		/* As tall while it reads, or a pointer on its way in finds nothing there and closes it. */
		min-height: min(300px, 60vh);
		overflow-y: auto;
		padding: 14px 16px 16px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface-2);
		box-shadow: 0 18px 50px rgba(0, 0, 0, 0.6);
	}

	.pick {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: 8px 16px;
		min-width: 0;
	}

	.stacked {
		flex-direction: column;
		align-items: stretch;
		gap: 16px;
	}

	.field {
		display: grid;
		gap: 5px;
		min-width: 0;
	}

	.cap {
		font-size: 11px;
		font-weight: 600;
		color: var(--text-dim);
	}

	.ask {
		color: var(--warn);
	}

	.namebox {
		position: relative;
		width: 250px;
	}

	.stacked .namebox {
		width: 100%;
	}

	.namebox input {
		width: 100%;
		height: 34px;
		padding: 0 30px 0 11px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--bg-elev);
		color: var(--text);
		font: inherit;
		font-size: 13px;
		font-weight: 560;
	}

	.namebox input::-webkit-calendar-picker-indicator {
		display: none !important;
	}

	.namebox input:focus-visible {
		outline: none;
		border-color: var(--pink);
	}

	.namebox.open input:not(:focus-visible) {
		border-color: color-mix(in srgb, var(--warn) 60%, transparent);
	}

	.namebox svg {
		position: absolute;
		right: 10px;
		top: 11px;
		pointer-events: none;
	}

	.namebox path {
		fill: none;
		stroke: var(--ok);
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.options {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.options button {
		height: 34px;
		max-width: 280px;
		overflow: hidden;
		text-overflow: ellipsis;
		padding: 0 11px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--bg-elev);
		color: var(--text);
		font-size: 12.5px;
		font-weight: 560;
		white-space: nowrap;
	}

	.options.open button {
		border-color: color-mix(in srgb, var(--warn) 60%, transparent);
	}

	.options button:hover:not(:disabled) {
		border-color: var(--pink-soft);
	}

	.options button.on {
		border-color: var(--pink);
		background: rgba(255, 77, 158, 0.14);
	}

	.options button.no {
		color: var(--text-dim);
	}

	.when {
		margin-left: 3px;
		font-weight: 450;
		color: var(--text-dim);
	}

	.fresh {
		display: flex;
		align-items: center;
		height: 34px;
		font-size: 12.5px;
		color: var(--text-dim);
	}
</style>
