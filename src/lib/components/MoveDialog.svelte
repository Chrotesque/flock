<script lang="ts">
	import { onMount } from 'svelte';
	import Modal from './Modal.svelte';
	import PlatformIcon from './PlatformIcon.svelte';
	import ProjectPick from './ProjectPick.svelte';
	import { portal } from '$lib/portal';
	import { PLATFORMS } from '$lib/platforms';
	import { extensionProductWarnings, type ProductChange } from '$lib/extensions';
	import { moveToProject } from '$lib/repo';
	import { handKey, looseName, projectHold, projectNamed, targetKey } from '$lib/projectrows';
	import { projectPlaces } from '$lib/stores/projectplaces.svelte';
	import type { StatPlatform } from '$lib/releases';
	import type { MovablePost } from '$lib/moveposts';

	/**
	 * Move to…: puts a project's posts, a submission's or a single one into
	 * another submission or project, from the Dashboard's and the Calendar's Edit
	 * mode. Only flock's own order: nothing on a platform changes.
	 */
	let {
		title,
		brand,
		posts,
		project = '',
		submission = '',
		onmoved,
		onclose
	}: {
		title: string;
		brand: string;
		posts: MovablePost[];
		/** Where they are now; no submission for a whole project of several. */
		project?: string;
		submission?: string;
		onmoved?: () => void;
		onclose: () => void;
	} = $props();

	let open = $state(true);
	$effect(() => {
		if (!open) onclose();
	});
	onMount(() => projectPlaces.follow());

	// Captured once: what is typed and ticked stays, whatever is read again meanwhile.
	// svelte-ignore state_referenced_locally
	let name = $state(project);
	let chosen = $state<string | null>(null);
	let confirmedNew = $state('');
	// svelte-ignore state_referenced_locally
	let ticked = $state<string[]>(posts.map((p) => p.key));
	let saving = $state(false);
	let error = $state('');
	let warned = $state('');
	let warnings = $state<string[]>([]);

	const projects = $derived(projectPlaces.of(brand));
	const going = $derived(posts.filter((p) => ticked.includes(p.key)));
	const hold = $derived(
		!projectPlaces.ready
			? projectPlaces.error || 'Reading the projects…'
			: going.length === 0
				? 'Tick at least one post.'
				: projectHold(projects, { name, submission: chosen, confirmedNew }) ||
					(chosen && chosen === submission ? 'It is in this submission already.' : '')
	);

	function toggle(key: string) {
		ticked = ticked.includes(key) ? ticked.filter((k) => k !== key) : [...ticked, key];
	}

	/** Uploads all of whose posts go move as uploads; anything else post by post. */
	function split() {
		const jobs = [...new Set(posts.map((p) => p.job).filter(Boolean))].flatMap((job) => {
			const all = projectPlaces.targets.filter((t) => t.job === job && t.status !== 'cancelled').map((t) => t.id);
			const mine = going.filter((p) => p.job === job).map((p) => p.target);
			const every = mine.length > 0 && all.every((id) => mine.includes(id));
			return every ? [{ job, targets: all }] : [];
		});
		const whole = new Set(jobs.map((j) => j.job));
		return {
			jobs,
			posts: going
				.filter((p) => !p.job || !whole.has(p.job))
				.map((p) => ({ key: p.target ? targetKey(p.target) : handKey({ platform: p.platform as StatPlatform, id: p.id }), at: p.at }))
		};
	}

	async function save() {
		if (saving || hold) return;
		saving = true;
		error = '';
		try {
			const existing = projectNamed(projects, name);
			const to = existing?.name ?? name.trim();
			const { jobs, posts: single } = split();
			// An extension may count by name: what it would lose is shown first, and moving takes another press.
			const renamed: ProductChange['uploads'] = jobs.flatMap(({ job }) => {
				const t = projectPlaces.targets.find((x) => x.job === job);
				return t && looseName(t.product ?? '') !== looseName(to) ? [{ job, product: t.product ?? '', titles: [t.title ?? ''].filter(Boolean) }] : [];
			});
			if (renamed.length > 0 && warned !== to) {
				warnings = await extensionProductWarnings({ brand, uploads: renamed, name: to });
				warned = to;
				if (warnings.length > 0) return;
			}
			await moveToProject({ brand, project: to, submission: existing ? chosen! : 'new', jobs, posts: single, title });
			onmoved?.();
			open = false;
		} catch (err) {
			error = err instanceof Error ? err.message : String(err);
		} finally {
			saving = false;
		}
	}
</script>

<div use:portal>
	<Modal bind:open title="Move to…" subtitle={title} width="620px">
		<div class="body">
			{#if posts.length > 1}
				<div class="posts" role="group" aria-label="Posts to move">
					{#each posts as post (post.key)}
						<label>
							<input type="checkbox" checked={ticked.includes(post.key)} onchange={() => toggle(post.key)} />
							<PlatformIcon platform={post.platform} size={14} />
							<span class="ptitle">{post.title}</span>
							<span class="when">{new Date(post.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
							{#if !post.target}<span class="when">posted by hand</span>{/if}
						</label>
					{/each}
				</div>
			{:else if posts.length === 1}
				<p class="one"><PlatformIcon platform={posts[0].platform} size={14} /> {PLATFORMS[posts[0].platform].label} post{posts[0].target ? '' : ', posted by hand'}</p>
			{/if}
			<ProjectPick
				{projects}
				{name}
				submission={chosen}
				{confirmedNew}
				here={submission}
				stacked
				onname={(value) => {
					if (looseName(value) !== looseName(name)) {
						chosen = null;
						confirmedNew = '';
						warnings = [];
					}
					name = value;
				}}
				onsubmission={(id) => (chosen = id)}
				onnew={(loose) => (confirmedNew = loose)}
			/>
			<div aria-live="polite">
				{#each warnings as warning (warning)}<p class="warn">{warning}</p>{/each}
				{#if hold}<p class="hint">{hold}</p>{/if}
				{#if error}<p class="bad">Not moved: {error}</p>{/if}
			</div>
			<p class="hint">Only in flock: nothing changes on the platforms.</p>
		</div>
		{#snippet footer()}
			<button class="btn btn-ghost" onclick={() => (open = false)}>Cancel</button>
			<button class="btn btn-primary" onclick={save} disabled={saving || Boolean(hold)}>
				{saving ? 'Moving…' : warnings.length > 0 ? 'Move anyway' : `Move ${going.length} ${going.length === 1 ? 'post' : 'posts'}`}
			</button>
		{/snippet}
	</Modal>
</div>

<style>
	.body {
		display: grid;
		gap: 16px;
	}

	.posts {
		display: grid;
		max-height: 220px;
		overflow-y: auto;
		border: 1px solid var(--border);
		border-radius: var(--radius);
	}

	.posts label {
		display: flex;
		align-items: center;
		gap: 9px;
		padding: 7px 11px;
		font-size: 12.5px;
	}

	.posts label + label {
		border-top: 1px solid var(--border);
	}

	.ptitle {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.when,
	.hint {
		margin: 0;
		font-size: 12px;
		color: var(--text-dim);
	}

	.one {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 0;
		font-size: 13px;
	}

	.warn,
	.bad {
		margin: 0 0 8px;
		font-size: 12.5px;
		color: var(--warn);
	}

	.bad {
		color: var(--danger);
	}
</style>
