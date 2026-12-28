<script lang="ts" generics="T extends ActionPost & AgendaPost">
	import { untrack } from 'svelte';
	import ConfirmButton from './ConfirmButton.svelte';
	import PlatformIcon from './PlatformIcon.svelte';
	import { PLATFORMS } from '$lib/platforms';
	import { isoDate } from '$lib/format';
	import { actionPlan, type ActionPost, type PostAction } from '$lib/postactions';
	import { landReason, lockReason } from '$lib/reschedule';
	import { dayWords, pickerStart, shiftedTo, type AgendaPost, type Slot } from '$lib/phonecalendar';

	/**
	 * Changing an upload from its sheet in the phone's Calendar: another time,
	 * out at once, or deleted — the wide Calendar's drag and right-click menu,
	 * by its rules (reschedule.ts, postactions.ts), which are checked once more
	 * on a fresh read before anything is written. Every post of the upload is
	 * listed; one that can no longer change says why. Ticked to begin with are
	 * the tapped day's, as posts of other days are easily overlooked here.
	 */
	let {
		mode,
		posts,
		day,
		name,
		now,
		clash,
		onmove,
		onact,
		onback,
		ondone
	}: {
		mode: 'move' | PostAction;
		posts: T[];
		/** The day whose row was tapped. */
		day: string;
		name: string;
		now: number;
		/** The brand's other videos in the hours these would go to, a line each. */
		clash: (slots: Slot[]) => string[];
		/** Saves the new times; answers why not, or ''. */
		onmove: (slots: Slot[]) => Promise<string>;
		/** Throws what went wrong. */
		onact: (action: PostAction, ids: string[]) => Promise<void>;
		onback: () => void;
		/** It worked; the day the posts are on now, after a move. */
		ondone: (day?: string) => void;
	} = $props();

	const HEADS = { move: 'Change time', release: 'Release now', delete: 'Delete' };

	/** Why a post cannot have it; '' when it can. */
	function why(post: T): string {
		// Held by its platform and its time gone by: out, as far as flock knows.
		if (post.status === 'scheduled' && post.past) return 'Its time has passed.';
		if (mode === 'move') return lockReason(post, now);
		const plan = actionPlan(mode, post, now);
		return 'refused' in plan ? plan.refused : '';
	}

	let ticked = $state<string[]>(untrack(() => posts.filter((post) => post.date === day && !why(post)).map((post) => post.id)));
	const chosen = $derived(posts.filter((post) => ticked.includes(post.id) && !why(post)));

	function toggle(id: string) {
		ticked = ticked.includes(id) ? ticked.filter((one) => one !== id) : [...ticked, id];
		error = '';
	}

	const today = $derived(isoDate(new Date(now)));
	const label = (post: T) => PLATFORMS[post.platform].label;
	const many = $derived(chosen.length === 1 ? label(chosen[0]) : `${chosen.length} posts`);

	/* ---- the new time: the picker's own until touched, then what was picked ---- */

	let picked = $state<{ date: string; time: string } | null>(null);
	const at = $derived(picked ?? pickerStart(chosen, now));
	const slots = $derived(mode === 'move' ? shiftedTo(chosen, at.date, at.time) : []);
	const newSlot = (id: string) => slots.find((slot) => slot.id === id);
	const changes = $derived(slots.some((slot) => chosen.some((post) => post.id === slot.id && (post.date !== slot.date || post.time !== slot.time))));
	/** Why one cannot go there, naming it when there are several. */
	const refused = $derived.by(() => {
		for (const post of chosen) {
			const slot = newSlot(post.id);
			const no = slot ? landReason(post, new Date(`${slot.date}T${slot.time}`), now) : '';
			if (no) return chosen.length > 1 ? `${label(post)}: ${no}` : no;
		}
		return '';
	});
	const taken = $derived(slots.length > 0 && !refused ? clash(slots) : []);
	/** A failed post only goes out when it is sent again, whatever its time. */
	const failed = $derived(mode === 'move' ? chosen.filter((post) => post.status === 'failed') : []);

	let busy = $state(false);
	let error = $state('');

	async function save() {
		if (busy || refused || !changes) return;
		busy = true;
		error = '';
		// The first of them: where the list then goes.
		const first = [...slots].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))[0].date;
		try {
			error = await onmove(slots);
			if (!error) ondone(first);
		} catch (err) {
			error = err instanceof Error ? err.message : String(err);
		} finally {
			busy = false;
		}
	}

	async function act(action: PostAction) {
		error = '';
		try {
			await onact(action, chosen.map((post) => post.id));
			ondone();
		} catch (err) {
			error = err instanceof Error ? err.message : String(err);
		}
	}
</script>

<div class="change">
	<div class="head">
		<button class="back" onclick={onback}>
			<svg viewBox="0 0 16 16" width="16" height="16" fill="none" aria-hidden="true">
				<path d="M10 3.5 5.5 8l4.5 4.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
			</svg>
			Back
		</button>
		<h3>{HEADS[mode]}</h3>
	</div>
	<p class="name">{name}</p>

	<ul>
		{#each posts as post (post.id)}
			{@const no = why(post)}
			{@const on = !no && ticked.includes(post.id)}
			{@const to = on ? newSlot(post.id) : undefined}
			<li>
				<button class="post" class:on role="checkbox" aria-checked={on} disabled={Boolean(no)} onclick={() => toggle(post.id)}>
					<span class="box" aria-hidden="true">
						{#if on}
							<svg viewBox="0 0 16 16" width="14" height="14" fill="none">
								<path d="M3.5 8.5 6.5 11.5 12.5 4.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
							</svg>
						{/if}
					</span>
					<PlatformIcon platform={post.platform} size={18} />
					<span class="what">
						<span class="platform">{label(post)}</span>
						{#if no}<span class="no">{no}</span>{/if}
					</span>
					<span class="when">
						<span class:old={to && (to.date !== post.date || to.time !== post.time)}>{dayWords(post.date, today)}, {post.time}</span>
						{#if to && (to.date !== post.date || to.time !== post.time)}<strong>{dayWords(to.date, today)}, {to.time}</strong>{/if}
					</span>
				</button>
			</li>
		{/each}
	</ul>

	{#if mode === 'move'}
		<div class="pick">
			<label>
				Day
				<input
					type="date"
					min={today}
					value={at.date}
					disabled={chosen.length === 0}
					onchange={(event) => {
						picked = { ...at, date: event.currentTarget.value };
						error = '';
					}}
				/>
			</label>
			<label>
				Time
				<input
					type="time"
					value={at.time}
					disabled={chosen.length === 0}
					onchange={(event) => {
						picked = { ...at, time: event.currentTarget.value };
						error = '';
					}}
				/>
			</label>
		</div>
		{#if chosen.length > 1 && new Set(chosen.map((post) => `${post.date} ${post.time}`)).size > 1}
			<p class="note">This is when the first goes out; the others stay as far behind it as they are now.</p>
		{/if}
		{#if refused}<p class="note bad">{refused}</p>{/if}
		{#if taken.length > 0}
			<p class="note warn">That hour already has {taken.join('; ')}.</p>
		{/if}
		{#if failed.length > 0}
			<p class="note warn">
				{failed.map(label).join(' and ')} failed: a new time alone does not send {failed.length === 1 ? 'it' : 'them'} again, Release now does.
			</p>
		{/if}
		{#if error}<p class="note bad" role="alert">{error}</p>{/if}
		<button class="save" disabled={busy || chosen.length === 0 || !changes || Boolean(refused)} onclick={save}>
			{busy ? 'Saving…' : chosen.length === 0 ? 'Tick a post to move' : `Move ${many}`}
		</button>
	{:else}
		{#if error}<p class="note bad" role="alert">{error}</p>{/if}
		<div class="sure">
			{#key mode}
				<ConfirmButton
					label={chosen.length === 0 ? `Tick a post to ${mode}` : mode === 'release' ? `Release ${many} now` : `Delete ${many}`}
					busyLabel={mode === 'release' ? 'Releasing…' : 'Deleting…'}
					danger={mode === 'delete'}
					disabled={chosen.length === 0}
					onconfirm={() => act(mode as PostAction)}
				/>
			{/key}
		</div>
		<p class="note">Tap three times, each within two seconds. It cannot be taken back.</p>
	{/if}
</div>

<style>
	.change {
		display: grid;
		gap: 12px;
	}

	.head {
		display: flex;
		align-items: center;
		gap: 12px;
	}

	.back {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		min-height: 44px;
		margin-left: -6px;
		padding: 0 10px 0 4px;
		font-size: 14px;
		color: var(--text-dim);
	}

	h3 {
		font-size: 17px;
	}

	.name {
		margin: -8px 0 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 13.5px;
		color: var(--text-dim);
	}

	ul {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 6px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.post {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		min-height: 48px;
		padding: 7px 12px 7px 10px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface-2);
		text-align: left;
	}

	.post.on {
		border-color: var(--pink);
		background: var(--accent-grad-soft);
	}

	/* The words fade, never the marks: their brands do not allow it. */
	.post:disabled {
		opacity: 1;
		border-color: var(--border);
		background: none;
	}

	.post:disabled .platform,
	.post:disabled .when {
		color: var(--text-faint);
	}

	.box {
		flex: none;
		display: grid;
		place-items: center;
		width: 20px;
		height: 20px;
		border: 1.5px solid var(--text-faint);
		border-radius: 6px;
		color: #fff;
	}

	.on .box {
		border-color: transparent;
		background: var(--accent-grad);
	}

	.post:disabled .box {
		visibility: hidden;
	}

	.what {
		flex: 1;
		min-width: 0;
		display: grid;
	}

	.platform {
		font-size: 14px;
		font-weight: 600;
	}

	.no {
		font-size: 12px;
		line-height: 1.35;
		color: var(--text-faint);
	}

	.when {
		flex: none;
		display: grid;
		justify-items: end;
		font-size: 12.5px;
		font-variant-numeric: tabular-nums;
		color: var(--text-dim);
	}

	.when .old {
		text-decoration: line-through;
		color: var(--text-faint);
	}

	.when strong {
		font-weight: 650;
		color: var(--text);
	}

	.pick {
		display: grid;
		grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
		gap: 10px;
	}

	label {
		display: grid;
		gap: 5px;
		min-width: 0;
		font-size: 12.5px;
		font-weight: 600;
		color: var(--text-dim);
	}

	/* 16px: under that, iOS zooms the page into a field it opens. */
	input {
		width: 100%;
		min-width: 0;
		height: 46px;
		padding: 0 12px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--bg-elev);
		font-size: 16px;
		color: var(--text);
		color-scheme: dark;
	}

	input:focus {
		outline: none;
		border-color: var(--pink);
	}

	input:disabled {
		opacity: 0.45;
	}

	.note {
		margin: 0;
		font-size: 13px;
		line-height: 1.45;
		color: var(--text-faint);
	}

	.note.bad {
		color: var(--danger);
	}

	.note.warn {
		color: var(--warn);
	}

	.save,
	.sure :global(.confirm) {
		min-height: 48px;
		border-radius: var(--radius);
		font-size: 15px;
		font-weight: 620;
		text-align: center;
	}

	/* No hovering here to say so. */
	.sure :global(.confirm.danger:not(.armed):not(:disabled)) {
		border-color: rgba(248, 113, 113, 0.5);
		color: var(--danger);
	}

	.save {
		background: var(--accent-grad);
		color: #fff;
	}

	.save:disabled {
		background: var(--surface-3);
		color: var(--text-dim);
	}
</style>
