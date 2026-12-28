<script lang="ts">
	import '../app.css';
	import { page } from '$app/state';
	import { base } from '$app/paths';
	import { device } from '$lib/stores/device.svelte';
	import { workers } from '$lib/stores/workers.svelte';
	import { general } from '$lib/stores/general.svelte';
	import { users } from '$lib/stores/users.svelte';
	import { videoTodo } from '$lib/stores/videotodo.svelte';
	import { attention } from '$lib/stores/attention.svelte';
	import { celebrations } from '$lib/stores/celebrations.svelte';
	import PasteNotice from '$lib/components/PasteNotice.svelte';
	import ServerSetup from '$lib/components/ServerSetup.svelte';
	import { NEEDS_SERVER } from '$lib/pb';
	import BrandPicker from '$lib/components/BrandPicker.svelte';
	import TodoPanel from '$lib/components/TodoPanel.svelte';
	import { todoPanel } from '$lib/stores/todopanel.svelte';
	import { paste } from '$lib/stores/paste.svelte';
	import { projects } from '$lib/stores/projects.svelte';
	import { draft } from '$lib/stores/draft.svelte';
	import ProjectList from '$lib/components/ProjectList.svelte';
	import { readFlockPaste } from '$lib/flockpaste';
	import { afterNavigate, goto } from '$app/navigation';
	import { onMount, untrack } from 'svelte';
	import { extensionSwitches } from '$lib/stores/extensions.svelte';
	import { activeExtensions, EXTENSION_ICON, extensionOverlays, extensionPasteKeys, shownExtensionPages, syncExtensions, type ExtensionPage } from '$lib/extensions';
	import { keepSmall, keptSmall } from '$lib/pagecache';
	import { todoWords, type TodoCardState } from '$lib/todoicon';
	import TodoCard from '$lib/components/TodoCard.svelte';
	import WorkerTiles from '$lib/components/WorkerTiles.svelte';
	import { appUpdate } from '$lib/stores/appupdate.svelte';
	import { phone } from '$lib/stores/phone.svelte';
	import { changeLines } from '$lib/appupdate';
	import { VERSION } from '$lib/version';

	/** flock's public website (source in site/), where the brand at the foot of the rail leads. */
	const SITE_URL = 'https://flock-scheduler.netlify.app/';

	onMount(() => {
		// The website's copy with no server named has nowhere to read from yet.
		if (NEEDS_SERVER) return;
		void general.load();
		// Whose this browser is, followed live: a user deleted elsewhere puts it back behind the gate.
		const stopUsers = users.start();
		workers.start();
		const stopProjects = projects.start();
		const stopTodo = videoTodo.start();
		const stopAttention = attention.start();
		const stopCelebrations = celebrations.start();
		const stopSwitches = extensionSwitches.start();
		const stopUpdate = appUpdate.start();
		return () => {
			stopUsers();
			stopUpdate();
			stopProjects();
			stopTodo();
			stopAttention();
			stopCelebrations();
			stopSwitches();
			syncExtensions([]);
		};
	});


	/*
	 * "Update available!" (appupdate.ts): a newer flock is deployed than this
	 * page runs, and a click reloads it. An upload going up holds it — the
	 * reload would cut it off — and an upload being composed is in memory
	 * only, so then it takes a second click within three seconds.
	 */
	const RELOAD_ICON = 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4';
	let updateArmed = $state(false);
	let updateTimer: ReturnType<typeof setTimeout> | null = null;

	function reloadForUpdate() {
		if (appUpdate.uploading) return;
		if (draft.hasContent && !updateArmed) {
			updateArmed = true;
			if (updateTimer) clearTimeout(updateTimer);
			updateTimer = setTimeout(() => (updateArmed = false), 3000);
			return;
		}
		location.reload();
	}

	const updateWords = $derived.by(() => {
		const update = appUpdate.available;
		if (!update) return { lines: [], title: '' };
		const what = update.sameVersion ? `A newer build of v${update.version}` : `v${update.version}`;
		if (appUpdate.uploading) return { lines: ['Reload once the upload is done'], title: `${what} is out. Reload once the upload is done: reloading now would cut it off.` };
		if (updateArmed) return { lines: ['Again to reload — the draft is lost'], title: 'Click again within three seconds to reload: the upload being composed here is lost.' };
		const changes = appUpdate.changes;
		// What changed, or (from a build that does not say) just the version.
		const lines = changes.length ? changeLines(changes) : [`v${update.version} · click to reload`];
		const listed = changes.length ? `\n\n${changes.map((c) => c.line).join('\n')}\n\n` : ' ';
		return { lines, title: `${what} is out; this page runs v${VERSION}.${listed}Click to reload it.` };
	});

	/**
	 * A project in the sidebar opens on the Upload page, which takes it from
	 * the store. An upload open there that belongs to no project would be
	 * replaced and lost, so that takes a second press within two seconds;
	 * a project's own upload is kept on its row and needs none.
	 */
	let armedProject = $state<string | null>(null);
	let projectTimer: ReturnType<typeof setTimeout> | null = null;

	function openProject(id: string): boolean {
		const replaces = draft.project !== id && !draft.project && draft.hasContent;
		if (replaces && armedProject !== id) {
			armedProject = id;
			if (projectTimer) clearTimeout(projectTimer);
			projectTimer = setTimeout(() => (armedProject = null), 2000);
			return false;
		}
		armedProject = null;
		projects.offer(id);
		if (!isActive('/upload')) void goto(`${base}/upload`);
		return true;
	}

	/**
	 * Ctrl+V anywhere: a flock block (flockpaste.ts) fills the upload, and
	 * anything else pastes wherever it was going, untouched. The paste event
	 * carries the clipboard without the permission prompt that reading it
	 * from script would raise. The upload page takes the block from there.
	 */
	function onPaste(event: ClipboardEvent) {
		if (NEEDS_SERVER) return;
		const result = readFlockPaste(event.clipboardData?.getData('text/plain') ?? '', Date.now(), extensionPasteKeys);
		if (!result) return;
		event.preventDefault();
		paste.offer(result);
		if (result.ok && !isActive('/upload')) void goto(`${base}/upload`);
	}

	/**
	 * The To finish card opens the panel over the content area, spreading
	 * from its own height on the content area's left edge.
	 */
	let content = $state<HTMLElement | null>(null);

	function toggleTodo(event: MouseEvent) {
		const tile = (event.currentTarget as HTMLElement).getBoundingClientRect();
		const top = content?.getBoundingClientRect().top ?? 0;
		todoPanel.toggle(tile.top + tile.height / 2 - top);
	}

	/**
	 * Something can be done right now: anything that needs attention (a post
	 * gone wrong, a stopped worker…), Studio steps still open on a video, or a
	 * public one to link on Jestr. A greyed Jestr button, an upload on its way
	 * and YouTube's paid-promotion reading are not — the last only informs,
	 * and "not ticked" is right for a video without any. A post that did not
	 * go out outranks all of it: the card turns red and pulses.
	 */
	let needsDoing = $derived(
		attention.items.length > 0 ||
			videoTodo.lines.some(
				(line) => line.studio.length > 0 || line.jestr === 'open' || line.instagram?.state === 'open'
			)
	);
	let postFailed = $derived(attention.failed > 0);
	/**
	 * A submission doing far better than usual (celebrate.ts): the card turns
	 * gold with a wobbling medal. A post that did not go out still outranks
	 * it; it outranks what needs doing, being rare and gone with a click on
	 * its row, after which the card is what it was.
	 */
	let celebrating = $derived(celebrations.items.length > 0);
	let todoUnder = $derived<Exclude<TodoCardState, 'open'>>(postFailed ? 'failed' : celebrating ? 'gold' : needsDoing ? 'due' : 'idle');
	const todoCounts = $derived({
		failed: attention.failed,
		attention: attention.items.length - attention.failed,
		best: celebrations.items.length,
		videos: videoTodo.lines.length
	});

	/**
	 * Until everything it goes by is read, the card says what it said on the
	 * last visit rather than "All done" — but for a post found not to have
	 * gone out, which shows at once.
	 */
	const TODO_CARD = 'todo-card';
	type KeptCard = { state: Exclude<TodoCardState, 'open'>; line: string };
	const keptCard = keptSmall<KeptCard>(TODO_CARD);
	let todoReady = $derived(attention.ready && videoTodo.ready && celebrations.ready);
	let todoCard = $derived<KeptCard>(
		todoReady || postFailed || !keptCard ? { state: todoUnder, line: todoWords(todoUnder, todoCounts) } : keptCard
	);
	$effect(() => {
		if (todoReady) keepSmall(TODO_CARD, todoCard);
	});
	let todoState = $derived<TodoCardState>(todoPanel.open ? 'open' : todoCard.state);
	let todoLine = $derived(todoPanel.open ? todoWords('open', todoCounts) : todoCard.line);

	let todoLabel = $derived.by(() => {
		if (!todoReady) return `To finish, ${todoCard.line}`;
		const parts: string[] = [];
		if (attention.items.length) parts.push(`${attention.items.length} needing attention`);
		if (celebrations.items.length) parts.push(`${celebrations.items.length} doing far better than usual`);
		parts.push(`${videoTodo.lines.length} ${videoTodo.lines.length === 1 ? 'video' : 'videos'}`);
		return `To finish, ${parts.join(', ')}`;
	});

	let needsDevice = $derived(!device.ready);
	import type { Snippet } from 'svelte';

	let { children }: { children: Snippet } = $props();

	/** Four panes of different heights: a dashboard's layout. */
	const DASHBOARD_ICON =
		'M5.1 3.5h3.8a1.6 1.6 0 0 1 1.6 1.6v6.3a1.6 1.6 0 0 1-1.6 1.6H5.1a1.6 1.6 0 0 1-1.6-1.6V5.1a1.6 1.6 0 0 1 1.6-1.6ZM15.1 3.5h3.8a1.6 1.6 0 0 1 1.6 1.6v2.3a1.6 1.6 0 0 1-1.6 1.6h-3.8a1.6 1.6 0 0 1-1.6-1.6V5.1a1.6 1.6 0 0 1 1.6-1.6ZM5.1 16h3.8a1.6 1.6 0 0 1 1.6 1.6v1.3a1.6 1.6 0 0 1-1.6 1.6H5.1a1.6 1.6 0 0 1-1.6-1.6v-1.3A1.6 1.6 0 0 1 5.1 16ZM15.1 12h3.8a1.6 1.6 0 0 1 1.6 1.6v5.3a1.6 1.6 0 0 1-1.6 1.6h-3.8a1.6 1.6 0 0 1-1.6-1.6v-5.3a1.6 1.6 0 0 1 1.6-1.6Z';

	const links = [
		{ href: '/dashboard', label: 'Dashboard', hint: 'Analytics & Dashboard', icon: DASHBOARD_ICON },
		{
			href: '/upload',
			label: 'Upload',
			hint: 'Compose and schedule',
			icon: 'M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3'
		},
		{
			href: '/calendar',
			label: 'Calendar',
			hint: 'Everything scheduled',
			icon: 'M4 8.5A2.5 2.5 0 0 1 6.5 6h11A2.5 2.5 0 0 1 20 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-9ZM4 10h16M8.5 4v3.5M15.5 4v3.5'
		},
	];

	// Side by side, Log left and Settings right (the user's layout, 0.12.1).
	const utilities = [
		{
			href: '/log',
			label: 'Log',
			icon: 'M5.5 4h13a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm3 4.5h7m-7 3.5h7m-7 3.5h4.5'
		},
		{
			href: '/settings',
			label: 'Settings',
			icon: 'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm8-3.5a8 8 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a8 8 0 0 0-2-1.2L15 3H9l-.5 2.6a8 8 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a8 8 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a8 8 0 0 0 2 1.2L9 21h6l.5-2.6a8 8 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6A8 8 0 0 0 20 12Z'
		}
	];

	// The extensions' pages there are right now (extensions.ts `shown`).
	const localPages = $derived(shownExtensionPages());

	/** The pages with a layout for a phone, in its menu; an extension's says so itself (`phone`). */
	const PHONE_PAGES = ['/dashboard', '/calendar'];
	const phoneLinks = links.filter((link) => PHONE_PAGES.includes(link.href));
	const pageName = $derived(
		(isActive('/extensions') ? localPages.find((p) => isLocalActive(p.id))?.label : [...links, ...utilities].find((link) => isActive(link.href))?.label) ?? 'Menu'
	);
	let menuOpen = $state(false);

	// Another page, Back included, closes it.
	$effect(() => {
		void page.url.href;
		void phone.current;
		menuOpen = false;
	});

	function isActive(href: string): boolean {
		const path = page.url.pathname.replace(base, '') || '/';
		return path.startsWith(href);
	}

	// An address from when the Dashboard opened over a page still leads to it.
	// And on a phone flock is the pages with a layout for one: any other address
	// loaded there opens the Dashboard. A link followed still shows its page.
	afterNavigate((navigation) => {
		if (NEEDS_SERVER || isActive('/dashboard')) return;
		const phoneStart = phone.current && navigation.type === 'enter' && !isActive('/connect') && !PHONE_PAGES.some(isActive) && !onPhonePage;
		if (page.url.searchParams.has('dashboard') || phoneStart) void goto(`${base}/dashboard`, { replaceState: true });
	});

	// Extensions run while switched on (Settings → Extensions).
	$effect(() => {
		if (NEEDS_SERVER) return;
		const on = activeExtensions();
		untrack(() => syncExtensions(on));
	});

	/** A local page's link: its own id in the address, or the first with none. */
	function isLocalActive(id: string): boolean {
		if (!isActive('/extensions')) return false;
		const wanted = page.url.searchParams.get('page');
		return localPages.some((p) => p.id === wanted) ? wanted === id : localPages[0]?.id === id;
	}

	/** An extension's page with a layout for a phone is open. */
	const onPhonePage = $derived(localPages.some((p) => p.phone && isLocalActive(p.id)));

	/** The view of a local page that is open, if one of its smaller links names it. */
	function localView(local: ExtensionPage): string | undefined {
		if (!isLocalActive(local.id)) return undefined;
		const wanted = page.url.searchParams.get('view');
		return local.links?.find((l) => l.view && l.view === wanted)?.view;
	}
</script>

{#snippet localIcon(local: ExtensionPage, size: number)}
	{#if local.logo}
		<svg viewBox={local.logo.viewBox} width={size} height={size} aria-hidden="true">
			<path d={local.logo.path} fill="currentColor" fill-rule="evenodd" />
		</svg>
	{:else}
		<svg viewBox="0 0 24 24" width={size} height={size} fill="none" aria-hidden="true">
			<path d={local.icon ?? EXTENSION_ICON} stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
		</svg>
	{/if}
{/snippet}

<!-- The website's copy with no server named yet asks for one, and starts nothing else. -->
{#if NEEDS_SERVER}
	<ServerSetup />
{:else}
	<div class="shell">
		<aside>
			<!-- Which brand the page shows: at the top, or low above the worker
			     (Settings → Brands). The Dashboard and the Calendar draw their own on a phone. -->
			{#if general.value.brandSelector === 'top' && !phone.current}
				<div class="picker"><BrandPicker /></div>
			{/if}
			{#if phone.current}
				<!-- A phone's whole navigation: the page's name and the menu it opens. -->
				<nav class="phonenav" aria-label="Pages">
					<button class="burger" aria-expanded={menuOpen} aria-controls="phone-menu" aria-label="{pageName}, open the menu{appUpdate.available ? ', update available' : ''}" onclick={() => (menuOpen = !menuOpen)}>
						{pageName}
						{#if appUpdate.available && !menuOpen}<span class="dot"></span>{/if}
						<svg viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true">
							<path d={menuOpen ? 'M6 6l12 12M18 6 6 18' : 'M4 7h16M4 12h16M4 17h16'} stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />
						</svg>
					</button>
					{#if menuOpen}
						<div class="phonemenu" id="phone-menu">
							{#if appUpdate.available}
								<button class="phoneupdate" aria-disabled={appUpdate.uploading} onclick={reloadForUpdate}>
									<svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
										<path d={RELOAD_ICON} stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
									</svg>
									<span>
										<strong>Update available!</strong>
										{updateArmed || appUpdate.uploading ? updateWords.lines[0] : 'Tap to reload'}
									</span>
								</button>
							{/if}
							{#each phoneLinks as link (link.href)}
								<a href="{base}{link.href}" class="navlink" class:active={isActive(link.href)} aria-current={isActive(link.href) ? 'page' : undefined} onclick={() => (menuOpen = false)}>
									<svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
										<path d={link.icon} stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
									</svg>
									<span class="text">{link.label}</span>
								</a>
							{/each}
							{#each localPages.filter((p) => p.phone) as local (local.id)}
								<a
									href="{base}/extensions?page={encodeURIComponent(local.id)}"
									class="navlink"
									class:active={isLocalActive(local.id)}
									aria-current={isLocalActive(local.id) ? 'page' : undefined}
									onclick={() => (menuOpen = false)}
								>
									{@render localIcon(local, 20)}
									<span class="text">{local.label}</span>
								</a>
							{/each}
						</div>
					{/if}
				</nav>
			{/if}
			<nav>
				{#each links as link (link.href)}
					<a href="{base}{link.href}" class="navlink" class:active={isActive(link.href)}>
						<svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
							<path
								d={link.icon}
								stroke="currentColor"
								stroke-width="1.7"
								stroke-linecap="round"
								stroke-linejoin="round"
							/>
						</svg>
						<span class="text">
							{link.label}
							<em>{link.hint}</em>
						</span>
					</a>
				{/each}
			</nav>

			<!-- Pages the extensions bring (extensions.ts), under a dashed line
			     naming them; neither is there while no extension brings one. -->
			{#if localPages.length > 0}
				<nav class="local" aria-label="Extension pages">
					<p class="divider"><span>Extensions</span></p>
					{#each localPages as local (local.id)}
						<a
							href="{base}/extensions?page={encodeURIComponent(local.id)}"
							class="navlink"
							class:active={isLocalActive(local.id) && !localView(local)}
						>
							{@render localIcon(local, 18)}
							<span class="text">
								{local.label}
								<em>{local.hint ?? 'Extension'}</em>
							</span>
						</a>
						{#if local.links?.length}
							<div class="sublinks">
								{#each local.links as link (link.label)}
									{#if link.href}
										<a href={link.href} target="_blank" rel="noopener noreferrer" title={link.title}>{link.label} ↗</a>
									{:else}
										<a
											href="{base}/extensions?page={encodeURIComponent(local.id)}&view={encodeURIComponent(link.view ?? '')}"
											class:active={localView(local) === link.view}
											title={link.title}>{link.label}</a
										>
									{/if}
								{/each}
							</div>
						{/if}
					{/each}
				</nav>
			{/if}

			<!-- Project folders that hold a flock JSON file and have not been sent
			     yet, a line per brand; its popup opens one, filled from the file
			     the first time and as it was left after that. -->
			{#if projects.listed.length > 0}
				<section class="projects" aria-label="New projects">
					<p class="todohead">New projects <span class="count">{projects.listed.length}</span></p>
					<ProjectList armed={armedProject} onopen={openProject} />
				</section>
			{/if}

			<!-- What needs attention and videos with something left to do by hand
			     — set in Studio, linked on Jestr — as one card centred in the free
			     stretch between the main links and the worker, saying what waits
			     (TodoCard, which Settings → Other explains and can hide). The list
			     itself opens over the content area (TodoPanel). Rules in
			     attention.ts and videotodo.ts, the words in todoicon.ts. -->
			{#if general.value.showTodo}
				<section class="todo" aria-label="To finish">
					<button
						id="todo-tile"
						class="todocard"
						onclick={toggleTodo}
						aria-expanded={todoPanel.open}
						aria-controls="todo-panel"
						aria-label={todoLabel}
						title={todoPanel.open
							? 'Close To finish (Esc)'
							: postFailed
								? 'To finish: a post did not go out'
								: todoState === 'gold'
									? 'To finish: a video is doing far better than usual'
									: needsDoing
										? 'To finish: something needs doing'
										: 'To finish: nothing to do right now'}
					>
						<TodoCard state={todoState} words={todoLine} under={todoUnder} live />
					</button>
				</section>
			{/if}

			<div class="lower">
				{#if needsDevice}
					<a
						class="alert"
						href="{base}/settings"
						title="This browser has no profile yet"
					>
						<span class="bang">!</span>
						<span class="alerttext">Pick a profile</span>
					</a>
				{/if}

				{#if appUpdate.available}
					<!-- Slides in from the rail's left edge: a tab whose left side stays behind the edge. -->
					<button
						class="update"
						class:armed={updateArmed}
						class:waiting={appUpdate.uploading}
						aria-disabled={appUpdate.uploading}
						onclick={reloadForUpdate}
						title={updateWords.title}
					>
						<span class="updatetext">
							<span class="updatehead">Update available!</span>
							{#each updateWords.lines as line, i (i)}
								<span class="updateline">{line}</span>
							{/each}
						</span>
						<svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
							<path
								d={RELOAD_ICON}
								stroke="currentColor"
								stroke-width="1.8"
								stroke-linecap="round"
								stroke-linejoin="round"
							/>
						</svg>
					</button>
				{/if}

				{#if general.value.brandSelector === 'low' && !phone.current}
					<BrandPicker up />
				{/if}

				<WorkerTiles dots={workers.view.dots} tasks={workers.view.tasks} now={workers.now} />
			</div>

			<nav class="utility">
				{#each utilities as link (link.href)}
					<a href="{base}{link.href}" class="navlink" class:active={isActive(link.href)}>
						<svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
							<path
								d={link.icon}
								stroke="currentColor"
								stroke-width="1.7"
								stroke-linecap="round"
								stroke-linejoin="round"
							/>
						</svg>
						<span class="text">{link.label}</span>
					</a>
				{/each}
			</nav>

			<div class="foot">
				<!-- flock's website, in a new tab: inside Nexus's frame the app must stay where it is. -->
				<a class="brand" href={SITE_URL} target="_blank" rel="noopener" title="flock's website — opens in a new tab">
					<span class="mark">
						<strong>flock</strong>
						<img src="{base}/flock.png" alt="" width="68" height="68" />
					</span>
					<em>multi-platform publishing</em>
				</a>
			</div>
		</aside>

		{#if menuOpen}
			<button class="scrim" tabindex="-1" aria-label="Close the menu" onclick={() => (menuOpen = false)}></button>
		{/if}

		<!-- The content area, clipped: the To finish panel the sidebar tile
		     opens covers it (TodoPanel). -->
		<div class="content" bind:this={content}>
			<main class="scroll" class:flush={isActive('/dashboard') || onPhonePage} class:whole={isActive('/calendar')} inert={todoPanel.open}>
				{@render children()}
			</main>
			<TodoPanel />
		</div>
	</div>
	<PasteNotice />
	<!-- An extension's popups (extensions.ts `Overlay`), once a profile is picked. -->
	{#if device.ready}
		{#each extensionOverlays() as ext (ext.id)}
			<ext.Overlay />
		{/each}
	{/if}
{/if}

<svelte:document onpaste={onPaste} onkeydown={(event) => { if (event.key === 'Escape') menuOpen = false; }} />

<style>
	.shell {
		position: relative;
		z-index: 1;
		display: grid;
		grid-template-columns: var(--nav-w) minmax(0, 1fr);
		height: 100vh;
	}

	aside {
		display: flex;
		flex-direction: column;
		/* No gap: the three groups space themselves — .utility pushes down with
		   an auto margin and .foot sets its own clearance — so a container gap
		   would silently add to it. */
		gap: 0;
		/* Less at the bottom than the top: the brand sits low, where the
		   version used to be (it is on the Settings page now). */
		padding: 20px 14px 8px;
		border-right: 1px solid var(--border);
		background: rgba(16, 14, 26, 0.6);
		backdrop-filter: blur(10px);
	}

	/* The brand, at the very bottom under Settings and Log. */
	.foot {
		margin-top: 16px;
		display: grid;
	}

	/* Stacked and centred: the mark and name on one line, the tagline under
	   them, sharing one centre line. */
	.brand {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 7px;
		padding: 6px 8px;
		text-align: center;
		text-decoration: none;
		color: inherit;
		border-radius: var(--radius);
	}

	.brand img {
		border-radius: 16px;
		flex: none;
		transition: transform 0.15s ease;
	}

	/* It leads out to the website: a small lift says it is a link. */
	.brand:hover img,
	.brand:focus-visible img {
		transform: translateY(-2px);
	}

	.brand:hover em,
	.brand:focus-visible em {
		color: var(--text);
	}

	/* Mark and name share one line, sitting on the same bottom edge rather than
	   being centred against each other.
	   `baseline` rather than `flex-end` on purpose: a flex row takes a replaced
	   element's baseline to be its bottom margin edge, so this puts the name's
	   baseline exactly on the logo's bottom edge. flex-end would align the boxes
	   instead, leaving "flock" — which has no descenders — floating a few pixels
	   high. */
	.mark {
		display: flex;
		align-items: baseline;
		gap: 11px;
	}

	.brand strong {
		display: block;
		font-size: 22px;
		font-weight: 700;
		letter-spacing: -0.025em;
		line-height: 1;
		background: var(--accent-grad);
		-webkit-background-clip: text;
		background-clip: text;
		color: transparent;
	}

	.brand em {
		display: block;
		font-style: normal;
		font-size: 13px;
		color: var(--text-dim);
	}

	.picker:not(:empty) {
		position: relative;
		/* Its menu opens over the links. */
		z-index: 30;
		margin-bottom: 14px;
	}

	nav {
		display: grid;
		gap: 3px;
	}

	/* Log and Settings: one row, half the rail each. */
	.utility {
		grid-template-columns: 1fr 1fr;
		gap: 4px;
	}

	.utility .navlink {
		min-width: 0;
		gap: 8px;
		padding: 8px 10px;
	}

	/* The device alert and the worker status, low in the rail just above
	   Settings: the auto top margin takes the free space, and the bottom one
	   keeps a little more room to Settings than the links keep to each other.
	   With the "To finish" list showing, the list's own auto margins take the
	   free space instead, centring it between the main links and this block. */
	.lower {
		margin-top: auto;
		margin-bottom: 22px;
		display: grid;
		/* Never wider than the rail, however long the brands named in it. */
		grid-template-columns: minmax(0, 1fr);
		gap: 14px;
		padding-top: 18px;
	}

	.todo + .lower {
		margin-top: 0;
	}

	/* "Update available!": a tab sliding in from the rail's left edge. Its
	   margin takes back the rail's padding so it starts at the edge itself;
	   with no left border, only its right corners are rounded and seen. */
	.update {
		justify-self: start;
		display: flex;
		align-items: center;
		gap: 12px;
		/* No wider than the rail, so a long line is cut rather than run out. */
		max-width: calc(100% + 14px);
		margin-left: -14px;
		padding: 9px 13px 9px 14px;
		border: 1px solid var(--pink);
		border-left: 0;
		border-radius: 0 12px 12px 0;
		background: linear-gradient(135deg, rgba(168, 85, 247, 0.22), rgba(255, 77, 158, 0.22)), var(--surface);
		box-shadow: 0 0 22px rgba(255, 77, 158, 0.18);
		color: var(--text);
		text-align: left;
		animation: update-in 0.55s cubic-bezier(0.22, 1, 0.36, 1) both;
		transition:
			background 0.15s,
			box-shadow 0.15s;
	}

	.update:hover {
		background: linear-gradient(135deg, rgba(168, 85, 247, 0.34), rgba(255, 77, 158, 0.34)), var(--surface);
		box-shadow: 0 0 26px rgba(255, 77, 158, 0.3);
	}

	.update.armed {
		background: var(--pink-hot);
		border-color: var(--pink-hot);
		color: #fff;
	}

	.update.waiting {
		cursor: default;
		border-color: var(--border-strong);
		box-shadow: none;
	}

	.update svg {
		flex: none;
		color: var(--pink-soft);
	}

	.update.armed svg {
		color: #fff;
	}

	.updatetext {
		display: grid;
		gap: 2px;
		min-width: 0;
	}

	.updatehead {
		font-size: 13.5px;
		font-weight: 700;
		letter-spacing: 0.01em;
	}

	.updateline {
		font-size: 11px;
		color: var(--text-dim);
		white-space: nowrap;
		/* Short on purpose (CHANGES in version.ts); whatever still does not
		   fit the rail is cut here and read whole in the tooltip. */
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.update.armed .updateline {
		color: #fff;
	}

	@keyframes update-in {
		from {
			transform: translateX(-100%);
		}
	}

	/* Right under the main links: these are things to start, not to finish. */
	.projects {
		padding-top: 18px;
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-height: 0;
	}

	.todo {
		margin: auto 0;
		padding: 18px 0 0;
		display: flex;
		flex-direction: column;
	}

	.todohead {
		margin: 0;
		text-align: center;
		font-size: 11px;
		font-weight: 600;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--text-faint);
	}

	.count {
		margin-left: 4px;
		padding: 1px 6px;
		border-radius: 999px;
		background: var(--surface-2);
		color: var(--text-dim);
		letter-spacing: 0;
	}

	/* The way into the To finish panel: the card is all there is to see of it. */
	.todocard {
		display: block;
		width: 100%;
		padding: 0;
		border: none;
		background: none;
		font: inherit;
		cursor: pointer;
	}

	.todocard:focus-visible {
		outline: none;
	}

	@media (prefers-reduced-motion: reduce) {
		.update {
			animation: none;
		}
	}

	.alert {
		display: flex;
		align-items: center;
		gap: 9px;
		padding: 9px 11px;
		border-radius: var(--radius);
		text-decoration: none;
		background: rgba(251, 191, 36, 0.1);
		border: 1px solid rgba(251, 191, 36, 0.35);
		color: var(--warn);
		transition: background 0.15s, border-color 0.15s;
	}

	.alert:hover {
		background: rgba(251, 191, 36, 0.18);
		border-color: var(--warn);
	}

	.bang {
		flex: none;
		width: 20px;
		height: 20px;
		display: grid;
		place-items: center;
		border-radius: 6px;
		background: var(--warn);
		color: var(--bg);
		font-size: 13px;
		font-weight: 800;
		line-height: 1;
	}

	.alerttext {
		font-size: 12px;
		font-weight: 600;
	}

	.navlink {
		display: flex;
		align-items: center;
		gap: 11px;
		padding: 10px 11px;
		border-radius: var(--radius);
		text-decoration: none;
		color: var(--text-dim);
		transition: background 0.15s, color 0.15s;
	}

	/* The Dashboard link is a button: no chrome of its own. */
	.navlink:hover {
		background: var(--surface-2);
		color: var(--text);
	}

	.navlink.active {
		background: var(--accent-grad-soft);
		color: var(--text);
		box-shadow: inset 0 0 0 1px rgba(255, 77, 158, 0.25);
	}

	.navlink.active svg {
		color: var(--pink);
	}

	/* Extension pages: set apart from the main links by a dashed line with
	   their name in it, in the extensions' purple rather than the selection
	   pink. */
	.local {
		margin-top: 8px;
	}

	.divider {
		display: flex;
		align-items: center;
		gap: 9px;
		margin: 0 0 4px;
		font-size: 11px;
		color: var(--text-faint);
	}

	.divider::before,
	.divider::after {
		content: '';
		flex: 1;
		border-top: 1px dashed rgba(168, 85, 247, 0.4);
	}

	.local .navlink svg {
		color: var(--purple);
	}

	.local .navlink.active {
		background: rgba(168, 85, 247, 0.12);
		box-shadow: inset 0 0 0 1px rgba(168, 85, 247, 0.4);
	}

	.local .navlink.active svg {
		color: var(--purple);
	}

	/* A page's smaller links, level with its name. */
	.sublinks {
		display: grid;
		gap: 2px;
		margin: 0 0 4px 28px;
	}

	.sublinks a {
		display: flex;
		align-items: center;
		gap: 9px;
		padding: 5px 12px;
		border-radius: var(--radius-sm);
		font-size: 12.5px;
		text-decoration: none;
		color: var(--text-dim);
	}

	/* A dot in front, so they read as links. */
	.sublinks a::before {
		content: '';
		flex: none;
		width: 5px;
		height: 5px;
		border-radius: 50%;
		background: var(--text-faint);
	}

	.sublinks a:hover::before,
	.sublinks a.active::before {
		background: var(--purple);
	}

	.sublinks a:hover {
		background: var(--surface-2);
		color: var(--text);
	}

	.sublinks a.active {
		background: rgba(168, 85, 247, 0.12);
		box-shadow: inset 0 0 0 1px rgba(168, 85, 247, 0.4);
		color: var(--text);
	}

	.text {
		font-size: 13.5px;
		font-weight: 560;
		line-height: 1.25;
	}

	.text em {
		display: block;
		font-style: normal;
		font-size: 10.5px;
		font-weight: 450;
		color: var(--text-faint);
		margin-top: 1px;
	}

	.content {
		position: relative;
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		/* clip, not hidden: no scroll container, so nothing sticky inside
		   loses the page it sticks to in the narrow layout. */
		overflow: clip;
	}

	main {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 30px 40px 60px;
	}

	@media (max-width: 860px) {
		.shell {
			grid-template-columns: 1fr;
			height: auto;
		}
		aside {
			flex-direction: row;
			align-items: center;
			/* Wraps rather than overflowing: brand + five nav links do not fit
			   one row on a phone. */
			flex-wrap: wrap;
			gap: 10px 18px;
			border-right: none;
			border-bottom: 1px solid var(--border);
			position: sticky;
			top: 0;
			z-index: 20;
		}
		nav {
			grid-auto-flow: column;
			gap: 2px;
		}
		.local {
			margin: 0;
			padding: 0 0 0 10px;
			border-left: 1px dashed rgba(168, 85, 247, 0.4);
		}
		.divider {
			display: none;
		}
		.sublinks {
			grid-auto-flow: column;
			align-items: center;
			margin: 0;
		}
		.text em {
			display: none;
		}
		/* The tagline is what forces the brand block wide enough to push the nav
		   off screen, and it earns nothing on a narrow bar. */
		.brand em {
			display: none;
		}
		.brand {
			flex-direction: row;
			gap: 9px;
			padding: 0;
			text-align: left;
		}
		.brand img {
			width: 34px;
			height: 34px;
			border-radius: 9px;
		}
		.brand strong {
			font-size: 17px;
		}
		.foot {
			order: -1;
			margin-top: 0;
			display: flex;
			align-items: center;
			gap: 12px;
		}
		.utility {
			margin-top: 0;
			grid-auto-flow: column;
			gap: 2px;
		}
		.utility .navlink {
			padding: 10px 11px;
		}
		.lower {
			margin: 0;
			padding: 0;
			display: flex;
			align-items: center;
			gap: 12px;
		}
		/* A pill in the bar: no edge to come from. */
		.update {
			margin-left: 0;
			padding: 6px 11px;
			border-left: 1px solid var(--pink);
			border-radius: 999px;
			animation: none;
		}
		.updateline {
			display: none;
		}
		/* Neither fits a one-row bar; the wide layout shows them. */
		.todo,
		.projects {
			display: none;
		}
		main {
			padding: 22px 18px 50px;
		}
	}

	/* A phone (stores/phone.svelte.ts, the same 640px). The bar holds the logo,
	   as far from the left as from the top, and the menu at the right; nothing
	   else. The shell is the screen's height, so the pages scroll inside it
	   and the Dashboard's list header can stick to its top. */
	@media (max-width: 640px) {
		.shell {
			grid-template-rows: auto minmax(0, 1fr);
			height: 100vh;
			height: 100dvh;
		}
		/* Over the page, for the menu to hang from. */
		aside {
			position: relative;
			z-index: 20;
			flex-wrap: nowrap;
			justify-content: space-between;
			padding: 12px;
		}
		nav:not(.phonenav),
		.lower {
			display: none;
		}
		.phonenav {
			margin-left: auto;
		}
		.burger {
			display: flex;
			align-items: center;
			gap: 10px;
			min-height: 44px;
			margin: -5px -8px -5px 0;
			padding: 0 8px;
			border-radius: var(--radius-sm);
			font-size: 14.5px;
			font-weight: 600;
		}
		.burger svg {
			color: var(--text-dim);
		}
		.phonemenu {
			position: absolute;
			top: calc(100% + 6px);
			right: 8px;
			display: grid;
			gap: 3px;
			width: 220px;
			padding: 6px;
			border: 1px solid var(--border-strong);
			border-radius: var(--radius);
			background: var(--surface-2);
			box-shadow: var(--shadow);
		}
		/* A newer flock is out: the sidebar's box is not here (.lower). */
		.burger .dot {
			width: 9px;
			height: 9px;
			margin-right: -3px;
			border-radius: 50%;
			background: var(--pink);
		}
		.phoneupdate {
			display: flex;
			align-items: center;
			gap: 11px;
			min-height: 56px;
			padding: 6px 12px;
			border: 1px solid var(--pink);
			border-radius: var(--radius-sm);
			background: var(--accent-grad-soft);
			text-align: left;
			font-size: 12.5px;
			line-height: 1.35;
			color: var(--text-dim);
		}
		.phoneupdate svg {
			flex: none;
			color: var(--pink-soft);
		}
		.phoneupdate strong {
			display: block;
			font-size: 14.5px;
			color: var(--text);
		}
		.phonemenu .navlink {
			min-height: 48px;
			padding: 0 12px;
		}
		.phonemenu .text {
			font-size: 15px;
		}
		.scrim {
			position: absolute;
			inset: 0;
			z-index: 15;
			padding: 0;
			background: rgba(6, 5, 12, 0.55);
		}
		/* Every pixel across goes to the Dashboard's list (an extension's page
		   too), and no padding on top, where the list's header sticks: a sticky header stops at the
		   padding's edge. The Dashboard keeps that room itself. */
		main.flush {
			padding: 0 8px 40px;
		}
		/* The Calendar fills it and scrolls its own list. */
		main.whole {
			padding: 0;
		}
	}
</style>
