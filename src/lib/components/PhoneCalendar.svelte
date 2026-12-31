<script lang="ts" generics="T extends AgendaPost & ActionPost & SlotPost">
	import { tick, untrack } from 'svelte';
	import type { Snippet } from 'svelte';
	import { pushState } from '$app/navigation';
	import { page } from '$app/state';
	import BottomSheet from './BottomSheet.svelte';
	import BrandPicker from './BrandPicker.svelte';
	import PhonePostChange from './PhonePostChange.svelte';
	import PlatformIcon from './PlatformIcon.svelte';
	import { isoDate, relativeTo } from '$lib/format';
	import {
		agendaCards,
		agendaParts,
		cardWords,
		dayWords,
		monthPages,
		nearWord,
		pageOf,
		pageTitle,
		partOf,
		shiftDay,
		weekPages,
		type AgendaCard,
		type AgendaPost,
		type Slot
	} from '$lib/phonecalendar';
	import { tappedAgain } from '$lib/stores/phone.svelte';
	import { actionPlan, platformList, type ActionPost, type PostAction } from '$lib/postactions';
	import { lockReason } from '$lib/reschedule';
	import { hourKey, takenHours, takenLines, type SlotPost } from '$lib/takenhours';

	/**
	 * The Calendar on a phone: every upload in a list of days, under a strip of
	 * the days with how many go out on each. A tap on a day leads the list
	 * there, scrolling the list moves the strip along, and swiping the strip
	 * only looks around. A tap on an upload opens all of it in a sheet, whose
	 * buttons give it another time, release it now or delete it
	 * (PhonePostChange). Editing its text is the wide Calendar's.
	 */
	let {
		items,
		scope,
		groupOf,
		product,
		brandOf,
		flagOf,
		now,
		ready,
		onmove,
		onact,
		detail
	}: {
		items: T[];
		/** The brands in view, as one text: a change keeps the list on its day. */
		scope: string;
		groupOf: (post: T) => string;
		product: (post: T) => string;
		/** The brand to name on a row; '' while one brand has the list to itself. */
		brandOf: (post: T) => string;
		/** What is wrong or under way with a post, in a word or two; null for nothing. */
		flagOf: (post: T) => { word: string; kind: 'bad' | 'warn' | 'busy' } | null;
		now: number;
		/** The schedule is read afresh: what stands in from the last visit is only looked at. */
		ready: boolean;
		/** Saves new times; answers why not, or ''. */
		onmove: (slots: Slot[]) => Promise<string>;
		/** Releases posts now or deletes them; throws what went wrong. */
		onact: (action: PostAction, ids: string[]) => Promise<void>;
		/** Everything about the upload a row is of. */
		detail: Snippet<[T[]]>;
	} = $props();

	const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
	/** How far the list and the strip reach at least, whatever is scheduled. */
	const LIST_AHEAD = 13;
	const STRIP_AHEAD = 56;
	/** What the list opens with before today, and what "Earlier" adds. */
	const LIST_BACK = 7;
	const EARLIER = 28;

	const today = $derived(isoDate(new Date(now)));
	const days = $derived(agendaCards(items, groupOf));
	const bounds = $derived.by(() => {
		const dates = [...days.keys()].sort();
		const first = dates[0] ?? today;
		const last = dates[dates.length - 1] ?? today;
		return { first: first < today ? first : today, last: last > today ? last : today };
	});
	const later = (a: string, b: string) => (a > b ? a : b);

	/** The list's first day as asked for; it never starts before there is anything. */
	let wantedFrom = $state(untrack(() => shiftDay(isoDate(new Date(now)), -LIST_BACK)));
	/** A day tapped past the list's end. */
	let wantedTo = $state('');
	const from = $derived(later(wantedFrom, bounds.first));
	const to = $derived(later(later(bounds.last, wantedTo), shiftDay(today, LIST_AHEAD)));
	const parts = $derived(agendaParts(days, from, to, today));

	/** The first upload still to come: only it says how long until then. */
	const next = $derived.by(() => {
		for (const part of parts) {
			if (part.kind !== 'day' || part.date < today) continue;
			const card = part.cards.find((c) => !c.past);
			if (card) return card.key;
		}
		return '';
	});
	const clock = $derived(new Date(now).toTimeString().slice(0, 5));

	/* ---- the strip ---- */

	let months = $state(false);
	const pages = $derived((months ? monthPages : weekPages)(bounds.first, later(to, shiftDay(today, STRIP_AHEAD))));
	const pagesKey = $derived(`${months}:${pages[0]?.key}:${pages.length}`);
	/** The day the list is on. */
	let active = $state(untrack(() => isoDate(new Date(now))));
	let strip = $state<HTMLElement | null>(null);
	/** The strip's page on screen, which a swipe moves off the list's day. */
	let shownPage = $state(0);
	const title = $derived(pages.length ? pageTitle(pages[Math.min(shownPage, pages.length - 1)], active, today) : '');

	function onStripScroll() {
		if (strip?.clientWidth) shownPage = Math.round(strip.scrollLeft / strip.clientWidth);
	}

	/** The strip on the active day's page. */
	function followStrip() {
		if (!strip) return;
		const at = pageOf(pages, active);
		if (at < 0) return;
		strip.scrollLeft = at * strip.clientWidth;
		shownPage = at;
	}

	$effect(() => {
		void pagesKey;
		void active;
		void strip;
		untrack(followStrip);
	});

	function postsOn(date: string): number {
		return days.get(date)?.length ?? 0;
	}

	function dayLabelFor(date: string): string {
		const count = postsOn(date);
		return `${dayWords(date, today)}, ${count === 0 ? 'nothing scheduled' : count === 1 ? '1 upload' : `${count} uploads`}`;
	}

	/* ---- the list ---- */

	let list = $state<HTMLElement | null>(null);
	/**
	 * Where the list was put for the active day, which stays the active one
	 * until it is scrolled by hand — even where the list ends before the day
	 * reaches the top. -1 once scrolled.
	 */
	let putAt = -1;

	function put(top: number) {
		if (!list) return;
		list.scrollTop = top;
		putAt = list.scrollTop;
	}

	/** The active day at the top of the list. */
	function place() {
		const key = partOf(parts, active)?.date ?? parts[0]?.date;
		const node = list?.querySelector<HTMLElement>(`[data-day="${key}"]`);
		if (node) put(node.offsetTop);
	}

	async function goTo(date: string) {
		active = date;
		if (date < from) wantedFrom = shiftDay(date, -1);
		if (date > to) wantedTo = date;
		await tick();
		place();
		// Also when it was on that day already, the strip swiped elsewhere.
		followStrip();
	}

	function onListScroll() {
		if (!list || (putAt >= 0 && Math.abs(list.scrollTop - putAt) < 2)) return;
		putAt = -1;
		const top = list.scrollTop + 4;
		// Above the first day there is only "Earlier days".
		let found = parts[0]?.date ?? '';
		for (const node of list.querySelectorAll<HTMLElement>('[data-day]')) {
			if (node.offsetTop > top) break;
			found = node.dataset.day ?? '';
		}
		// Inside a run of empty days the day tapped stays the one in view.
		if (found && partOf(parts, active)?.date !== found) active = found;
	}

	/** Days before the first one, which stays where it is on screen. */
	async function showEarlier() {
		if (!list) return;
		const below = list.scrollHeight - list.scrollTop;
		wantedFrom = shiftDay(from, -EARLIER);
		await tick();
		put(list.scrollHeight - below);
	}

	// The bar's Calendar button, tapped while on it.
	let tappedBefore = tappedAgain.times;
	$effect(() => {
		if (tappedAgain.times === tappedBefore) return;
		tappedBefore = tappedAgain.times;
		untrack(() => void goTo(today));
	});

	// Opens on today, and stays on its day when the brands change.
	$effect(() => {
		void scope;
		if (list) untrack(() => void goTo(active));
	});

	// The fresh read over the last visit's may add or drop rows above: until
	// scrolled by hand the day stays on top.
	$effect(() => {
		void parts;
		untrack(() => {
			if (putAt >= 0) place();
		});
	});

	/* ---- the sheet: Back closes it, as it does any phone's dialog ---- */

	/**
	 * The upload whose row was tapped: every post of it, that day's first. By
	 * the upload rather than the row, which is gone once its posts are moved
	 * to another day.
	 */
	const opened = $derived.by(() => {
		const key = page.state.calendarSheet;
		if (!key) return null;
		const day = key.slice(0, 10);
		const posts = items.filter((post) => groupOf(post) === key.slice(11));
		if (posts.length === 0) return null;
		return { day, posts: [...posts.filter((post) => post.date === day), ...posts.filter((post) => post.date !== day)] };
	});

	/** What the sheet is doing: showing the posts, or changing them. */
	let mode = $state<'' | 'move' | PostAction>('');
	/** One step back per sheet: a second tap while it goes must not leave the page. */
	let closing = false;

	function close() {
		if (closing || !page.state.calendarSheet) return;
		closing = true;
		history.back();
	}

	function open(card: AgendaCard<T>) {
		// A double tap would put it in the history twice, and one step back leave it open.
		if (page.state.calendarSheet) return;
		pushState('', { calendarSheet: card.key });
	}

	$effect(() => {
		const key = page.state.calendarSheet;
		if (!key) {
			closing = false;
			mode = '';
		} else if (!opened) {
			// Its last post was deleted.
			untrack(close);
		}
	});

	/** What can still be done with the upload; its buttons are there while anything can. */
	const can = $derived.by(() => {
		const posts = (opened?.posts ?? []).filter((post) => !(post.status === 'scheduled' && post.past));
		const may = (action: PostAction) => posts.some((post) => 'by' in actionPlan(action, post, now));
		return { move: posts.some((post) => !lockReason(post, now)), release: may('release'), delete: may('delete') };
	});

	/** The brand's other videos in the hours these posts would go to. */
	function clash(slots: Slot[]): string[] {
		const posts = opened?.posts ?? [];
		const taken = takenHours(items, posts[0]?.brand ?? '', { exclude: posts.map((post) => post.job), now });
		const hours = new Set(slots.map((slot) => hourKey(slot.date, Number(slot.time.slice(0, 2)))));
		return takenLines([...hours].flatMap((hour) => taken.get(hour) ?? []));
	}

	function onDone(day?: string) {
		close();
		if (day) void goTo(day);
	}

	/** Its flags, each kind of trouble once with the platforms that have it. */
	function flagsOf(card: AgendaCard<T>) {
		const flags = new Map<string, { kind: string; posts: T[] }>();
		for (const post of card.posts) {
			const flag = flagOf(post);
			if (!flag) continue;
			const same = flags.get(flag.word);
			if (same) same.posts.push(post);
			else flags.set(flag.word, { kind: flag.kind, posts: [post] });
		}
		return [...flags].map(([word, { kind, posts }]) => ({
			kind,
			text: posts.length === card.posts.length ? word : `${platformList(posts)}: ${word.toLowerCase()}`
		}));
	}
</script>

<div class="phonecal">
	<header>
		<div class="bar">
			<button class="title" aria-expanded={months} aria-label="{title}, {months ? 'show one week' : 'show the whole month'}" onclick={() => (months = !months)}>
				{title}
				<svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
					<path d={months ? 'M4 10l4-4 4 4' : 'M4 6l4 4 4-4'} stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
				</svg>
			</button>
			<BrandPicker compact right />
			<button class="today" aria-label="Go to today" onclick={() => goTo(today)}>
				<svg viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true">
					<path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h11A2.5 2.5 0 0 1 20 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-9ZM8.5 4v3.5M15.5 4v3.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
					<text x="12" y="16.8" text-anchor="middle" font-size="8.6" font-weight="700" fill="currentColor">{Number(today.slice(8))}</text>
				</svg>
			</button>
		</div>
		<div class="weekdays" aria-hidden="true">
			{#each WEEKDAYS as name (name)}<span>{name}</span>{/each}
		</div>
		<div class="strip" bind:this={strip} onscroll={onStripScroll}>
			{#each pages as sheet (sheet.key)}
				<div class="sheetpage">
					{#each sheet.days as date (date)}
						{@const count = postsOn(date)}
						<button
							class="day"
							class:today={date === today}
							class:active={date === active}
							class:past={date < today}
							class:other={sheet.month !== '' && !date.startsWith(sheet.month)}
							aria-label={dayLabelFor(date)}
							aria-current={date === active ? 'date' : undefined}
							onclick={() => goTo(date)}
						>
							<span class="num">{Number(date.slice(8))}</span>
							<span class="count">{count || ''}</span>
						</button>
					{/each}
				</div>
			{/each}
		</div>
	</header>

	<div class="list" bind:this={list} onscroll={onListScroll}>
		{#if from > bounds.first}
			<button class="earlier" onclick={showEarlier}>Earlier days</button>
		{/if}
		{#each parts as part (part.date)}
			{#if part.kind === 'gap'}
				<section class="empty" data-day={part.date}>
					<h2><span>{dayWords(part.date, today)} – {dayWords(part.until, today)}</span><em>Nothing scheduled</em></h2>
				</section>
			{:else}
				{@const near = nearWord(part.date, today)}
				{@const nowAt = part.date === today ? part.cards.findIndex((card) => !card.past) : -2}
				<section class:empty={part.cards.length === 0} class:istoday={part.date === today} data-day={part.date}>
					<h2>
						<span>{#if near}<strong>{near}</strong>{/if}{dayWords(part.date, today)}</span>
						{#if part.cards.length === 0}<em>Nothing scheduled</em>{/if}
					</h2>
					{#if part.cards.length > 0}
						<ul>
							{#each part.cards as card, i (card.key)}
								{#if i === nowAt}{@render nowLine()}{/if}
								{@render row(card, i > 0 && part.cards[i - 1].time === card.time && i !== nowAt)}
							{/each}
							{#if nowAt === -1}{@render nowLine()}{/if}
						</ul>
					{/if}
				</section>
			{/if}
		{/each}
	</div>
</div>

{#snippet nowLine()}
	<li class="now" aria-label="Now, {clock}"><span>{clock}</span><i></i></li>
{/snippet}

<!-- One upload that day. A time shared with the row above is not said again. -->
{#snippet row(card: AgendaCard<T>, sameTime: boolean)}
	{@const words = cardWords(card.posts, product(card.posts[0]))}
	{@const brand = brandOf(card.posts[0])}
	{@const flags = flagsOf(card)}
	<li>
		<button class="upload" class:past={card.past} onclick={() => open(card)}>
			<span class="time" class:same={sameTime}>{card.time}</span>
			<span class="box">
				<span class="line">
					<span class="name">{words.name}</span>
					{#if card.slots.length === 1}
						<span class="icons">
							{#each card.posts as post (post.id)}<PlatformIcon platform={post.platform} size={15} />{/each}
						</span>
					{/if}
				</span>
				{#if brand || words.text}
					<span class="sub">{#if brand}<strong>{brand}</strong>{/if}{words.text}</span>
				{/if}
				{#if card.slots.length > 1}
					<span class="slots">
						{#each card.slots as slot (slot.time)}
							<span class="slot">
								{#each slot.posts as post (post.id)}<PlatformIcon platform={post.platform} size={14} />{/each}
								{slot.time}
							</span>
						{/each}
					</span>
				{/if}
				{#if flags.length > 0 || card.key === next}
					<span class="flags">
						{#if card.key === next}<span class="flag next">Next, {relativeTo(card.date, card.posts.find((p) => !p.past)?.time ?? card.time, new Date(now))}</span>{/if}
						{#each flags as flag (flag.text)}<span class="flag {flag.kind}">{flag.text}</span>{/each}
					</span>
				{/if}
			</span>
		</button>
	</li>
{/snippet}

{#if opened}
	{@const name = product(opened.posts[0]) || cardWords(opened.posts, '').name}
	<BottomSheet label="This upload's posts" onclose={close} footer={!mode && (can.move || can.release || can.delete) ? actions : undefined}>
		{#if mode}
			{#key mode}
				<PhonePostChange
					{mode}
					posts={opened.posts}
					day={opened.day}
					{name}
					{now}
					{clash}
					{onmove}
					{onact}
					onback={() => (mode = '')}
					ondone={onDone}
				/>
			{/key}
		{:else}
			{@render detail(opened.posts)}
		{/if}
	</BottomSheet>
{/if}

{#snippet actions()}
	<div class="actions">
		<button disabled={!ready || !can.move} onclick={() => (mode = 'move')}>Change time</button>
		<button disabled={!ready || !can.release} onclick={() => (mode = 'release')}>Release now</button>
		<button class="delete" disabled={!ready || !can.delete} onclick={() => (mode = 'delete')}>Delete</button>
	</div>
{/snippet}

<style>
	.phonecal {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}

	header {
		flex: none;
		position: relative;
		z-index: 5;
		border-bottom: 1px solid var(--border);
		background: var(--bg-elev);
	}

	.bar {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 7px 8px 5px 6px;
	}

	.title {
		display: flex;
		align-items: center;
		gap: 5px;
		min-height: 40px;
		margin-right: auto;
		padding: 0 8px;
		border-radius: var(--radius-sm);
		font-size: 18px;
		font-weight: 650;
		letter-spacing: -0.015em;
		white-space: nowrap;
	}

	.title svg {
		color: var(--text-dim);
	}

	.today {
		flex: none;
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		padding: 0;
		border-radius: var(--radius-sm);
		color: var(--text-dim);
	}

	.title:active,
	.today:active {
		background: var(--surface-2);
	}

	.weekdays,
	.sheetpage {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		padding: 0 6px;
	}

	.weekdays span {
		text-align: center;
		font-size: 11px;
		font-weight: 600;
		color: var(--text-faint);
	}

	/* A page a swipe, by the browser's own scrolling. */
	.strip {
		display: flex;
		overflow-x: auto;
		overscroll-behavior-x: contain;
		scroll-snap-type: x mandatory;
		scrollbar-width: none;
	}

	.strip::-webkit-scrollbar {
		display: none;
	}

	.sheetpage {
		flex: none;
		width: 100%;
		padding-block: 3px 7px;
		scroll-snap-align: start;
		scroll-snap-stop: always;
	}

	.day {
		display: grid;
		justify-items: center;
		align-content: center;
		height: 46px;
		padding: 0;
		border: 1px solid transparent;
		border-radius: 10px;
	}

	.num {
		font-size: 15px;
		font-weight: 600;
		line-height: 1.25;
	}

	/* How many uploads that day; the room stays when there are none. */
	.count {
		height: 14px;
		font-size: 11px;
		font-weight: 650;
		line-height: 14px;
		color: var(--pink-soft);
	}

	.day.past .num,
	.day.past .count {
		color: var(--text-faint);
	}

	.day.other {
		opacity: 0.45;
	}

	.day.today .num {
		color: var(--pink);
	}

	.day.active {
		border-color: var(--pink);
		background: var(--accent-grad-soft);
	}

	.day.active .num {
		color: var(--text);
	}

	.list {
		position: relative;
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding-bottom: 28px;
	}

	.earlier {
		display: block;
		width: 100%;
		min-height: 44px;
		font-size: 13px;
		font-weight: 560;
		color: var(--pink-soft);
	}

	h2 {
		position: sticky;
		top: 0;
		z-index: 2;
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 10px;
		padding: 11px 14px 7px;
		background: var(--bg);
		font-size: 13px;
		font-weight: 600;
		letter-spacing: 0;
		color: var(--text-dim);
	}

	h2 strong {
		margin-right: 7px;
		font-weight: 700;
		color: var(--text);
	}

	.istoday h2 strong {
		color: var(--pink);
	}

	h2 em {
		font-style: normal;
		font-size: 12px;
		font-weight: 450;
		color: var(--text-faint);
	}

	ul {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 6px;
		margin: 0;
		padding: 0 10px 6px;
		list-style: none;
	}

	.upload {
		display: grid;
		grid-template-columns: 46px minmax(0, 1fr);
		align-items: start;
		width: 100%;
		padding: 0;
		text-align: left;
	}

	.time {
		padding: 11px 0 0 4px;
		font-size: 13px;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		line-height: 20px;
	}

	.time.same {
		visibility: hidden;
	}

	.box {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 2px;
		min-height: 44px;
		align-content: center;
		padding: 9px 12px 10px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface-2);
	}

	.upload:active .box {
		border-color: var(--pink);
	}

	/* Behind us, it recedes: the box, never the marks. */
	.past .box {
		border-color: var(--border);
		background: none;
	}

	.past .time,
	.past .name {
		color: var(--text-dim);
		font-weight: 520;
	}

	.line {
		display: flex;
		align-items: center;
		gap: 10px;
	}

	.name {
		flex: 1;
		min-width: 0;
		font-size: 15px;
		font-weight: 620;
		line-height: 20px;
	}

	.name,
	.sub {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.icons,
	.slot {
		flex: none;
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}

	.sub {
		font-size: 12.5px;
		color: var(--text-faint);
	}

	.sub strong {
		margin-right: 8px;
		font-weight: 600;
		color: var(--text-dim);
	}

	.slots {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 14px;
		margin-top: 4px;
	}

	.slot {
		font-size: 12.5px;
		font-variant-numeric: tabular-nums;
		color: var(--text-dim);
	}

	.flags {
		display: flex;
		flex-wrap: wrap;
		gap: 2px 12px;
		margin-top: 2px;
	}

	.flag {
		font-size: 12.5px;
		font-weight: 600;
	}

	.flag.bad {
		color: var(--danger);
	}

	.flag.warn {
		color: var(--warn);
	}

	.flag.busy,
	.flag.next {
		color: var(--pink-soft);
	}

	.now {
		display: grid;
		grid-template-columns: 46px minmax(0, 1fr);
		align-items: center;
	}

	.now span {
		padding-left: 4px;
		font-size: 12px;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		color: var(--pink);
	}

	.now i {
		height: 2px;
		border-radius: 1px;
		background: var(--pink);
	}

	.actions {
		display: grid;
		grid-template-columns: 1fr 1fr auto;
		gap: 8px;
	}

	.actions button {
		min-height: 46px;
		padding: 0 14px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface-2);
		font-size: 14px;
		font-weight: 600;
		white-space: nowrap;
	}

	.actions button:active {
		border-color: var(--pink);
	}

	.actions .delete {
		color: var(--danger);
	}
</style>
