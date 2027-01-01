<script lang="ts">
	import Modal from './Modal.svelte';
	import { portal } from '$lib/portal';
	import type { WaitingCover } from '$lib/extensions';
	import { coverHistory, LOOK_SIZE, lookKeys, marksThatHeld, type CoverOf } from '$lib/coverhistory';
	import { changeCover, listChangesOf, loadUploadCover, loadYouTubeCover, type ChangeAsk } from '$lib/repo';
	import { videoChanges } from '$lib/stores/videochanges.svelte';
	import { coverProblem, type VideoChange } from '$lib/videochanges';

	/**
	 * Gives a video that is on YouTube another cover, from the Dashboard's Edit
	 * mode (videochanges.ts): one an extension keeps for it (a later cover), the
	 * one it was uploaded with, or a picture from this computer. Shows which one
	 * is on now, which were never on and which were (coverhistory.ts). Once
	 * asked, it follows the worker's answer live.
	 */
	let {
		ask,
		record,
		upright,
		waiting,
		onclose
	}: {
		ask: ChangeAsk;
		/** The video's stats row, for the cover it has now. */
		record: string;
		/** A Short: its cover is upright. */
		upright: boolean;
		waiting: () => WaitingCover[];
		onclose: () => void;
	} = $props();

	let open = $state(true);
	/** The change asked for, by its id. */
	let asked = $state('');
	$effect(() => {
		if (!open) onclose();
	});

	/** A picture flock has, wherever it is kept; `key` and `at` as in coverhistory.ts. */
	interface Picture {
		id: string;
		url: string;
		key: string;
		at: number[];
		file: () => Promise<File | null>;
		later?: WaitingCover;
	}
	type Source = Omit<Picture, 'key'>;

	let now = $state('');
	let uploaded = $state<Source | null>(null);
	let mine = $state<Source | null>(null);
	let past = $state<VideoChange[]>([]);
	let read = $state(false);
	$effect(() => {
		void loadYouTubeCover(record).then((url) => (now = url)).catch(() => {});
		const upload = ask.job ? loadUploadCover(ask.job).then((c) => void (uploaded = c && { id: 'upload', at: [0], ...c })) : null;
		const changes = listChangesOf([ask.videoId]).then((rows) => void (past = rows));
		void Promise.allSettled([upload, changes]).then(() => (read = true));
	});
	$effect(() => () => {
		if (mine) URL.revokeObjectURL(mine.url);
	});

	// As read when it opened, with what has changed since.
	const changes = $derived(
		[...new Map([...past, ...videoChanges.rows].filter((c) => c.kind === 'cover' && c.video_id === ask.videoId).map((c) => [c.id, c])).values()]
	);
	const time = (iso: string) => Date.parse(iso.replace(' ', 'T'));
	const notDone = $derived(changes.filter((c) => c.status !== 'done').map((c) => time(c.created)));

	const sources = $derived<Source[]>([
		...waiting().map((w) => ({ id: w.id, url: w.url, file: w.file, later: w, at: marksThatHeld(w.usedAt ?? (w.used ? [1] : []), notDone) })),
		...(uploaded ? [uploaded] : []),
		...changes.filter((c) => c.file && c.status === 'done').map((c) => ({ id: c.id, at: [time(c.updated)], ...changeCover(c) })),
		...(mine ? [mine] : [])
	]);

	/** What each picture looks like, by its id, null for one that cannot be read: the same one may be kept in several places. */
	let looks = $state.raw<Record<string, Uint8ClampedArray | null>>({});
	const reading = new Set<string>();
	$effect(() => {
		for (const s of sources) {
			if (reading.has(s.id)) continue;
			reading.add(s.id);
			void s
				.file()
				.then((file) => file && lookOf(file))
				.catch(() => null)
				.then((look) => (looks = { ...looks, [s.id]: look }));
		}
	});
	const keys = $derived(lookKeys(sources.filter((s) => s.id in looks).map((s) => ({ id: s.id, look: looks[s.id] }))));

	async function lookOf(file: File): Promise<Uint8ClampedArray | null> {
		const image = await createImageBitmap(file);
		const canvas = document.createElement('canvas');
		canvas.width = canvas.height = LOOK_SIZE;
		const draw = canvas.getContext('2d', { willReadFrequently: true });
		if (!draw) return null;
		draw.imageSmoothingQuality = 'high';
		draw.drawImage(image, 0, 0, LOOK_SIZE, LOOK_SIZE);
		image.close();
		return draw.getImageData(0, 0, LOOK_SIZE, LOOK_SIZE).data;
	}

	// A picture just added is read in a moment and must not empty the list meanwhile.
	let shown = $state(false);
	$effect(() => {
		if (read && sources.every((s) => s.id in looks)) shown = true;
	});

	const covers = $derived(
		coverHistory<Picture>(
			sources.flatMap((s) => {
				const key = keys.get(s.id);
				return key ? [{ ...s, key }] : [];
			}),
			changes.filter((c) => !c.file && c.status === 'done').map((c) => time(c.updated))
		)
	);
	const mineKey = $derived(mine ? (keys.get(mine.id) ?? '') : '');
	/** Said of a picture from this computer that was on already. */
	const mineNote = $derived(
		!mineKey || asked
			? ''
			: covers.active?.key === mineKey
				? 'That picture is the one on YouTube now.'
				: covers.before.some((c) => c.key === mineKey)
					? 'That picture was on this video before.'
					: ''
	);

	let picked = $state('');
	const choice = $derived([...covers.unused, ...covers.before].find((c) => c.key === picked));

	const when = (at: number) => new Date(at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
	// `1` stands for a mark without its time.
	const sinceWords = (at: number) => (at > 1 ? `Since ${when(at)}` : at === 0 ? 'Since the upload' : '');
	const untilWords = (c: CoverOf<Picture>) => (c.until && c.until > 1 ? `Until ${when(c.until)}` : 'Used before');

	let input = $state<HTMLInputElement | null>(null);
	let over = $state(false);
	let error = $state('');

	/** The picture to pick once it was read. */
	let picking = $state('');
	$effect(() => {
		const key = picking && keys.get(picking);
		if (!key) return;
		picked = key;
		picking = '';
	});

	function take(file: File | undefined) {
		if (!file || asked) return;
		error = coverProblem(file);
		if (error) return;
		if (mine) URL.revokeObjectURL(mine.url);
		const url = URL.createObjectURL(file);
		mine = { id: url, url, at: [], file: async () => file };
		picking = url;
	}

	/* ---- once asked ---- */

	let sending = $state(false);
	const answer = $derived(asked ? videoChanges.rows.find((r) => r.id === asked) : undefined);
	let taken: WaitingCover[] = [];

	async function replace() {
		const from = choice?.pictures[0];
		const later = choice?.pictures.flatMap((p) => (p.later && !p.later.used ? [p.later] : [])) ?? [];
		if (!from || sending || asked) return;
		sending = true;
		error = '';
		try {
			const file = await from.file();
			if (!file) throw new Error('The picture could not be read.');
			const problem = coverProblem(file);
			if (problem) throw new Error(problem);
			asked = (await videoChanges.setCover(ask, file)).id;
			// Used now, so its extension does not put it in a second time.
			taken = later;
			for (const cover of later) await cover.use(true).catch(() => {});
		} catch (err) {
			error = err instanceof Error ? err.message : String(err);
		} finally {
			sending = false;
		}
	}

	$effect(() => {
		if (answer?.status !== 'failed' || taken.length === 0) return;
		for (const cover of taken) void cover.use(false).catch(() => {});
		taken = [];
	});
</script>

{#snippet option(c: CoverOf<Picture>, words: string)}
	<button role="radio" aria-checked={picked === c.key} aria-label={words || 'A cover not used yet'} disabled={Boolean(asked)} onclick={() => (picked = c.key)}>
		<img src={c.pictures[0].url} alt="" />
		{#if words}<span>{words}</span>{/if}
	</button>
{/snippet}

<div use:portal>
	<Modal bind:open title="Replace cover" subtitle={ask.title} width="720px">
		<div
			class="body"
			class:over
			class:upright
			role="group"
			aria-label="Covers for “{ask.title}”"
			ondragover={(e) => {
				e.preventDefault();
				over = true;
			}}
			ondragleave={() => (over = false)}
			ondrop={(e) => {
				e.preventDefault();
				over = false;
				take(e.dataTransfer?.files[0]);
			}}
		>
			<section class="now">
				<h3>On YouTube now</h3>
				<figure>
					{#if covers.active && shown}<img src={covers.active.pictures[0].url} alt="" />{:else if now}<img src={now} alt="" />{:else}<span class="blank"></span>{/if}
					<figcaption>{covers.active && shown ? sinceWords(covers.active.since) : ''}</figcaption>
				</figure>
			</section>
			<div class="rest" role="radiogroup" aria-label="The new cover">
				<section>
					<h3>Not used yet</h3>
					<div class="choices">
						{#if shown}
							{#each covers.unused as c (c.key)}
								{@render option(c, c.key === mineKey ? 'Your picture' : '')}
							{/each}
						{:else}
							<span class="blank loading" aria-label="Reading the covers"></span>
						{/if}
						<button class="add" disabled={Boolean(asked)} onclick={() => input?.click()}>
							<span class="blank">+</span>
							<span>{mine ? 'Another picture' : 'Choose a picture'}</span>
						</button>
					</div>
				</section>
				{#if shown && covers.before.length > 0}
					<section class="before">
						<h3>Used before</h3>
						<div class="choices">
							{#each covers.before as c (c.key)}
								{@render option(c, untilWords(c))}
							{/each}
						</div>
					</section>
				{/if}
			</div>
			<input
				bind:this={input}
				type="file"
				accept="image/jpeg,image/png"
				hidden
				onchange={(e) => {
					take(e.currentTarget.files?.[0]);
					e.currentTarget.value = '';
				}}
			/>
		</div>

		{#if error}
			<p class="bad">{error}</p>
		{:else if mineNote}
			<p class="note">{mineNote}</p>
		{:else if !asked}
			<p class="hint">JPEG or PNG, up to 10 MB. YouTube spends 50 units of today's quota on it.</p>
		{:else if !answer || answer.status === 'pending'}
			<p class="wait">Waiting for the worker…</p>
		{:else if answer.status === 'done'}
			<p class="ok">Replaced. YouTube may take a few minutes to show it everywhere.</p>
		{:else}
			<p class="bad">{answer.error || 'Not replaced.'}</p>
		{/if}

		{#snippet footer()}
			{#if asked}
				<button class="btn" onclick={() => (open = false)}>Close</button>
			{:else}
				<button class="btn btn-ghost" onclick={() => (open = false)}>Cancel</button>
				<button class="btn btn-primary" onclick={replace} disabled={!choice || sending}>{sending ? 'Asking…' : 'Replace cover'}</button>
			{/if}
		{/snippet}
	</Modal>
</div>

<style>
	.body {
		--h: 118px;
		display: flex;
		gap: 18px;
		border-radius: var(--radius-sm);
	}

	.body.upright {
		--h: 190px;
	}

	.over {
		outline: 2px dashed var(--pink);
		outline-offset: 6px;
	}

	.now {
		flex: none;
		padding-right: 18px;
		border-right: 1px solid var(--border);
	}

	figure {
		margin: 0;
		padding-top: 4px;
	}

	.rest {
		display: grid;
		align-content: start;
		gap: 16px;
		min-width: 0;
	}

	h3 {
		margin: 0 0 6px;
		font-size: 12.5px;
		font-weight: 600;
		color: var(--text);
	}

	.rest h3 {
		padding-left: 4px;
	}

	.before h3 {
		color: var(--text-faint);
	}

	/* Still there to be put back, but not what is looked for. */
	.before button img {
		opacity: 0.4;
		filter: saturate(0.5);
	}

	.before button:hover:not(:disabled) img,
	.before button[aria-checked='true'] img {
		opacity: 1;
		filter: none;
	}

	.choices {
		display: flex;
		flex-wrap: wrap;
		align-content: flex-start;
		align-items: flex-start;
		gap: 10px;
		min-width: 0;
	}

	.choices button {
		display: grid;
		justify-items: center;
		align-content: start;
		gap: 5px;
		padding: 3px;
		border: 1px solid transparent;
		border-radius: var(--radius-sm);
		background: none;
		cursor: pointer;
	}

	.choices button:hover:not(:disabled) {
		border-color: var(--border-strong);
	}

	.choices button[aria-checked='true'] {
		border-color: var(--pink);
		box-shadow: 0 0 0 1px var(--pink);
	}

	.choices button:disabled {
		cursor: default;
	}

	.choices button:disabled:not([aria-checked='true']) {
		opacity: 0.45;
	}

	img,
	.blank {
		display: block;
		height: var(--h);
		border-radius: 6px;
	}

	img {
		max-width: 212px;
		object-fit: contain;
		background: var(--surface);
	}

	.blank {
		display: grid;
		place-items: center;
		width: calc(var(--h) * 16 / 9);
		border: 1px dashed var(--border-strong);
		font-size: 22px;
		color: var(--text-faint);
	}

	.upright .blank {
		width: calc(var(--h) * 9 / 16);
	}

	figcaption,
	.choices button > span:last-child {
		font-size: 11.5px;
		color: var(--text-dim);
	}

	figcaption {
		margin-top: 5px;
		text-align: center;
	}

	p {
		margin: 14px 0 0;
		font-size: 12.5px;
	}

	.hint {
		color: var(--text-faint);
	}

	.note {
		color: var(--warn);
	}

	.loading {
		margin: 4px;
		opacity: 0.5;
	}

	.wait {
		color: var(--pink-soft);
	}

	.ok {
		color: var(--ok);
	}

	.bad {
		color: var(--danger);
	}

	@media (max-width: 640px) {
		.body {
			flex-direction: column;
		}

		.now {
			border-right: 0;
			padding: 0;
		}
	}
</style>
