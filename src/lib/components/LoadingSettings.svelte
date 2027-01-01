<script lang="ts">
	import Checkbox from './Checkbox.svelte';
	import { cacheOrder, GLOW_WHAT, glowStyle, moveBrand, type CachedBrand } from '$lib/loading';
	import { brands } from '$lib/stores/brands.svelte';
	import { general } from '$lib/stores/general.svelte';

	/**
	 * Settings → Other → Loading: how numbers light up when fresh ones replace
	 * old, and the brands kept ready in the background, dragged into order
	 * (loading.ts; stores/newest.svelte.ts goes by it).
	 */

	const glow = $derived(general.value.freshGlow);
	const order = $derived(cacheOrder(general.value.cacheBrands, brands.ordered.map((b) => b.id)));
	const nameOf = (id: string) => brands.byId(id)?.name ?? id;

	function save(next: CachedBrand[]) {
		if (next === order) return;
		general.setCacheBrands(next, Object.fromEntries(brands.ordered.map((b) => [b.id, b.name])));
	}

	/* ---- the glow, shown on a made-up number ---- */

	// Its own copy of the style, so a change shows before it is saved and with every choice off or on.
	const sample = $derived(glowStyle(glow));
	let played = $state(0);
	const change = (part: Partial<typeof glow>) => {
		general.setFreshGlow({ ...glow, ...part });
		played++;
	};

	/* ---- dragging: pointer events, as the list's columns ---- */

	let drag = $state<{ id: string; y0: number; dy: number; before: string | null; moved: boolean } | null>(null);
	const rows: Record<string, HTMLElement> = {};

	function register(node: HTMLElement, id: string) {
		rows[id] = node;
		return {
			destroy() {
				if (rows[id] === node) delete rows[id];
			}
		};
	}

	/** The brand a drop at `y` lands in front of; null past the last one. */
	function beforeAt(y: number, dragging: string): string | null {
		for (const { id } of order) {
			if (id === dragging) continue;
			const box = rows[id]?.getBoundingClientRect();
			if (box && y < box.top + box.height / 2) return id;
		}
		return null;
	}

	function onDown(event: PointerEvent, id: string) {
		// The tick is pressed, not dragged.
		if (event.button !== 0 || (event.target as HTMLElement).closest('label')) return;
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		drag = { id, y0: event.clientY, dy: 0, before: null, moved: false };
	}

	function onMove(event: PointerEvent) {
		if (!drag) return;
		const dy = event.clientY - drag.y0;
		drag = { ...drag, dy, moved: drag.moved || Math.abs(dy) > 4, before: beforeAt(event.clientY, drag.id) };
	}

	function onUp() {
		if (!drag) return;
		const { id, before, moved } = drag;
		drag = null;
		if (moved) save(moveBrand(order, id, before));
	}

	/** Without a mouse: the arrow keys move the focused brand one place. */
	function onKey(event: KeyboardEvent, id: string) {
		if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
		event.preventDefault();
		const at = order.findIndex((b) => b.id === id);
		if (event.key === 'ArrowUp' && at > 0) save(moveBrand(order, id, order[at - 1].id));
		if (event.key === 'ArrowDown' && at < order.length - 1) save(moveBrand(order, id, order[at + 2]?.id ?? null));
		queueMicrotask(() => rows[id]?.querySelector<HTMLElement>('.grip')?.focus());
	}
</script>

<section class="loading" aria-labelledby="loading-head">
	<h3 id="loading-head">Loading</h3>
	<p class="hint">
		Every page reads its newest days first. What you saw last time stays there, greyed out, until the same day has been read again.
	</p>

	<div class="glowrow">
		<Checkbox checked={glow.on} label="Fresh numbers light up" onchange={(on) => change({ on })} />
		<button
			type="button"
			class="sample"
			title="Show it again"
			aria-label="Show the effect"
			style:--glow-strength={sample.strength}
			onclick={() => played++}
		>
			{#key played}<span style:animation="{sample.font}, {sample.back}">12,345</span>{/key}
		</button>
	</div>
	<div class="glow" class:off={!glow.on}>
		<label class="strength">
			<span>Strength</span>
			<input
				type="range"
				min="10"
				max="100"
				step="5"
				value={glow.strength}
				disabled={!glow.on}
				onchange={(e) => change({ strength: e.currentTarget.valueAsNumber })}
			/>
			<span class="num">{glow.strength} %</span>
		</label>
		<div class="what" role="group" aria-label="What lights up">
			{#each GLOW_WHAT as w (w.id)}
				<button type="button" aria-pressed={glow.what === w.id} disabled={!glow.on} onclick={() => change({ what: w.id })}>{w.label}</button>
			{/each}
		</div>
	</div>

	{#if brands.multiple}
		<h4>Kept ready in the background</h4>
		<p class="hint">
			The brand you look at is always read first. Then these follow from top to bottom, a little at a time, each once the one above it is
			done in Stats and the Calendar. Drag them into order. One without a tick is read only when you open it.
		</p>
		<ol class:dragging={drag?.moved}>
			{#each order as b, i (b.id)}
				{@const held = drag?.id === b.id && drag.moved}
				<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
				<li
					class:held
					class:off={!b.on}
					class:target={Boolean(drag?.moved) && drag?.before === b.id}
					style:transform={held ? `translateY(${drag?.dy ?? 0}px)` : undefined}
					use:register={b.id}
					onpointerdown={(e) => onDown(e, b.id)}
					onpointermove={onMove}
					onpointerup={onUp}
					onpointercancel={() => (drag = null)}
				>
					<button type="button" class="grip" aria-label="{nameOf(b.id)}, place {i + 1}: arrow keys move it" onkeydown={(e) => onKey(e, b.id)}>
						<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
							{#each [4, 8, 12] as y (y)}<circle cx="6" cy={y} r="1.1" /><circle cx="10" cy={y} r="1.1" />{/each}
						</svg>
					</button>
					<span class="place">{i + 1}</span>
					<span class="name">{nameOf(b.id)}</span>
					<Checkbox
						checked={b.on}
						ariaLabel="Keep {nameOf(b.id)} ready"
						onchange={(on) => save(order.map((x) => (x.id === b.id ? { ...x, on } : x)))}
					/>
				</li>
			{/each}
			<li class="end" class:target={Boolean(drag?.moved) && drag?.before === null} aria-hidden="true"></li>
		</ol>
	{/if}
</section>

<style>
	.loading {
		display: grid;
		gap: 10px;
		margin-top: 8px;
		padding-top: 18px;
		border-top: 1px solid var(--border);
	}

	h3,
	h4 {
		margin: 0;
		font-size: 14px;
	}

	h4 {
		margin-top: 10px;
		font-size: 13px;
	}

	.hint {
		margin: 0;
		max-width: 68ch;
		font-size: 12.5px;
		line-height: 1.5;
		color: var(--text-dim);
	}

	.glowrow {
		display: flex;
		align-items: center;
		gap: 16px;
	}

	.sample {
		padding: 4px 10px;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface-2);
	}

	.sample span {
		display: inline-block;
		padding: 2px 6px;
		border-radius: 6px;
		font-size: 15px;
		font-weight: 650;
		font-variant-numeric: tabular-nums;
	}

	.glow {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 12px 24px;
	}

	.glow.off {
		opacity: 0.45;
	}

	.strength {
		display: flex;
		align-items: center;
		gap: 10px;
		font-size: 12.5px;
		color: var(--text-dim);
	}

	.strength input {
		width: 170px;
		accent-color: var(--pink);
	}

	.num {
		min-width: 44px;
		font-variant-numeric: tabular-nums;
		color: var(--text);
	}

	.what {
		display: flex;
		gap: 2px;
		padding: 2px;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface-2);
	}

	.what button {
		padding: 5px 12px;
		border-radius: 6px;
		font-size: 12.5px;
		color: var(--text-dim);
	}

	.what button[aria-pressed='true'] {
		background: var(--surface-3);
		color: var(--text);
		box-shadow: inset 0 0 0 1px var(--pink);
	}

	ol {
		display: grid;
		max-width: 420px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		position: relative;
		display: flex;
		align-items: center;
		gap: 10px;
		margin-bottom: 6px;
		padding: 8px 12px 8px 6px;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		cursor: grab;
		touch-action: none;
		user-select: none;
	}

	li.held {
		z-index: 2;
		border-color: var(--pink);
		box-shadow: var(--shadow);
		cursor: grabbing;
	}

	li.off .name,
	li.off .place {
		opacity: 0.5;
	}

	/* Where a drop lands: a line over the brand it goes in front of. */
	li.target::before {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		top: -5px;
		height: 2px;
		border-radius: 2px;
		background: var(--pink);
	}

	li.end {
		height: 0;
		margin: 0;
		padding: 0;
		border: 0;
		background: none;
	}

	.grip {
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		border-radius: 5px;
		color: var(--text-faint);
		cursor: inherit;
	}

	.grip svg {
		fill: currentColor;
	}

	.place {
		width: 1.2em;
		font-size: 12px;
		font-variant-numeric: tabular-nums;
		color: var(--text-faint);
	}

	.name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 13.5px;
		font-weight: 560;
	}
</style>
