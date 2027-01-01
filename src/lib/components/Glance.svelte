<script lang="ts">
	import { onMount } from 'svelte';
	import { base } from '$app/paths';
	import OutdatedTab from './OutdatedTab.svelte';
	import PlatformIcon from './PlatformIcon.svelte';
	import ViewsCurve from './ViewsCurve.svelte';
	import { accounts } from '$lib/stores/accounts.svelte';
	import { attention } from '$lib/stores/attention.svelte';
	import { brands } from '$lib/stores/brands.svelte';
	import { dashData } from '$lib/stores/dashdata.svelte';
	import { gonePosts } from '$lib/stores/goneposts.svelte';
	import { hiddenVideos } from '$lib/stores/hiddenvideos.svelte';
	import { phone } from '$lib/stores/phone.svelte';
	import { todoPanel } from '$lib/stores/todopanel.svelte';
	import { projectPlaces } from '$lib/stores/projectplaces.svelte';
	import { videoChanges } from '$lib/stores/videochanges.svelte';
	import { brandSet } from '$lib/brandset';
	import { extensionDashboardBoxes, extensionProjectNote, type ActedVideo, type ProjectNote } from '$lib/extensions';
	import { PLATFORMS } from '$lib/platforms';
	import type { PlatformId } from '$lib/types';
	import { productLabel } from '$lib/product';
	import { looseName, projectNodes, type ProjectNode } from '$lib/projectrows';
	import { subscribeReels, subscribeStats, subscribeTargets } from '$lib/repo';
	import { inSpan, peerGroups, readFilter, STAT_PLATFORMS, type Judgement, type Overall, type Post } from '$lib/releases';
	import { changeWords, TREND } from '$lib/trend';
	import {
		comingUp,
		dayGain,
		dayTime,
		isOut,
		GLANCE_HOURS,
		lastOut,
		oneProject,
		outSince,
		projectRows,
		projectsAhead,
		readHours,
		spanWords,
		STANDING_WORDS,
		USUAL_DAYS,
		whenWords,
		type GlanceHours,
		type NextUp,
		type PlatformViews,
		type ProjectAhead,
		type ProjectRow,
		type Standing,
		type SubmissionRow
	} from '$lib/glance';

	/**
	 * The Dashboard, what flock opens on: the projects with something out in
	 * the last day or two and how that goes against the usual, with exact
	 * views; what goes out next; and what went wrong. A project opens to its
	 * submissions, and only there are titles and captions. Extensions put
	 * figures on a project's line, can keep an older one listed while something
	 * about it still runs or is yet to go out (extensions.ts `projectNote`), and add boxes
	 * (`dashboardBox`). Everything about a single video, and every older one, is on Stats
	 * (Dashboard.svelte), which reads the same numbers (stores/dashdata). Each
	 * brand stands by itself: nothing here is added up across brands, whose
	 * YouTube channels must not be (YouTube III.E.2). The rules are glance.ts.
	 */

	void brands.load();
	void accounts.load();
	brands.enter('glance', { mode: 'many', startAll: true });

	const HOURS_KEY = 'flock.glance.hours';
	function kept(key: string): string | null {
		try {
			return localStorage.getItem(key);
		} catch {
			return null;
		}
	}
	let hours = $state<GlanceHours>(readHours(kept(HOURS_KEY)));
	function pickHours(next: GlanceHours) {
		hours = next;
		try {
			localStorage.setItem(HOURS_KEY, String(next));
		} catch {
			// Blocked storage: the choice lasts the visit.
		}
	}
	/** The usual is the middle of as many days as Stats' filter shows, so both pages say the same of a video. */
	const usualDays = (() => {
		try {
			return readFilter(JSON.parse(kept('flock.dashboard.filter') ?? 'null')).days;
		} catch {
			return readFilter(null).days;
		}
	})();

	/* ---- the data, followed live while the page is open ---- */

	let now = $state(Date.now());
	let targetTimer: ReturnType<typeof setTimeout> | undefined;

	async function load() {
		now = Date.now();
		await dashData.refresh();
		now = Date.now();
	}

	onMount(() => {
		const clock = setInterval(() => (now = Date.now()), 30_000);
		const timer = setInterval(() => void load(), 120_000);
		const onFocus = () => void load();
		window.addEventListener('focus', onFocus);
		const onHide = () => document.visibilityState === 'hidden' && dashData.keep();
		document.addEventListener('visibilitychange', onHide);
		void hiddenVideos.load().catch(() => {});
		void gonePosts.load().catch(() => {});
		void projectPlaces.load().catch(() => {});
		void videoChanges.load();
		const stops = [
			subscribeStats({
				onVideo: (row, action) => dashData.putVideo(row, action),
				onStatus: (next) => (dashData.status = next),
				onFollowers: (state) => dashData.putFollowers(state)
			}),
			subscribeReels((_, action, record) => dashData.putReel(record, action)),
			// Posts change in bursts: read them once it settles.
			subscribeTargets(() => {
				clearTimeout(targetTimer);
				targetTimer = setTimeout(() => void dashData.refreshTargets(), 600);
			}),
			hiddenVideos.subscribe(),
			gonePosts.subscribe(),
			projectPlaces.subscribe(),
			videoChanges.subscribe()
		];
		return () => {
			clearInterval(clock);
			clearInterval(timer);
			clearTimeout(targetTimer);
			window.removeEventListener('focus', onFocus);
			document.removeEventListener('visibilitychange', onHide);
			dashData.keep();
			void dashData.want('glance', []);
			for (const stop of stops) stop();
		};
	});

	/* ---- brand by brand ---- */

	const picked = $derived(brands.ordered.filter((b) => brands.picked.includes(b.id)));
	const ids = $derived(picked.map((b) => b.id));
	const outdated = $derived(dashData.outdated(ids, now));
	const DAY_MS = 24 * 3_600_000;
	/** How far back the usual day's views go, with the day it is held against and one to spare. */
	const DAYS_MS = (USUAL_DAYS + 2) * DAY_MS;
	// Read newest first: a brand's last uploads show while the days its usual is made of still come in.
	$effect(() => void dashData.want('glance', ids, Date.now() - Math.max(usualDays * DAY_MS, DAYS_MS)));
	const ready = $derived(accounts.list.length > 0 && ids.some((id) => dashData.reached([id], now - hours * 3_600_000)));
	/** Every upload as the extensions are told of it, by its id. */
	type Job = { product: string; titles: string[]; campaign: boolean; submission: string };
	const jobs = $derived.by(() => {
		const found = new Map<string, Job>();
		for (const t of dashData.targets) {
			const job = found.get(t.job) ?? { product: (t.product ?? '').trim(), titles: t.jobTitle ? [t.jobTitle] : [], campaign: false, submission: t.submission || t.job };
			if (t.title && t.status !== 'failed' && t.status !== 'cancelled') job.titles.push(t.title);
			job.campaign ||= Boolean(t.jestr);
			found.set(t.job, job);
		}
		return found;
	});
	// Apart from what follows the clock: pairing thousands of samples is not for every half minute.
	const sets = $derived(
		picked.map((brand) => {
			const set = brandSet(
				dashData,
				brand.id,
				(p) => accounts.forBrand(p, brand.id),
				(p) => !accounts.forBrand(p, brand.id) && !brands.multiple && accounts.forPlatform(p).length <= 1,
				hiddenVideos.marks,
				brands.multiple,
				gonePosts.posts,
				videoChanges.pulled
			);
			const edge = dashData.edge([brand.id]);
			const targets = brands.multiple ? dashData.targets.filter((t) => t.brand === brand.id) : dashData.targets;
			const { nodes } = projectNodes(
				set.uploads.filter((r) => r.at >= edge),
				set.away,
				targets,
				projectPlaces.places,
				gonePosts.posts,
				brand.id
			);
			return { brand, ...set, projects: nodes.map((node) => ({ node, acted: actedProject(brand.id, node) })) };
		})
	);

	/** A project as the extensions know a video: with every upload of it. */
	function actedProject(brand: string, node: ProjectNode): ActedVideo {
		const releases = node.submissions.filter((sub) => sub.live).flatMap((sub) => sub.uploads);
		const known = [...new Set(releases.map((u) => u.job))].filter((job) => jobs.has(job));
		const byHand = releases.filter((u) => !jobs.has(u.job)).map((u) => u.title);
		return {
			brand,
			title: node.release.title,
			uploads: [
				...known.map((job) => ({ job, product: jobs.get(job)!.product, titles: jobs.get(job)!.titles })),
				...(byHand.length ? [{ job: '', product: node.name, titles: byHand }] : [])
			],
			campaign: known.some((job) => jobs.get(job)!.campaign),
			posts: releases.flatMap((u) => Object.values(u.posts).flatMap((post) => (post ? [{ platform: post.platform, id: post.id }] : [])))
		};
	}

	const sections = $derived(
		sets.map(({ brand, uploads, followers, projects }) => {
			const since = now - hours * 3_600_000;
			const counting = dashData.reached([brand.id], now - usualDays * DAY_MS);
			const peers = counting ? peerGroups(uploads.filter((r) => inSpan(r, usualDays, now))) : new Map<string, Post[]>();
			const notes = new Map<string, ProjectNote>();
			// What an extension knows to be one project is one line here.
			const together = new Map<string, ProjectNode[]>();
			for (const { node, acted } of projects) {
				// An older one is listed once its every number is in.
				if (!counting && !outSince(node, since, now)) continue;
				const note = extensionProjectNote(acted, now);
				if (note) notes.set(node.key, note);
				const key = note?.same ? `same:${note.same}` : node.key;
				together.set(key, [...(together.get(key) ?? []), node]);
			}
			const nodes = [...together.values()].map(oneProject);
			const recent = nodes.filter((node) => outSince(node, since, now));
			const kept = nodes.filter((node) => !recent.includes(node) && notes.get(node.key)?.keep);
			return {
				brand,
				projects: projectRows(recent, peers, since, now),
				kept: projectRows(kept, peers, since, now),
				nodes,
				notes,
				/** The days asked about are in; the ones its usual is the middle of; the ones a usual day is. */
				listed: dashData.reached([brand.id], since),
				counting,
				usualLook: dashData.lookBack([brand.id], now - usualDays * DAY_MS, now),
				day: dashData.reached([brand.id], now - DAYS_MS) ? dayGain(uploads, followers, now) : null,
				dayLook: dashData.lookBack([brand.id], now - DAYS_MS, now),
				last: lastOut(uploads, now)
			};
		})
	);
	type Section = (typeof sections)[number];
	/** Every brand's older projects an extension keeps, the first to stop on top; nothing is added up. */
	const older = $derived(
		sections
			.flatMap((s) => s.kept.map((row) => ({ s, row, note: s.notes.get(row.key)! })))
			.sort((x, y) => (x.note.until ?? Infinity) - (y.note.until ?? Infinity) || y.row.at - x.row.at)
	);
	const MOST_OLDER = 8;
	let allOlder = $state(false);

	/* ---- what goes out next ---- */

	const AHEAD_MS = 48 * 3_600_000;
	const planned = $derived(dashData.reached(ids, now));
	const coming = $derived(comingUp(dashData.targets, brands.multiple ? ids : [...ids, ''], now, Infinity));
	const brandOf = (n: NextUp) => n.brand || (ids[0] ?? '');
	/** How many of a scheduled project's submissions are out, those with a post still to come left aside. */
	function outAlready(row: ProjectAhead, brand: string): number {
		const s = sections.find((x) => x.brand.id === brand);
		const waiting = new Set(row.uploads.map((n) => n.job));
		const keyOf = (node: ProjectNode) => s?.notes.get(node.key)?.same ?? (node.named ? looseName(node.name) : node.key);
		return (s?.nodes ?? [])
			.filter((node) => `${brand}:${keyOf(node)}` === row.key)
			.flatMap((node) => node.submissions)
			.filter((sub) => isOut(sub, now) && !sub.uploads.some((u) => waiting.has(u.job))).length;
	}
	/** A project by project, as above: an extension's word for it, else its name. */
	const ahead = $derived.by(() => {
		const notes = new Map<string, ProjectNote | null>();
		for (const n of coming) {
			if (notes.has(n.job)) continue;
			const job = jobs.get(n.job);
			const acted = { brand: brandOf(n), title: n.title, uploads: job ? [{ job: n.job, product: job.product, titles: job.titles }] : [], campaign: job?.campaign ?? false, posts: [] };
			notes.set(n.job, extensionProjectNote(acted, now));
		}
		const keyOf = (n: NextUp) => `${brandOf(n)}:${notes.get(n.job)?.same ?? (looseName(n.product) || n.job)}`;
		return (
			projectsAhead(coming, keyOf)
				.map((row) => {
					const brand = brandOf(row.uploads[0]);
					const coming = new Set(row.uploads.map((n) => jobs.get(n.job)?.submission ?? n.job)).size;
					return { row, brand, note: notes.get(row.uploads[0].job) ?? null, coming, all: dashData.whole([brand]) ? coming + outAlready(row, brand) : null };
				})
				// Further ahead only what an extension says still runs.
				.filter(({ row, note }) => row.at <= now + AHEAD_MS || note?.keep)
		);
	});
	const later = $derived(ahead.some(({ row }) => row.at > now + AHEAD_MS));
	const MOST_AHEAD = 8;
	let allAhead = $state(false);
	const quiet = $derived(picked.filter((b) => !coming.some((n) => brandOf(n) === b.id && n.at <= now + AHEAD_MS)));
	/** The pictures of uploads YouTube holds already. */
	const shots = $derived(new Map(sets.flatMap((s) => s.uploads.filter((r) => r.job && r.thumb).map((r) => [r.job, r] as const))));

	/* ---- the columns ---- */

	/** A column per platform any of them is on, the same in every brand. */
	const listed = $derived(sections.flatMap((s) => [...s.projects, ...s.kept]));
	const slots = $derived(
		STAT_PLATFORMS.filter(
			(p) =>
				listed.some((row) => [...row.recent, ...row.earlier].some((sub) => sub.posts.some((x) => x.post.platform === p))) ||
				ahead.some(({ row }) => row.platforms.some((x) => x.platform === p))
		)
	);
	/** A platform's mark is a pile of one per post, up to this many; every column leaves room for the highest. */
	const MOST_STACKED = 3;
	const PILE_STEP = 4;
	const pileSize = (n: number) => 14 + (n - 1) * PILE_STEP;
	const stack = $derived(Math.min(MOST_STACKED, Math.max(1, ...listed.flatMap((row) => row.platforms.map((p) => p.posts)), ...ahead.flatMap(({ row }) => row.platforms.map((p) => p.posts)))));
	/** A column per figure the extensions give; without any, one for the curve. */
	const facts = $derived(
		Math.max(0, ...sections.flatMap((s) => [...s.notes.values()].map((note) => note.facts.length)), ...ahead.map(({ note }) => note?.facts.length ?? 0))
	);

	/** The projects opened, by brand and key; folded at first. */
	let opened = $state<Record<string, boolean>>({});
	const openKey = (brand: string, row: ProjectRow) => `${brand}:${row.key}`;

	const several = $derived(picked.length > 1);
	const nameOf = (id: string) => brands.byId(id)?.name ?? '';

	/* ---- what went wrong ---- */

	const PROBLEMS = 3;
	const problems = $derived(attention.items.slice(0, PROBLEMS));

	function openTodo(event: MouseEvent) {
		// Spreads from the sidebar's card, as a press there does.
		event.stopPropagation();
		const tile = document.getElementById('todo-tile')?.getBoundingClientRect();
		todoPanel.toggle(tile ? tile.top + tile.height / 2 : 40);
	}

	const boxes = $derived(extensionDashboardBoxes());

	/* ---- words ---- */

	const whole = (n: number) => n.toLocaleString();
	const signed = (n: number) => (n > 0 ? `+${whole(n)}` : n < 0 ? `−${whole(-n)}` : '±0');
	/** A video's pictures come 16:9; a Short's is the upright middle of it. */
	let dead = $state<string[]>([]);

	const markOf = (j: Judgement) => (j.verdict && j.usual !== null && j.usual > 0 ? j.verdict : null);
	const NO_USUAL = 'Too few of its videos were read at that age for a usual';
	function platformTitle({ post, judgement: j }: { post: Post; judgement: Judgement }): string {
		const name = PLATFORMS[post.platform].label;
		const parts = [`${name}: ${post.views === null ? 'views not read yet' : `${whole(post.views)} views`}, out for ${spanWords(now - post.at)}`];
		if (post.trial) parts.push('A trial reel, so there is nothing usual to hold it against');
		else if (j.usual !== null) parts.push(`Usual at that age: ${whole(Math.round(j.usual))}, the middle of ${j.peers} videos`);
		else parts.push(NO_USUAL);
		return parts.join('\n');
	}
	function platformSum({ platform, views, posts, judgement: j }: PlatformViews): string {
		const name = PLATFORMS[platform].label;
		const of = posts > 1 ? `, ${posts} posts together` : '';
		const usual = j.usual !== null ? `Usual at their age: ${whole(Math.round(j.usual))}` : NO_USUAL;
		return `${name}: ${views === null ? 'views not read yet' : `${whole(views)} views`}${of}\n${usual}`;
	}
	function standingTitle(v: { standing: Standing; overall: Overall }): string {
		const o = v.overall;
		if (v.standing === 'trial') return 'Trial reels reach non-followers only: there is nothing usual to hold one against.';
		if (o.ratio === null) return `Too few videos of the last ${usualDays} days were read at this age for a usual.`;
		const names = (list: typeof o.counted) => [...new Set(list)].map((p) => PLATFORMS[p].label).join(', ');
		const left = o.left.length ? `\nWithout ${names(o.left)}: no usual there yet.` : '';
		const early = v.standing === 'few' ? '\nThat is too few for a verdict: a handful more or less would change it.' : '';
		return `${whole(o.views)} views, where ${whole(Math.round(o.usual))} are usual at the same age (${names(o.counted)}).${left}${early}`;
	}
	const statsHref = (v: SubmissionRow) => `${base}/stats?find=${encodeURIComponent(v.release.title)}`;
	/** The project's picture is its newest submission's. */
	const newest = (row: ProjectRow) => row.recent[0] ?? row.earlier[0];
	const projectName = (row: ProjectRow) => productLabel(row.node.name);
</script>

{#snippet shot(r: SubmissionRow['release'])}
	<span class="shot" class:upright={r.kind === 'short'} aria-hidden="true">
		{#if r.thumb && !dead.includes(r.thumb)}
			<img src={r.thumb} alt="" loading="lazy" onerror={() => (dead = [...dead, r.thumb])} />
		{/if}
	</span>
{/snippet}

<!-- A platform's mark, piled up towards the lower right for as many posts as there are on it. -->
{#snippet pile(platform: PlatformId, posts: number)}
	{@const n = Math.min(MOST_STACKED, posts)}
	<span class="pile" style:--own="{pileSize(n)}px" role="img" aria-label="{PLATFORMS[platform].label}{posts > 1 ? `, ${posts} posts` : ''}">
		{#each { length: n } as _, i (i)}
			<span style:right="{(n - 1 - i) * PILE_STEP}px" style:top="{i * PILE_STEP}px"><PlatformIcon {platform} size={14} /></span>
		{/each}
	</span>
{/snippet}

{#snippet figures(note: ProjectNote)}
	<span class="facts">
		{#each { length: facts } as _, i (i)}
			{@const fact = note.facts[i]}
			<span class="fact {fact?.tone ?? ''}" title={fact?.title}>
				{#if fact}
					<b class="n">{fact.value}</b>
					<i>{fact.words}</i>
					{#if fact.share !== undefined}<span class="meter"><span style:width="{Math.max(fact.share ? 2 : 0, fact.share * 100)}%"></span></span>{/if}
					{#if fact.doubt}<i class="doubt">{fact.doubt}</i>{/if}
				{/if}
			</span>
		{/each}
	</span>
{/snippet}

{#snippet verdict(v: { standing: Standing; overall: Overall }, counting: boolean)}
	{#if !counting}
		<span class="standing">…</span>
	{:else}
		<span class="standing {v.standing}" title={standingTitle(v)}>
			{#if v.standing === 'over' || v.standing === 'average' || v.standing === 'under'}
				<svg viewBox="0 0 16 16" width="13" height="13" fill="none" aria-hidden="true">
					<path d={TREND[v.overall.verdict ?? 'none']} />
				</svg>
			{/if}
			{STANDING_WORDS[v.standing]}
			{#if v.overall.ratio !== null && v.standing !== 'few'}<em class="n">{changeWords(v.overall.ratio)}</em>{/if}
		</span>
	{/if}
{/snippet}

<!-- A project: its line, and under it once opened a line per submission. -->
{#snippet project(s: Section, row: ProjectRow)}
	{@const key = openKey(s.brand.id, row)}
	{@const open = opened[key] ?? false}
	{@const name = projectName(row)}
	{@const top = newest(row)}
	{@const note = s.notes.get(row.key)}
	{@const counted = row.recent.length ? row.recent : row.earlier}
	{@const room = !row.recent.length && dashData.whole([s.brand.id]) ? note?.room : undefined}
	{@const of = row.recent.length + row.earlier.length}
	{@const look = dashData.look(s.brand.id, counted[counted.length - 1].at, now)}
	<button
		class="row project"
		class:open
		class:old={look === 'old'}
		class:lit={look === 'lit'}
		class:uold={s.usualLook === 'old'}
		class:ulit={s.usualLook === 'lit'}
		aria-expanded={open}
		onclick={() => (opened = { ...opened, [key]: !open })}
	>
		<svg class="chev" viewBox="0 0 16 16" width="12" height="12" fill="none" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5" /></svg>
		{@render shot(top.release)}
		<span class="what">
			<span class="title" title={row.node.name || `${top.release.title}\nIt has no project name, so this is its title`}>{name || top.release.title}</span>
			<span class="when" title={new Date(row.at).toLocaleString()}>
				{whenWords(row.at, now)}{#if room}{@render left(room)}{:else if of > 1}&nbsp;· <span title={counted.length < of ? `The numbers are of the ${counted.length} that went out in the last ${hours} hours; open it for the others` : 'The numbers are of all of them'}>{counted.length}/{of} submissions</span>{/if}{#if several}&nbsp;· {s.brand.name}{/if}
			</span>
		</span>
		{#if note}
			{@render figures(note)}
		{:else}
			<span class="spark">{#if counted.length === 1 && !open}<ViewsCurve curves={counted[0].curves} />{/if}</span>
		{/if}
		<span class="platforms">
			{#each slots as p (p)}
				{@const mine = row.platforms.find((x) => x.platform === p)}
				<span class="slot">
					{#if mine}
						<span class="count" title={platformSum(mine)}>
							{@render pile(p, mine.posts)}
							<span class="n num {markOf(mine.judgement) ?? ''}">{mine.views === null ? '—' : whole(mine.views)}</span>
						</span>
					{/if}
				</span>
			{/each}
		</span>
		<span class="views">
			<span><b class="n num">{row.views === null ? '—' : whole(row.views)}</b> <i>views</i></span>
			{#if row.recent.length && row.earlier.length && row.allViews !== null}
				<i class="n with" title="All of the project's submissions together">{whole(row.allViews)} with {row.earlier.length} earlier</i>
			{/if}
		</span>
		{@render verdict(row, s.counting)}
	</button>
	{#if open}
		{#each [...row.recent, ...row.earlier] as sub (sub.release.key)}
			{@const before = row.recent.length > 0 && !row.recent.includes(sub)}
			{@const subLook = dashData.look(s.brand.id, sub.at, now)}
			<article
				class="row sub"
				class:old={subLook === 'old'}
				class:lit={subLook === 'lit'}
				class:uold={s.usualLook === 'old'}
				class:ulit={s.usualLook === 'lit'}
			>
				{@render shot(sub.release)}
				<div class="what">
					<a
						class="title"
						href={statsHref(sub)}
						onclick={() => brands.pickFor('dashboard', s.brand.id)}
						title="{sub.release.title}&#10;Open it on Stats">{sub.release.title}</a
					>
					<span class="when" title={new Date(sub.at).toLocaleString()}>
						{#if row.node.submissions.length > 1}Submission {sub.n} ·&nbsp;{/if}{whenWords(sub.at, now)}{#if before}&nbsp;· not counted above{/if}
					</span>
				</div>
				<span class="spark"><ViewsCurve curves={sub.curves} /></span>
				<div class="platforms">
					{#each slots as p (p)}
						<span class="slot">
							{#each sub.posts.filter((x) => x.post.platform === p) as x (x.post.id)}
								<a class="count" href={x.post.url || undefined} target="_blank" rel="noopener noreferrer" title={platformTitle(x)}>
									{@render pile(p, 1)}
									<span class="n num {markOf(x.judgement) ?? ''}">{x.post.views === null ? '—' : whole(x.post.views)}</span>
								</a>
							{/each}
						</span>
					{/each}
				</div>
				<span class="views"><span><b class="n num">{sub.views === null ? '—' : whole(sub.views)}</b> <i>views</i></span></span>
				{@render verdict(sub, s.counting)}
			</article>
		{/each}
	{/if}
{/snippet}

<!-- A project still to go out: when, where, and what the extensions say of it. -->
{#snippet scheduled({ row, brand, note, coming, all }: (typeof ahead)[number])}
	{@const key = `ahead:${row.key}`}
	{@const open = opened[key] ?? false}
	{@const first = row.uploads[0]}
	{@const name = productLabel(first.product)}
	<button class="row project" class:open aria-expanded={open} onclick={() => (opened = { ...opened, [key]: !open })}>
		<svg class="chev" viewBox="0 0 16 16" width="12" height="12" fill="none" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5" /></svg>
		{@render waitingShot(first.job)}
		<span class="what">
			<span class="title" title={first.product || `${first.title}\nIt has no project name, so this is its title`}>{name || first.title}</span>
			<span class="when" title={new Date(row.at).toLocaleString()}>
				{whenWords(row.at, now)}{@render tooLate(row.at, note)}{#if (all ?? coming) > 1}&nbsp;· <span title={all === null ? undefined : `${coming} still to go out, ${all - coming} out already`}>{coming}{#if all !== null}/{all}{/if} submissions</span>{/if}{#if all !== null && note?.room}{@render left(note.room)}{/if}{#if several}&nbsp;· {nameOf(brand)}{/if}
			</span>
		</span>
		{#if note}{@render figures(note)}{:else}<span class="spark"></span>{/if}
		{@render going(row.platforms)}
	</button>
	{#if open}
		{#each row.uploads as n (n.key)}
			<article class="row sub">
				{@render waitingShot(n.job)}
				<div class="what">
					<a class="title" href="{base}/log/upload?job={n.job}" title="{n.title}&#10;Open the upload">{n.title}</a>
					<span class="when" title={new Date(n.at).toLocaleString()}>{whenWords(n.at, now)}{@render tooLate(n.at, note)}</span>
				</div>
				<span class="spark"></span>
				{@render going(n.platforms.map((platform) => ({ platform, posts: 1 })))}
			</article>
		{/each}
	{/if}
{/snippet}

{#snippet left(room: NonNullable<ProjectNote['room']>)}
	&nbsp;· <span class:full={room.none} title={room.title}>{room.text}</span>
{/snippet}

{#snippet waitingShot(job: string)}
	{@const release = shots.get(job)}
	{#if release}{@render shot(release)}{:else}<span class="shot upright" aria-hidden="true"></span>{/if}
{/snippet}

{#snippet tooLate(at: number, note: ProjectNote | null)}
	{#if note?.until !== undefined && at >= note.until}<b class="late" title="By then it has probably stopped paying">, too late</b>{/if}
{/snippet}

{#snippet going(platforms: ProjectAhead['platforms'])}
	<span class="platforms">
		{#each slots as p (p)}
			{@const mine = platforms.find((x) => x.platform === p)}
			<span class="slot">{#if mine}<span class="count">{@render pile(p, mine.posts)}</span>{/if}</span>
		{/each}
	</span>
{/snippet}

<div class="page">
	<h1 class="hidden">Dashboard</h1>
	<OutdatedTab old={outdated} what="Numbers" readAt={dashData.readAt(ids)} {now} updating={dashData.loading} />

	{#if problems.length}
		<section class="problems" class:bad={attention.failed > 0} aria-label="Needs attention">
			<ul>
				{#each problems as item, i (item.key || i)}
					<li class={item.level}>
						<span class="bang" aria-hidden="true">!</span>
						{#if item.job}
							<a href="{base}/log/upload?job={item.job}">{item.text}</a>
						{:else}
							<span>{item.text}</span>
						{/if}
						{#if item.brand && brands.multiple}<em>{nameOf(item.brand)}</em>{/if}
					</li>
				{/each}
			</ul>
			{#if !phone.current}
				<button onclick={openTodo}>
					{attention.items.length > PROBLEMS ? `All ${attention.items.length} in To finish` : 'Open To finish'}
				</button>
			{/if}
		</section>
	{/if}

	<div class="columns" class:boxed={boxes.length > 0}>
		<section class="card recent" aria-label="Projects">
			<div class="hours" role="group" aria-label="How far back">
				{#each GLANCE_HOURS as h (h)}
					<button aria-pressed={hours === h} onclick={() => pickHours(h)}>{h} hours</button>
				{/each}
			</div>

			{#if !ready}
				<p class="empty">{dashData.error ? `The numbers could not be read: ${dashData.error}` : 'Reading the numbers…'}</p>
			{:else}
				<div class="list" style:--slots={Math.max(1, slots.length)} style:--facts={Math.max(1, facts)} style:--pile="{pileSize(stack)}px">
					{#each sections as s (s.brand.id)}
						<div class="brandhead">
							{#if s.day}
							<p class="day" class:old={s.dayLook === 'old'} class:lit={s.dayLook === 'lit'}>
								<span title="Views {s.brand.name}'s public videos gained in the last 24 hours, by flock's own reads.{s.day.usual === null ? '' : ` A usual day: ${whole(Math.round(s.day.usual))}, the middle of the ${USUAL_DAYS} days before`}">
									<b class="n">{signed(s.day.views)}</b> views in 24h
									{#if s.day.ratio !== null}<em class="n">{changeWords(s.day.ratio)} vs a usual day</em>{/if}
								</span>
								{#if s.day.followers !== null}
									<span title="How far the follower counts of its accounts moved in the last 24 hours">
										<b class="n">{signed(s.day.followers)}</b> {Math.abs(s.day.followers) === 1 ? 'follower' : 'followers'}
									</span>
								{/if}
							</p>
							{:else}
								<p class="day">…</p>
							{/if}
						</div>
						{#each s.projects as row (row.key)}
							{@render project(s, row)}
						{:else}
							<p class="none">
								{#if !s.listed}Reading…{:else}Nothing{#if several}&nbsp;of {s.brand.name}{/if} went out in the last {hours} hours{#if s.last !== null}; the last one did {spanWords(now - s.last)} ago{/if}.{/if}
							</p>
						{/each}
					{/each}
					<h4>
						Scheduled
						<span>the next 48 hours{#if later}, and later ones while their campaign pays{/if}</span>
						<a class="more" href="{base}/calendar">Calendar</a>
					</h4>
					{#if !planned}
						<p class="none">Reading the schedule…</p>
					{:else}
						{#each allAhead ? ahead : ahead.slice(0, MOST_AHEAD) as a (a.row.key)}
							{@render scheduled(a)}
						{/each}
						{#if ahead.length > MOST_AHEAD}
							<button class="all" onclick={() => (allAhead = !allAhead)}>{allAhead ? 'Show fewer' : `Show ${ahead.length - MOST_AHEAD} more`}</button>
						{/if}
						{#if quiet.length}
							<p class="none">Nothing in the next 48 hours{#if several}&nbsp;for {quiet.map((b) => b.name).join(', ')}{/if}.</p>
						{/if}
					{/if}
					{#if older.length}
						<h4>{older[0].note.keep} <span>nothing new in the last {hours} hours</span></h4>
						{#each allOlder ? older : older.slice(0, MOST_OLDER) as { s, row } (openKey(s.brand.id, row))}
							{@render project(s, row)}
						{/each}
						{#if older.length > MOST_OLDER}
							<button class="all" onclick={() => (allOlder = !allOlder)}>{allOlder ? 'Show fewer' : `Show ${older.length - MOST_OLDER} more`}</button>
						{/if}
					{/if}
				</div>
				<p class="foot">
					A project's line counts what went out in the last {hours} hours; open it for every submission. Views are each platform's own counters. Sums, gains, "usual" and the verdicts are flock's arithmetic over them, not figures any
					platform reports: usual is the middle of the brand's other videos of the same kind at the same age, from the last {usualDays} days,
					and average is within 20 % of it.
					<a href="{base}/stats">Every video on Stats</a>
				</p>
			{/if}
		</section>

		{#if boxes.length}
		<div class="side">
			{#each boxes as box (box.id)}
				<section class="card" aria-labelledby="box-{box.id}">
					<header class="head">
						<h2 id="box-{box.id}">{box.label}</h2>
						{#if box.link}<a class="more" href="{base}{box.link.href}">{box.link.label}</a>{/if}
					</header>
					<box.Box brands={picked.map((b) => b.id)} {now} />
				</section>
			{/each}
		</div>
		{/if}
	</div>
</div>

<style>
	.page {
		/* Under the usual; amber on this page is for what is running out. */
		--under: #e27d7d;
		container-type: inline-size;
		display: grid;
		gap: 18px;
	}

	.hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}

	.n {
		font-variant-numeric: tabular-nums;
	}

	em,
	i {
		font-style: normal;
	}

	/* Read on the last visit: the numbers and the curves dim until fresh ones are in (never a platform's mark). */
	.row.old .num,
	.row.old .spark,
	.row.uold .standing,
	.day.old b,
	.day.old em {
		opacity: 0.5;
	}

	/* Just read again: they light up and cool down, as Settings → Other → Loading says (app.css). */
	.row.lit .num,
	.row.ulit .standing,
	.day.lit b,
	.day.lit em {
		border-radius: 5px;
		animation: var(--glow-font), var(--glow-back);
	}

	.row.lit .spark {
		border-radius: 6px;
		animation: var(--glow-back);
	}

	.columns {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-items: start;
		gap: 18px;
	}

	.columns.boxed {
		grid-template-columns: minmax(0, 1fr) 360px;
	}

	.side {
		display: grid;
		gap: 18px;
		min-width: 0;
	}

	.card {
		min-width: 0;
		padding: 16px 20px 18px;
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 6px 18px;
		margin-bottom: 12px;
	}

	h2 {
		font-size: 16px;
	}

	.more {
		margin-left: auto;
		font-size: 12.5px;
		color: var(--text-dim);
	}

	.none a {
		color: var(--text-dim);
	}

	.more:hover,
	.foot a:hover,
	.none a:hover {
		color: var(--text);
	}

	.empty,
	.none {
		margin: 0;
		font-size: 13px;
		color: var(--text-dim);
	}

	/* ---- what went wrong ---- */

	.problems {
		--tone: var(--warn);
		display: flex;
		align-items: center;
		gap: 16px;
		padding: 10px 12px 10px 16px;
		border: 1px solid color-mix(in srgb, var(--tone) 55%, transparent);
		border-radius: var(--radius);
		background: color-mix(in srgb, var(--tone) 8%, var(--surface));
	}

	.problems.bad {
		--tone: var(--danger);
	}

	.problems ul {
		display: grid;
		flex: 1;
		gap: 5px;
		min-width: 0;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.problems li {
		display: flex;
		align-items: baseline;
		gap: 10px;
		font-size: 13.5px;
	}

	.problems li a {
		color: var(--text);
	}

	.problems em {
		color: var(--text-dim);
		font-size: 12.5px;
	}

	.bang {
		flex: none;
		width: 18px;
		height: 18px;
		border-radius: 50%;
		background: var(--warn);
		color: var(--bg);
		font-size: 12px;
		font-weight: 800;
		line-height: 18px;
		text-align: center;
	}

	li.error .bang {
		background: var(--danger);
	}

	.problems button {
		flex: none;
		padding: 7px 12px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		font-size: 13px;
	}

	.problems button:hover {
		border-color: var(--text-faint);
	}

	/* ---- the projects ---- */

	.hours {
		position: absolute;
		top: 12px;
		right: 20px;
		display: flex;
		padding: 2px;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
	}

	.hours button {
		padding: 4px 10px;
		border-radius: 6px;
		font-size: 12.5px;
		color: var(--text-dim);
	}

	.hours button:hover {
		color: var(--text);
	}

	.hours button[aria-pressed='true'] {
		background: var(--accent-grad-soft);
		color: var(--text);
	}

	/* One grid for every brand, so a platform's numbers stand under each other. */
	.list {
		display: grid;
		grid-template-columns:
			12px 44px minmax(0, 1fr) repeat(var(--facts), minmax(max-content, auto)) repeat(var(--slots), max-content)
			max-content max-content;
		column-gap: 16px;
	}

	.recent {
		position: relative;
		container-type: inline-size;
	}

	.brandhead,
	.row,
	.all,
	h4,
	.list > .none {
		grid-column: 1 / -1;
	}

	.brandhead {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 2px 20px;
		padding: 16px 0 6px;
	}

	/* Beside the hours. */
	.brandhead:first-child,
	.recent > .empty {
		min-height: 30px;
		padding: 0 170px 6px 0;
	}

	h4 {
		display: flex;
		align-items: baseline;
		margin: 0;
		padding: 24px 0 8px;
		font-size: 14px;
		font-weight: 600;
	}

	.all {
		justify-self: start;
		padding: 10px 0 0;
		font-size: 12.5px;
		text-decoration: underline;
		color: var(--text-dim);
	}

	.all:hover {
		color: var(--text);
	}

	h4 span {
		margin-left: 8px;
		font-weight: 400;
		color: var(--text-dim);
	}

	.day {
		display: flex;
		flex-wrap: wrap;
		gap: 2px 20px;
		margin: 0;
		font-size: 13px;
		color: var(--text-dim);
	}

	.day b {
		color: var(--text);
	}

	.day em {
		margin-left: 6px;
		color: var(--text-faint);
	}

	.list > .none {
		padding: 8px 0 6px;
		border-top: 1px solid var(--border);
	}

	.row {
		display: grid;
		grid-template-columns: subgrid;
		align-items: center;
		padding: 8px 0;
		border-top: 1px solid var(--border);
		text-align: left;
	}

	.project {
		width: 100%;
		border-radius: 0;
		font: inherit;
		color: inherit;
		cursor: pointer;
	}

	.project:hover,
	.project.open {
		background: var(--surface-2);
	}

	.chev {
		justify-self: end;
		color: var(--text-faint);
		transition: rotate 0.15s;
	}

	.project:hover .chev {
		color: var(--text);
	}

	.open .chev {
		rotate: 90deg;
	}

	/* A submission under its project: its picture where the project's is. */
	.sub {
		border-top-color: transparent;
		background: color-mix(in srgb, var(--surface-2) 55%, transparent);
	}

	.sub .shot {
		grid-column: 2;
	}

	.sub .title {
		font-size: 13.5px;
		font-weight: 450;
	}

	.sub .views b {
		font-size: 14.5px;
	}

	/* What an extension says of the project (`projectNote`). */
	.facts {
		display: contents;
	}

	.fact {
		display: grid;
		gap: 1px;
		min-width: 84px;
	}

	.fact b {
		font-size: 14.5px;
		font-weight: 600;
	}

	.fact i {
		font-size: 12px;
		white-space: nowrap;
		color: var(--text-dim);
	}

	.fact.soon b {
		color: var(--warn);
	}

	.fact.faint b {
		font-weight: 500;
		color: var(--text-dim);
	}

	.fact .doubt {
		color: var(--warn);
	}

	.meter {
		display: block;
		height: 3px;
		margin-top: 2px;
		overflow: hidden;
		border-radius: 2px;
		background: var(--surface-3);
	}

	.meter span {
		display: block;
		height: 100%;
		border-radius: 2px;
		background: var(--purple);
	}

	.spark {
		grid-column: span var(--facts);
	}

	.shot {
		display: block;
		justify-self: center;
		width: 44px;
		height: 25px;
		overflow: hidden;
		border-radius: 5px;
		background: var(--surface-3);
	}

	.shot.upright {
		width: 29px;
		height: 51px;
	}

	.shot img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}

	.what {
		display: grid;
		gap: 2px;
		min-width: 0;
	}

	.title {
		display: -webkit-box;
		overflow: hidden;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		color: var(--text);
		font-weight: 560;
		line-height: 1.4;
		text-decoration: none;
	}

	.project .title {
		font-size: 15px;
		font-weight: 600;
	}

	a.title:hover {
		text-decoration: underline;
		text-underline-offset: 3px;
	}

	.when {
		font-size: 12.5px;
		color: var(--text-dim);
	}

	.platforms {
		display: contents;
	}

	.slot {
		display: grid;
		gap: 3px;
	}

	.count {
		display: grid;
		grid-template-columns: var(--pile) minmax(0, 1fr);
		align-items: center;
		gap: 6px;
		color: var(--text);
		font-size: 13.5px;
		text-decoration: none;
	}

	/* Coloured by how it stands against the usual: green over, red under, grey about it or not known. */
	.count .num {
		text-align: right;
		color: var(--text-dim);
	}

	.count .num.ahead {
		color: var(--ok);
	}

	.count .num.behind {
		color: var(--under);
	}

	.pile {
		position: relative;
		width: var(--pile);
		height: var(--own);
	}

	/* Each lies on the one before, parted by an edge in the page's colour. */
	.pile span {
		position: absolute;
		display: block;
		height: 14px;
	}

	.pile span + span {
		filter: drop-shadow(-1.2px -1.2px 0 var(--surface));
	}

	.full {
		color: var(--text-faint);
	}

	.late {
		font-weight: 500;
		color: var(--warn);
	}

	.count[href]:hover .num {
		text-decoration: underline;
		text-underline-offset: 3px;
	}

	svg path {
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	/* `.count svg path` would paint the platforms' filled marks too: they keep their own. */
	.count :global(svg.icon path) {
		stroke: none;
	}

	.views {
		display: grid;
		text-align: right;
		white-space: nowrap;
	}

	.views b {
		font-size: 17px;
		font-weight: 640;
	}

	.views i {
		font-size: 12px;
		color: var(--text-dim);
	}

	.standing {
		--tone: var(--text-dim);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		padding: 4px 10px;
		border: 1px solid color-mix(in srgb, var(--tone) 45%, transparent);
		border-radius: 999px;
		background: color-mix(in srgb, var(--tone) 10%, transparent);
		font-size: 13px;
		font-weight: 600;
		white-space: nowrap;
	}

	.standing svg {
		color: var(--tone);
	}

	.standing.over {
		--tone: var(--ok);
	}

	.standing.under {
		--tone: var(--under);
	}

	.standing.few,
	.standing.unknown,
	.standing.trial {
		border-style: dashed;
		background: none;
		font-weight: 500;
		color: var(--text-dim);
	}

	.standing em {
		font-weight: 500;
		color: var(--text-dim);
	}

	.foot {
		margin: 16px 0 0;
		max-width: 110ch;
		font-size: 12px;
		line-height: 1.55;
		color: var(--text-faint);
	}

	.foot a {
		color: var(--text-dim);
	}

	/* ---- narrower ---- */

	@container (max-width: 1180px) {
		.columns.boxed {
			grid-template-columns: minmax(0, 1fr);
		}

		.side {
			grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
			align-items: start;
		}
	}

	/* The platforms on a line of their own, for the name to have room. */
	@container (max-width: 1120px) {
		.list {
			grid-template-columns: 12px 44px minmax(0, 1fr) repeat(var(--facts), minmax(max-content, auto)) max-content max-content;
		}

		.platforms {
			display: flex;
			flex-wrap: wrap;
			grid-row: 2;
			grid-column: 3 / -1;
			gap: 4px 20px;
			margin-top: 5px;
		}

		/* No columns to keep here: a pile takes its own width. */
		.count {
			grid-template-columns: max-content auto;
		}

		.pile {
			width: var(--own);
		}

		.slot:empty {
			display: none;
		}

		.chev,
		.what,
		.fact,
		.spark,
		.views,
		.standing {
			grid-row: 1;
		}

		.chev {
			grid-column: 1;
		}

		.what {
			grid-column: 3;
		}

		.shot {
			grid-row: 1 / 3;
			grid-column: 2;
		}
	}

	/* The numbers under the name. */
	@container (max-width: 700px) {
		.list {
			grid-template-columns: 10px 34px minmax(0, 1fr) max-content;
			column-gap: 10px;
		}

		.row {
			row-gap: 7px;
		}

		.shot {
			grid-row: 1;
			width: 34px;
			height: 20px;
		}

		.what {
			grid-column: 3 / -1;
		}

		.views {
			grid-row: 2;
			grid-column: 3;
			justify-items: start;
			text-align: left;
		}

		.standing {
			grid-row: 2;
			grid-column: 4;
		}

		.facts {
			display: flex;
			grid-row: 3;
			grid-column: 3 / -1;
			gap: 24px;
		}

		.spark {
			display: none;
		}

		.platforms {
			grid-row: 4;
			gap: 4px 10px;
			margin-top: 0;
		}

		.count {
			gap: 4px;
		}

	}

	@container (max-width: 760px) {
		.card {
			padding: 14px 14px 16px;
		}

		.side {
			grid-template-columns: minmax(0, 1fr);
		}

		.problems {
			align-items: flex-start;
		}
	}

	@media (max-width: 640px) {
		.page {
			gap: 12px;
			padding-top: 12px;
		}

		.columns,
		.side {
			gap: 12px;
		}

	}
</style>
