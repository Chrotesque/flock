<script lang="ts">
	import PlatformIcon from './PlatformIcon.svelte';
	import { PLATFORMS } from '$lib/platforms';
	import { dayLabel, laterWords, MONTH_NAMES } from '$lib/format';
	import type { PlatformId } from '$lib/types';

	/**
	 * Every post of one upload, opened by hovering its box in the Calendar:
	 * each platform's time, state and text, a title only where the platform
	 * has one. A post on another day than the box names its day. In a
	 * submission, every upload of it, in time order; a post gone from its
	 * platform is a single line. The phone's Calendar shows it in a sheet
	 * (`full`): larger, long texts opened by a tap, and a link to each post that is up.
	 */
	interface Post {
		id: string;
		platform: PlatformId;
		date: string;
		time: string;
		title: string;
		description: string;
		status: string;
		/** A line about the post itself: a move under way (`busy`) or turned down (`warn`). */
		note?: string;
		noteKind?: '' | 'busy' | 'warn';
		/** Gone from its platform (goneposts.ts): one line, no text. */
		gone?: boolean;
		/** Declared as paid for; null where the platform has no such thing. */
		paid?: boolean | null;
		/** An Instagram trial reel; null where the brand has none. */
		trial?: boolean | null;
		/** Its address on the platform, for `full`; '' for none to open. */
		link?: string;
	}

	let {
		posts,
		date,
		brand = '',
		product = '',
		submission = 0,
		jestr = null,
		jestrLogo = null,
		format = null,
		full = false
	}: {
		posts: Post[];
		date: string;
		brand?: string;
		/** The upload's product name, uncut — its box may end it in "…". */
		product?: string;
		/** How many uploads its submission holds; 0 when in none. */
		submission?: number;
		/** Marked as a Jestr campaign; null where that says nothing. */
		jestr?: boolean | null;
		jestrLogo?: { viewBox: string; path: string } | null;
		/** The format it tests, in the test's colour ('' for the usual way); null without format tests. */
		format?: { name: string; colour: string } | null;
		full?: boolean;
	} = $props();

	/** In the sheet a long text shows its first lines until asked for. */
	const LONG = 180;
	let whole = $state<Record<string, boolean>>({});

	function day(iso: string): string {
		const [y, m, d] = iso.split('-').map(Number);
		return `${dayLabel(new Date(y, m - 1, d).getDay())} ${d} ${MONTH_NAMES[m - 1].slice(0, 3)}`;
	}
</script>

<div class="tip" class:full>
<div class="top">
	<span class="when">{day(date)}</span>
	{#if brand}
		<span class="brand">{brand}</span>
	{/if}
	{#if product}
		<span class="product">{product}</span>
	{/if}
</div>
{#if submission > 1}
	<p class="submission">One submission with {submission - 1} other upload{submission === 2 ? '' : 's'}</p>
{/if}

{#each posts as post (post.id)}
	{@const hasTitle = PLATFORMS[post.platform].hasTitle}
	<section class="post" class:gone={post.gone}>
		<div class="head">
			<PlatformIcon platform={post.platform} size={full ? 17 : 13} />
			<span class="name">{PLATFORMS[post.platform].label}</span>
			{#if typeof post.paid === 'boolean' && !post.gone}
				<span class="mark" class:on={post.paid} role="img" aria-label={post.paid ? 'Marked as paid' : 'Not marked as paid'}>
					<svg viewBox="0 0 10 10" width="9" height="9" fill="none" aria-hidden="true">
						<path d="M6.9 3.3C6.6 2.7 5.9 2.4 5 2.4c-1.1 0-1.9.6-1.9 1.4 0 .9.9 1.1 1.9 1.3s1.9.4 1.9 1.3c0 .8-.8 1.4-1.9 1.4-.9 0-1.6-.3-1.9-.9M5 1.3v7.4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />
					</svg>
				</span>
			{/if}
			{#if typeof post.trial === 'boolean' && !post.gone}
				<span class="mark trial" class:on={post.trial} role="img" aria-label={post.trial ? 'Trial reel' : 'Not a trial reel'}>
					<svg viewBox="0 0 24 24" width="11" height="11" fill="none" aria-hidden="true">
						<path d="M6 3h12M6 21h12M7 3v3c0 3 5 4 5 6s-5 3-5 6v3M17 3v3c0 3-5 4-5 6s5 3 5 6v3" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
					</svg>
				</span>
			{/if}
			{#if post.status}
				<span class="status" class:bad={post.status === 'failed' || post.status === 'past due' || post.gone}>
					{post.status}
				</span>
			{/if}
			{#if posts.length > 1}
				<span class="later">{laterWords(posts[0].date, posts[0].time, post.date, post.time)}</span>
			{/if}
			<span class="time">{post.date === date ? '' : `${day(post.date)} · `}{post.time}</span>
		</div>
		{#if !post.gone}
			{#if post.note}
				<p class="note {post.noteKind ?? ''}">{post.note}</p>
			{/if}
			{#if hasTitle}
				<p class="title">{post.title || '(no title)'}</p>
			{/if}
			{#if post.description}
				<p class="text" class:caption={!hasTitle} class:cut={full && post.description.length > LONG && !whole[post.id]}>{post.description}</p>
			{/if}
			{#if full && post.description.length > LONG}
				<button class="more" aria-expanded={Boolean(whole[post.id])} onclick={() => (whole[post.id] = !whole[post.id])}>
					{whole[post.id] ? 'Show less' : 'Show all'}
				</button>
			{/if}
			{#if full && post.link}
				<a class="open" href={post.link} target="_blank" rel="noopener noreferrer">Open on {PLATFORMS[post.platform].label} ↗</a>
			{/if}
		{/if}
	</section>
{/each}

{#if jestr !== null || format}
	<div class="foot">
		{#if jestr !== null}
			<span class="jestr" role="img" aria-label={jestr ? 'A Jestr campaign' : 'Not a Jestr campaign'}>
				{#if jestrLogo}
					<svg viewBox={jestrLogo.viewBox} width="16" height="15" aria-hidden="true"><path d={jestrLogo.path} fill="currentColor" fill-rule="evenodd" /></svg>
				{:else}Jestr{/if}
				<svg class={jestr ? 'yes' : 'no'} viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
					<path d={jestr ? 'M3 8.5l3.4 3.4L13 4.8' : 'M4 4l8 8M12 4l-8 8'} stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
				</svg>
			</span>
		{/if}
		{#if format}
			<span class="format">Format: <span class="formatname" style:color={format.colour || null}>{format.name}</span></span>
		{/if}
	</div>
{/if}
</div>

<style>
	.top {
		display: flex;
		align-items: baseline;
		gap: 10px;
		margin-bottom: 2px;
	}

	.when {
		flex: none;
		font-size: 11px;
		font-weight: 650;
		color: var(--text-dim);
	}

	/* Right of the date; a long name wraps there. */
	.product {
		margin-left: auto;
		min-width: 0;
		text-align: right;
		overflow-wrap: anywhere;
		font-size: 12px;
		font-weight: 620;
		color: var(--text);
	}

	.submission {
		margin: 0 0 4px;
		font-size: 12px;
		font-weight: 620;
		color: var(--text);
	}

	.brand {
		flex: none;
		font-size: 11px;
		font-weight: 600;
		color: var(--text-faint);
	}

	.post {
		padding-top: 8px;
		margin-top: 8px;
		border-top: 1px solid var(--border);
	}

	/* A post on another day says a lot: its time then goes below, never off the edge. */
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 3px 7px;
		margin-bottom: 4px;
	}

	.name {
		font-size: 11.5px;
		font-weight: 620;
		color: var(--text-dim);
	}

	/* Lit when it is so, faint when not. */
	.mark {
		flex: none;
		display: grid;
		place-items: center;
		width: 16px;
		height: 16px;
		border-radius: 50%;
		background: var(--surface-2);
		color: var(--text-faint);
	}

	.mark.on {
		background: var(--ok);
		color: var(--bg);
	}

	/* Blue, so it is not read as a second $. */
	.mark.trial.on {
		background: #60a5fa;
	}

	/* The upload as a whole, under its last post. */
	.foot {
		display: flex;
		align-items: center;
		gap: 14px;
		margin-top: 9px;
		padding-top: 8px;
		border-top: 1px solid var(--border);
		font-size: 11.5px;
		font-weight: 620;
	}

	.jestr {
		flex: none;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		color: #c4a1ff;
	}

	.yes {
		color: var(--ok);
	}

	.no {
		color: var(--danger);
	}

	.format {
		min-width: 0;
		margin-left: auto;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--text-faint);
	}

	.formatname {
		color: var(--text);
	}

	.status {
		padding: 1px 6px;
		border-radius: 999px;
		background: var(--surface-2);
		font-size: 9px;
		font-weight: 700;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--text-faint);
	}

	.status.bad {
		color: var(--danger);
	}

	/* Gone from its platform: a muted red pill. */
	.post.gone .status {
		background: #5a2329;
		color: #f2c4c8;
	}

	.post.gone .head {
		margin-bottom: 0;
	}

	/* How long after the upload's first post, centred in the gap. */
	.later {
		flex: 1;
		text-align: center;
		font-size: 10.5px;
		color: var(--text-dim);
		white-space: nowrap;
	}

	.time {
		margin-left: auto;
		font-family: var(--mono);
		font-size: 10.5px;
		color: var(--text-faint);
		white-space: nowrap;
	}

	.note {
		margin: 0 0 4px;
		font-size: 11px;
		line-height: 1.4;
		color: var(--text-dim);
	}

	.note.busy {
		color: var(--pink-soft);
	}

	.note.warn {
		color: var(--warn);
	}

	/* Line breaks fold into spaces, so a caption's blank lines do not use up
	   its few lines. */
	.title,
	.text {
		margin: 0;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}

	.title {
		font-size: 12.5px;
		font-weight: 600;
		line-height: 1.35;
		-webkit-line-clamp: 2;
		line-clamp: 2;
	}

	.text {
		margin-top: 3px;
		font-size: 11.5px;
		line-height: 1.45;
		color: var(--text-dim);
		-webkit-line-clamp: 2;
		line-clamp: 2;
	}

	/* The caption is the post's text itself, not a note under a title. */
	.text.caption {
		margin-top: 0;
		font-size: 12px;
		color: var(--text);
		-webkit-line-clamp: 3;
		line-clamp: 3;
	}

	/* In the phone's sheet: read at arm's length. */
	.full .when,
	.full .brand {
		font-size: 13px;
	}

	.full .product {
		font-size: 15px;
	}

	.full .submission,
	.full .foot {
		font-size: 13px;
	}

	.full .post {
		padding-top: 13px;
		margin-top: 13px;
	}

	.full .head {
		margin-bottom: 7px;
	}

	.full .name {
		font-size: 14px;
	}

	.full .status {
		font-size: 10px;
	}

	.full .later {
		font-size: 12px;
	}

	.full .time {
		font-size: 14px;
		color: var(--text-dim);
	}

	.full .note {
		font-size: 13px;
	}

	.full .title,
	.full .text,
	.full .text.caption {
		display: block;
		overflow-wrap: anywhere;
		white-space: pre-line;
	}

	.full .title {
		font-size: 15px;
	}

	.full .text,
	.full .text.caption {
		font-size: 14px;
		line-height: 1.5;
	}

	/* Four lines, its line breaks folded. */
	.full .text.cut {
		display: -webkit-box;
		white-space: normal;
		-webkit-line-clamp: 4;
		line-clamp: 4;
	}

	.more {
		display: block;
		min-height: 40px;
		padding: 0;
		font-size: 13.5px;
		font-weight: 560;
		color: var(--pink-soft);
	}

	.open {
		display: inline-flex;
		align-items: center;
		min-height: 40px;
		margin-top: 4px;
		padding: 0 14px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		font-size: 13.5px;
		font-weight: 560;
		text-decoration: none;
		color: var(--text);
	}
</style>
