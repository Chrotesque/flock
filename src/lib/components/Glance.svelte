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
	import { videoChanges } from '$lib/stores/videochanges.svelte';
	import { brandSet } from '$lib/brandset';
	import { extensionDashboardBoxes } from '$lib/extensions';
	import { PLATFORMS } from '$lib/platforms';
	import { productLabel } from '$lib/product';
	import { subscribeReels, subscribeStats, subscribeTargets } from '$lib/repo';
	import { inSpan, peerGroups, readFilter, STAT_PLATFORMS, type Judgement, type Post } from '$lib/releases';
	import { changeWords, TREND } from '$lib/trend';
	import {
		comingUp,
		dayGain,
		dayTime,
		GLANCE_HOURS,
		lastOut,
		readHours,
		recentVideos,
		spanWords,
		STANDING_WORDS,
		tally,
		USUAL_DAYS,
		type GlanceHours,
		type RecentVideo
	} from '$lib/glance';

	/**
	 * The Dashboard, what flock opens on: how the last day or two of uploads
	 * is going against the usual, with exact views; what goes out next; what
	 * went wrong; and the extensions' boxes (extensions.ts `dashboardBox`).
	 * Everything about a single video, and every older one, is on Stats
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
	// Apart from what follows the clock: pairing thousands of samples is not for every half minute.
	const sets = $derived(
		picked.map((brand) => ({
			brand,
			...brandSet(
				dashData,
				brand.id,
				(p) => accounts.forBrand(p, brand.id),
				(p) => !accounts.forBrand(p, brand.id) && !brands.multiple && accounts.forPlatform(p).length <= 1,
				hiddenVideos.marks,
				brands.multiple,
				gonePosts.posts,
				videoChanges.pulled
			)
		}))
	);
	const sections = $derived(
		sets.map(({ brand, uploads, followers }) => {
			const edge = dashData.edge([brand.id]);
			const counting = dashData.reached([brand.id], now - usualDays * DAY_MS);
			const peers = counting ? peerGroups(uploads.filter((r) => inSpan(r, usualDays, now))) : new Map<string, Post[]>();
			return {
				brand,
				videos: recentVideos(uploads.filter((r) => r.at >= edge), peers, now - hours * 3_600_000, now),
				/** The days asked about are in; the ones its usual is the middle of; the ones a usual day is. */
				listed: dashData.reached([brand.id], now - hours * 3_600_000),
				counting,
				usualLook: dashData.lookBack([brand.id], now - usualDays * DAY_MS, now),
				day: dashData.reached([brand.id], now - DAYS_MS) ? dayGain(uploads, followers, now) : null,
				dayLook: dashData.lookBack([brand.id], now - DAYS_MS, now),
				last: lastOut(uploads, now)
			};
		})
	);
	const total = $derived(tally(sections.flatMap((s) => s.videos)));
	const totalled = $derived(sections.every((s) => s.counting));
	const totalLook = $derived(dashData.lookBack(ids, now - usualDays * DAY_MS, now));
	const count = $derived(sections.reduce((n, s) => n + s.videos.length, 0));
	/** A column per platform any of them is on, the same in every brand. */
	const slots = $derived(STAT_PLATFORMS.filter((p) => sections.some((s) => s.videos.some((v) => v.posts.some((x) => x.post.platform === p)))));

	/* ---- what goes out next ---- */

	const AHEAD_MS = 48 * 3_600_000;
	const MOST = 8;
	const planned = $derived(dashData.reached(ids, now));
	const next = $derived(comingUp(dashData.targets, brands.multiple ? picked.map((b) => b.id) : [...picked.map((b) => b.id), ''], now, now + AHEAD_MS));
	const quiet = $derived(picked.filter((b) => !next.some((n) => n.brand === b.id || (!n.brand && !brands.multiple))));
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
	function platformTitle({ post, judgement: j }: { post: Post; judgement: Judgement }): string {
		const name = PLATFORMS[post.platform].label;
		const parts = [`${name}: ${post.views === null ? 'views not read yet' : `${whole(post.views)} views`}, out for ${spanWords(now - post.at)}`];
		if (post.trial) parts.push('A trial reel, so there is nothing usual to hold it against');
		else if (j.usual !== null) parts.push(`Usual at that age: ${whole(Math.round(j.usual))}, the middle of ${j.peers} videos`);
		else parts.push('Too few of its videos were read at that age for a usual');
		return parts.join('\n');
	}
	function standingTitle(v: RecentVideo): string {
		const o = v.overall;
		if (v.standing === 'trial') return 'Trial reels reach non-followers only: there is nothing usual to hold one against.';
		if (o.ratio === null) return `Too few videos of the last ${usualDays} days were read at this age for a usual.`;
		const on = o.counted.map((p) => PLATFORMS[p].label).join(', ');
		const left = o.left.length ? `\nWithout ${o.left.map((p) => PLATFORMS[p].label).join(', ')}: no usual there yet.` : '';
		const early = v.standing === 'few' ? '\nThat is too few for a verdict: a handful more or less would change it.' : '';
		return `${whole(o.views)} views, where ${whole(Math.round(o.usual))} are usual at the same age (${on}).${left}${early}`;
	}
	const statsHref = (v: RecentVideo) => `${base}/stats?find=${encodeURIComponent(v.release.title)}`;
	const product = (v: RecentVideo) => productLabel(dashData.targets.find((t) => t.job === v.release.job)?.product ?? '');
</script>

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

	<div class="columns">
		<section class="card recent" aria-labelledby="recent-head">
			<header class="head">
				<h2 id="recent-head">Last uploads</h2>
				{#if ready && totalled && count > 0}
					<p class="sum" class:old={totalLook === 'old'} class:lit={totalLook === 'lit'}>
						<span class="c over"><b>{total.over}</b> over</span>
						<span class="c average"><b>{total.average}</b> average</span>
						<span class="c under"><b>{total.under}</b> under</span>
						{#if total.open}<span class="c open"><b>{total.open}</b> without a verdict yet</span>{/if}
					</p>
				{/if}
				<div class="hours" role="group" aria-label="How far back">
					{#each GLANCE_HOURS as h (h)}
						<button aria-pressed={hours === h} onclick={() => pickHours(h)}>{h} hours</button>
					{/each}
				</div>
			</header>

			{#if !ready}
				<p class="empty">{dashData.error ? `The numbers could not be read: ${dashData.error}` : 'Reading the numbers…'}</p>
			{:else}
				<div class="list" style:--slots={Math.max(1, slots.length)}>
					{#each sections as s (s.brand.id)}
						<div class="brandhead">
							{#if brands.multiple}<h3>{s.brand.name}</h3>{/if}
							{#if s.day}
							<p class="day" class:old={s.dayLook === 'old'} class:lit={s.dayLook === 'lit'}>
								<span title="Views its public videos gained in the last 24 hours, by flock's own reads.{s.day.usual === null ? '' : ` A usual day: ${whole(Math.round(s.day.usual))}, the middle of the ${USUAL_DAYS} days before`}">
									<b class="n">{signed(s.day.views)}</b> views in 24 h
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
						{#each s.videos as v (v.release.key)}
							{@const r = v.release}
							{@const name = product(v)}
							{@const look = dashData.look(s.brand.id, v.at, now)}
							<article class="row" class:old={look === 'old'} class:lit={look === 'lit'} class:uold={s.usualLook === 'old'} class:ulit={s.usualLook === 'lit'}>
								<a
									class="shot"
									class:upright={r.kind === 'short'}
									href={statsHref(v)}
									onclick={() => brands.pickFor('dashboard', s.brand.id)}
									tabindex="-1"
									aria-hidden="true"
								>
									{#if r.thumb && !dead.includes(r.thumb)}
										<img src={r.thumb} alt="" loading="lazy" onerror={() => (dead = [...dead, r.thumb])} />
									{/if}
								</a>
								<div class="what">
									<a class="title" href={statsHref(v)} onclick={() => brands.pickFor('dashboard', s.brand.id)} title="{r.title}&#10;Open it on Stats">
										{#if name}<span class="product">{name}</span>{/if}
										{r.title}
									</a>
									<span class="when" title={new Date(v.at).toLocaleString()}>{dayTime(v.at, now)} · {spanWords(now - v.at)} ago</span>
								</div>
								<span class="spark"><ViewsCurve curves={v.curves} /></span>
								<div class="platforms">
									{#each slots as p (p)}
										{@const mine = v.posts.filter((x) => x.post.platform === p)}
										<span class="slot">
											{#each mine as x (x.post.id)}
												{@const mark = markOf(x.judgement)}
												<a class="count" href={x.post.url || undefined} target="_blank" rel="noopener noreferrer" title={platformTitle(x)}>
													<PlatformIcon platform={p} size={14} />
													<span class="n num">{x.post.views === null ? '—' : whole(x.post.views)}</span>
													<svg class="mark {mark ?? 'none'}" viewBox="0 0 16 16" width="11" height="11" fill="none" aria-hidden="true">
														<path d={TREND[mark ?? 'none']} />
													</svg>
												</a>
											{/each}
										</span>
									{/each}
								</div>
								<span class="views"><b class="n num">{v.views === null ? '—' : whole(v.views)}</b> <i>views</i></span>
								{#if !s.counting}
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
							</article>
						{:else}
							<p class="none">
								{#if !s.listed}Reading…{:else}Nothing went out in the last {hours} hours{#if s.last !== null}; the last one did {spanWords(now - s.last)} ago{/if}.{/if}
							</p>
						{/each}
					{/each}
				</div>
				<p class="foot">
					Views are each platform's own counters. Sums, gains, "usual" and the verdicts are flock's arithmetic over them, not figures any
					platform reports: usual is the middle of the brand's other videos of the same kind at the same age, from the last {usualDays} days,
					and average is within 20 % of it.
					<a href="{base}/stats">Every video on Stats</a>
				</p>
			{/if}
		</section>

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

			<section class="card" aria-labelledby="next-head">
				<header class="head">
					<h2 id="next-head">Next 48 hours</h2>
					<a class="more" href="{base}/calendar">Calendar</a>
				</header>
				{#if !planned}
					<p class="empty">Reading the schedule…</p>
				{:else}
					{#if next.length}
						<ol class="next">
							{#each next.slice(0, MOST) as n (n.key)}
								<li>
									<span class="at n" title="in {spanWords(n.at - now)}">{dayTime(n.at, now)}</span>
									<span class="name" title={n.title}>
										{#if n.product}<span class="product">{productLabel(n.product)}</span>{:else}{n.title}{/if}
										{#if brands.multiple && picked.length > 1}<em>{nameOf(n.brand)}</em>{/if}
									</span>
									<span class="marks" aria-label={n.platforms.map((p) => PLATFORMS[p].label).join(', ')}>
										{#each n.platforms as p (p)}<PlatformIcon platform={p} size={14} />{/each}
									</span>
								</li>
							{/each}
						</ol>
					{/if}
					{#if next.length > MOST}<p class="none"><a href="{base}/calendar">{next.length - MOST} more on the Calendar</a></p>{/if}
					{#if quiet.length}
						<p class="none">
							Nothing scheduled{#if brands.multiple && picked.length > 1}&nbsp;for {quiet.map((b) => b.name).join(', ')}{/if}.
						</p>
					{/if}
				{/if}
			</section>
		</div>
	</div>
</div>

<style>
	.page {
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
	.day.old em,
	.sum.old b {
		opacity: 0.5;
	}

	/* Just read again: they light up and cool down, as Settings → Other → Loading says (app.css). */
	.row.lit .num,
	.row.ulit .standing,
	.day.lit b,
	.day.lit em,
	.sum.lit b {
		border-radius: 5px;
		animation: var(--glow-font), var(--glow-back);
	}

	.row.lit .spark {
		border-radius: 6px;
		animation: var(--glow-back);
	}

	.columns {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 430px;
		align-items: start;
		gap: 18px;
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

	/* ---- the last uploads ---- */

	.sum {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 14px;
		margin: 0;
		font-size: 13.5px;
		color: var(--text-dim);
	}

	.sum b {
		color: var(--text);
	}

	.c.over b {
		color: var(--ok);
	}

	.c.under b {
		color: var(--warn);
	}

	.hours {
		display: flex;
		align-self: center;
		margin-left: auto;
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
		grid-template-columns: 44px minmax(0, 1fr) 132px repeat(var(--slots), max-content) max-content max-content;
		column-gap: 18px;
	}

	.brandhead,
	.row,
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

	.brandhead:first-child {
		padding-top: 0;
	}

	h3 {
		font-size: 14px;
		color: var(--pink-soft);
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

	.title:hover {
		text-decoration: underline;
		text-underline-offset: 3px;
	}

	.product {
		color: #cdbbf5;
	}

	.title .product::after {
		content: ' – ';
		color: var(--text-faint);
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
		grid-template-columns: 14px minmax(0, 1fr) 11px;
		align-items: center;
		gap: 6px;
		color: var(--text);
		font-size: 13.5px;
		text-decoration: none;
	}

	.count .num {
		text-align: right;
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

	.mark {
		color: var(--text-faint);
	}

	.mark.ahead {
		color: var(--ok);
	}

	.mark.behind {
		color: var(--warn);
	}

	/* `.count svg path` would paint the platforms' filled marks too: they keep their own. */
	.count :global(svg.icon path) {
		stroke: none;
	}

	.views {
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
		--tone: var(--warn);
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

	/* ---- what goes out next ---- */

	.next {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.next li {
		display: grid;
		grid-template-columns: 112px minmax(0, 1fr) auto;
		align-items: baseline;
		gap: 10px;
		padding: 7px 0;
		border-top: 1px solid var(--border);
		font-size: 13.5px;
	}

	.next li:first-child {
		border-top: 0;
	}

	.next + .none {
		padding-top: 8px;
		border-top: 1px solid var(--border);
	}

	.at {
		color: var(--text-dim);
	}

	.name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.name em {
		margin-left: 8px;
		font-size: 12.5px;
		color: var(--text-faint);
	}

	.marks {
		display: flex;
		align-self: center;
		gap: 5px;
	}

	/* ---- narrower ---- */

	@container (max-width: 1420px) {
		.list {
			grid-template-columns: 44px minmax(0, 1fr) repeat(var(--slots), max-content) max-content max-content;
			column-gap: 14px;
		}

		.spark {
			display: none;
		}
	}

	@container (max-width: 1180px) {
		.columns {
			grid-template-columns: minmax(0, 1fr);
		}

		.side {
			grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
			align-items: start;
		}
	}

	/* The numbers under the title. */
	@container (max-width: 760px) {
		.card {
			padding: 14px 14px 16px;
		}

		.list {
			grid-template-columns: 34px minmax(0, 1fr) max-content;
			column-gap: 12px;
		}

		.row {
			row-gap: 6px;
			align-items: start;
		}

		.shot {
			grid-row: 1 / 3;
			width: 34px;
			height: 20px;
		}

		.side {
			grid-template-columns: minmax(0, 1fr);
		}

		.what {
			grid-column: 2 / -1;
		}

		.platforms {
			display: flex;
			flex-wrap: wrap;
			grid-column: 1 / -1;
			grid-row: 3;
			gap: 4px 16px;
		}

		.slot:empty {
			display: none;
		}

		.views {
			grid-column: 2;
			grid-row: 2;
			text-align: left;
		}

		.standing {
			grid-column: 3;
			grid-row: 2;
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
