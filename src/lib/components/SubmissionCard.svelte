<script lang="ts">
	import { onMount } from 'svelte';
	import PlatformIcon from './PlatformIcon.svelte';
	import { PLATFORMS } from '$lib/platforms';
	import { ordinal, type SubmissionInfo } from '$lib/projectrows';
	import { goneByLink, isGone } from '$lib/goneposts';
	import { gonePosts } from '$lib/stores/goneposts.svelte';
	import { playerSource, type PlayerSource } from '$lib/playersource';
	import { loadSubmissionContent, type SubmissionPostText } from '$lib/repo';
	import { youtubeId, type StatPlatform } from '$lib/releases';

	/**
	 * What is in a submission, for the hover on ProjectPick's buttons: each of
	 * its videos, playing muted, with the posts it went out as beside it and
	 * their titles and captions.
	 */
	let { submission, here = false }: { submission: SubmissionInfo; here?: boolean } = $props();

	interface Video {
		job: string;
		posts: SubmissionPostText[];
	}

	let videos = $state<Video[] | null>(null);
	let sources = $state<Record<string, PlayerSource>>({});
	let error = $state('');
	let whole = $state<Record<string, boolean>>({});
	/** Videos showing a picture; until then the still stands in. */
	let playing = $state<Record<string, boolean>>({});

	onMount(() => {
		const controller = new AbortController();
		void gonePosts.load().catch(() => {});
		loadSubmissionContent(submission.posts)
			.then((posts) => {
				if (controller.signal.aborted) return;
				const groups = new Map<string, Video>();
				for (const post of posts) {
					// One posted by hand has no upload: a video of its own.
					const key = post.job || post.key;
					const video = groups.get(key) ?? { job: post.job, posts: [] };
					video.posts.push(post);
					groups.set(key, video);
				}
				videos = [...groups.values()];
				for (const { job } of videos) {
					if (!job) continue;
					void playerSource(job, controller.signal).then((source) => {
						if (!controller.signal.aborted) sources = { ...sources, [job]: source };
					});
				}
			})
			.catch((err) => (error = err instanceof Error ? err.message : String(err)));
		return () => controller.abort();
	});

	const when = (at: number) =>
		new Date(at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

	/** Anything but simply out. */
	function stateOf(post: SubmissionPostText): string {
		// A post of its own is named by its platform's id, which also finds one replaced (kept without its link).
		const id = post.key.startsWith('p:') ? post.key.split(':').slice(2).join(':') : '';
		if (isGone(gonePosts.posts, post.platform as StatPlatform, id) || goneByLink(gonePosts.posts, post.platform, post.url)) return 'deleted';
		// YouTube and Facebook release what they hold themselves, so theirs stays `scheduled` once it is out.
		if (post.status === 'published' || (post.status === 'scheduled' && post.at <= Date.now())) return '';
		return post.status === 'pending' ? 'scheduled' : post.status;
	}

	/** A still of a video that will not play here: YouTube's, when it is there. */
	function still(video: Video): string {
		const url = video.posts.find((p) => p.platform === 'youtube')?.url;
		const id = url ? youtubeId(url) : '';
		return id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : '';
	}

	const LONG = 220;
</script>

<p class="top">
	{ordinal(submission.n)} submission
	{#if videos && videos.length > 1}<span>{videos.length} videos</span>{/if}
	{#if here}<span>where it is now</span>{/if}
</p>

{#if error}
	<p class="none">Could not read it: {error}</p>
{:else if !videos}
	<p class="none">Reading…</p>
{:else}
	{#each videos as video (video.job || video.posts[0].key)}
		{@const source = sources[video.job]}
		<div class="video">
			<div class="stage">
				{#if source?.kind === 'ready'}
					<!-- svelte-ignore a11y_media_has_caption -->
					<video
						class:waiting={!playing[video.job]}
						src={source.src}
						muted
						autoplay
						loop
						playsinline
						onloadeddata={() => (playing[video.job] = true)}
						onerror={() => (sources[video.job] = { kind: 'blocked', reason: { title: 'Can’t play it', text: '' }, elsewhere: false })}
					></video>
				{/if}
				{#if source?.kind === 'ready' && playing[video.job]}
					<!-- the video itself -->
				{:else if still(video)}
					<img src={still(video)} alt="" />
				{:else}
					<span>{video.job && source?.kind !== 'blocked' ? 'Loading the video…' : source?.kind === 'blocked' ? source.reason.title : 'Posted by hand'}</span>
				{/if}
			</div>
			<div class="posts">
				{#each video.posts as post (post.key)}
					{@const state = stateOf(post)}
					{@const text = post.text.trim()}
					<section>
						<p class="head">
							<PlatformIcon platform={post.platform} size={14} />
							<span class="name">{PLATFORMS[post.platform].label}</span>
							{#if state}<span class="state" class:bad={state === 'failed' || state === 'deleted'}>{state}</span>{/if}
							<span class="when">{when(post.at)}</span>
						</p>
						{#if post.title && PLATFORMS[post.platform].hasTitle}<p class="title">{post.title}</p>{/if}
						{#if text}
							<p class="text" class:cut={text.length > LONG && !whole[post.key]}>{text}</p>
							{#if text.length > LONG}
								<button type="button" class="more" aria-expanded={Boolean(whole[post.key])} onclick={() => (whole[post.key] = !whole[post.key])}>
									{whole[post.key] ? 'Show less' : 'Show all'}
								</button>
							{/if}
						{:else if !post.title}
							<p class="none">No caption</p>
						{/if}
					</section>
				{/each}
			</div>
		</div>
	{/each}
{/if}

<style>
	p {
		margin: 0;
	}

	.top {
		display: flex;
		align-items: baseline;
		gap: 10px;
		font-size: 13px;
		font-weight: 620;
	}

	.top span,
	.none {
		font-size: 12px;
		font-weight: 450;
		color: var(--text-dim);
	}

	.none {
		margin-top: 8px;
	}

	.video {
		display: grid;
		grid-template-columns: 168px minmax(0, 1fr);
		gap: 16px;
		margin-top: 12px;
	}

	.video + .video {
		padding-top: 14px;
		border-top: 1px solid var(--border);
	}

	.stage {
		position: sticky;
		top: 0;
		align-self: start;
		display: grid;
		place-items: center;
		width: 168px;
		min-height: 94px;
		overflow: hidden;
		border-radius: 10px;
		background: var(--bg);
		font-size: 12px;
		text-align: center;
		color: var(--text-dim);
	}

	video,
	img {
		display: block;
		width: 100%;
		max-height: 300px;
		object-fit: contain;
	}

	video.waiting {
		display: none;
	}

	.posts {
		display: grid;
		align-content: start;
		gap: 14px;
	}

	.head {
		display: flex;
		align-items: center;
		gap: 7px;
		font-size: 12px;
	}

	.name {
		font-weight: 620;
	}

	.state {
		color: var(--text-dim);
	}

	.state.bad {
		color: var(--warn);
	}

	.when {
		margin-left: auto;
		font-variant-numeric: tabular-nums;
		color: var(--text-dim);
	}

	.title {
		margin-top: 4px;
		font-size: 13px;
		font-weight: 570;
		overflow-wrap: anywhere;
	}

	.text {
		margin-top: 4px;
		font-size: 12.5px;
		line-height: 1.45;
		white-space: pre-line;
		overflow-wrap: anywhere;
		color: var(--text-dim);
	}

	.text.cut {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		overflow: hidden;
	}

	.more {
		margin-top: 3px;
		padding: 0;
		font-size: 12px;
		color: var(--pink-soft);
	}

	.more:hover {
		text-decoration: underline;
	}
</style>
