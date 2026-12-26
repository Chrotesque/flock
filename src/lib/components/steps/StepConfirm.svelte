<script lang="ts">
	import { untrack } from 'svelte';
	import PlatformIcon from '../PlatformIcon.svelte';
	import Modal from '../Modal.svelte';
	import AdaptationSummary from '../AdaptationSummary.svelte';
	import CharCount from '../CharCount.svelte';
	import { PLATFORMS } from '$lib/platforms';
	import { draft } from '$lib/stores/draft.svelte';
	import { general } from '$lib/stores/general.svelte';
	import { formatSchedule, formatBytes, formatDuration, firstLine } from '$lib/format';
	import { portal } from '$lib/portal';
	import { loadPreviewServer, loadStoredPlayer, toInstant } from '$lib/repo';
	import { mixedContent } from '$lib/storedcopy';
	import { previewCheckUrl, previewVideoUrl, previewProblem, type PreviewSource } from '$lib/preview';
	import { accounts } from '$lib/stores/accounts.svelte';
	import {
		allowanceLabel,
		allowanceWarning,
		postAllowance,
		youtubeGrantWarnings,
		YOUTUBE_EDIT_SETUP,
		type Allowance
	} from '$lib/accounts';
	import { coverAt, imageFits, imageGroups, isImagePlatform, type ImagePlatform } from '$lib/coverimage';
	import {
		tiktokProblems,
		readDisclosure,
		disclosureLabel,
		consentLinks,
		isDraft,
		CONSENT_PREFIX,
		DRAFT_INBOX_NOTICE
	} from '$lib/tiktok';
	import { facebookProblems } from '$lib/facebook';
	import { sizeProblems } from '$lib/filesize';
	import { findMentions, handleKey, mentionNotes, type MentionNote } from '$lib/tiktokmentions';
	import { tiktokHandles } from '$lib/stores/tiktokhandles.svelte';
	import { brands } from '$lib/stores/brands.svelte';
	import { projects } from '$lib/stores/projects.svelte';
	import { readStaged, stagedIndex } from '$lib/staged';
	import { mentionWords, otherBrandMentions, postTexts, type BrandMention } from '$lib/brandmention';
	import { CAMPAIGN_OPTION } from '$lib/jestrcampaign';
	import { TRIAL_OPTION, isTrial, trialWords } from '$lib/trialreel';
	import { hasPaidLabel } from '$lib/paidpartnership';
	import { hasPaidPromotion } from '$lib/studio';
	import { storageUsage } from '$lib/stores/storageusage.svelte';
	import { playlistsOf } from '$lib/playlists';
	import type { PlanRow } from '$lib/plan';
	import type { PlatformId } from '$lib/types';
	import type { VideoSlot } from '$lib/stores/draft.svelte';

	let { rows }: { rows: PlanRow[] } = $props();

	let destination = $derived(general.defaultDestination);

	/**
	 * Who the post goes out as (`accounts.postingAs`), re-read on every
	 * visit, so Instagram's post count is as fresh as the worker's last read.
	 */
	accounts.load(true);

	const accountFor = (platform: PlatformId): string => accounts.postingAs(platform);

	/** When the row goes out, for the allowance check: now, for an immediate post. */
	function dueAt(row: PlanRow): number {
		return row.immediate ? Date.now() : Date.parse(toInstant(row.date, row.time));
	}

	/** Where the count comes from and how old it is, for the tooltip. */
	function allowanceHint(allowance: Allowance): string {
		const read = allowance.fetchedAt ? new Date(allowance.fetchedAt) : null;
		const when =
			read && !Number.isNaN(read.getTime())
				? ` As the worker read it at ${read.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
				: '';
		return `Instagram allows ${allowance.total} posts through its API in any 24 hours; ${allowance.left} left.${when}`;
	}

	/**
	 * TikTok's own rules, checked once more on the resolved options, and
	 * Facebook's length limit for a reel, and each platform's largest file
	 * (filesize.ts): the worker refuses such a post
	 * rather than quietly posting another way, so it is better said here,
	 * while it can still be changed.
	 */
	function tiktokIssues(row: PlanRow): string[] {
		const video = draft.videoFor(row.platform);
		const tooBig = sizeProblems(row.platform, video.file?.size ?? video.nasFile?.size ?? video.kept?.size ?? 0);
		if (row.platform === 'facebook') return [...tooBig, ...facebookProblems(video.duration)];
		if (row.platform === 'instagram' && (isTrial(row.options) || hasPaidLabel(row.options)) && storageUsage.missing) return [...tooBig, storageUsage.missing];
		if (row.platform !== 'tiktok') return tooBig;
		return [...tooBig, ...tiktokProblems(row.options, accounts.tiktok, video.duration)];
	}

	/**
	 * TikTok's @mentions as it will read the caption that goes out: whose
	 * account each is, or why it will not link (tiktokmentions.ts). Asked
	 * about here too, for a caption that never passed through Details.
	 */
	function mentionsOf(row: PlanRow): MentionNote[] {
		// A draft goes without its caption: nothing in it can fail to link.
		if (row.platform !== 'tiktok' || isDraft(row.options)) return [];
		// Once per handle as written: a caption naming an account twice says so once.
		const notes = mentionNotes(row.description, tiktokHandles.rows);
		return notes.filter((note, i) => notes.findIndex((n) => n.mention.handle === note.mention.handle) === i);
	}
	let tiktokCaption = $derived(rows.find((row) => row.platform === 'tiktok')?.description ?? '');
	$effect(() => {
		const handles = findMentions(tiktokCaption).map((m) => handleKey(m.handle));
		if (handles.length === 0) return;
		untrack(() => {
			tiktokHandles.load();
			tiktokHandles.want(handles);
		});
	});

	/**
	 * What the YouTube channel's grant cannot do for this post: an upload-only
	 * grant adds to no playlist and cannot set paid promotion after upload.
	 * The release goes out regardless; this says what to do in Studio.
	 */
	function grantIssues(row: PlanRow): string[] {
		if (row.platform !== 'youtube') return [];
		return youtubeGrantWarnings(row.options, accounts.for('youtube'));
	}

	/**
	 * Anything short of public, for the platforms that can be set so here:
	 * YouTube's Private, and any of TikTok's non-public audiences. Null when
	 * there is nothing to warn about.
	 */
	function visibilityWarning(row: PlanRow): string | null {
		if (row.platform === 'youtube' && row.options.visibility === 'Private') return 'Private';
		if (row.platform === 'tiktok') {
			const privacy = String(row.options.privacy ?? '');
			if (privacy && privacy !== 'Public') return privacy;
		}
		return null;
	}

	function visibilityHint(row: PlanRow): string {
		if (row.platform === 'youtube') {
			return 'Uploaded as private and left private: nothing goes public at the slot.';
		}
		return `Posted for ${String(row.options.privacy).toLowerCase()} only; nobody else will see it.`;
	}

	/** "In 11h - Sat 5 Sep, 09:00", or the immediate wording on its own. */
	function whenLine(row: PlanRow): string {
		if (row.immediate) return 'Immediately, as soon as the worker picks it up';
		const rel = row.relative.charAt(0).toUpperCase() + row.relative.slice(1);
		return `${rel} - ${formatSchedule(row.date, row.time)}`;
	}

	// A still of the video itself, so the last screen before upload shows what is
	// actually being sent rather than just its file name.
	let thumbUrl = $state('');

	/**
	 * The videos going out, one per slot that still serves a row of the plan:
	 * a single entry unless platforms were given files of their own.
	 */
	let videos = $derived(
		draft.slots
			.map((entry) => ({
				...entry,
				platforms: entry.platforms.filter((id) => rows.some((row) => row.platform === id))
			}))
			.filter((entry) => entry.platforms.length > 0)
	);

	/**
	 * Another brand named in a post's text, the video's file or the project
	 * folder: how an upload meant for one brand but made for another looks
	 * here (brandmention.ts). Only with several brands; a warning, not a hold.
	 */
	function mentionsIn(texts: string[]): BrandMention[] {
		if (!brands.multiple) return [];
		return otherBrandMentions(texts, brands.currentId, brands.list, accounts.list);
	}

	let fileMentions = $derived(
		mentionsIn([
			...videos.map((entry) => {
				const video = draft.videos[entry.slot];
				return video?.nasFile?.path ?? video?.file?.name ?? video?.kept?.path ?? video?.kept?.name ?? '';
			}),
			projects.byId(draft.project)?.path ?? ''
		])
	);

	// Which video the stage shows, when there is more than one.
	let videoTab = $state<VideoSlot>('all');
	let shownVideo = $derived(
		videos.find((entry) => entry.slot === videoTab) ?? videos[0] ?? null
	);
	let shownFile = $derived(shownVideo ? draft.videos[shownVideo.slot] : null);

	let posterUrl = $state('');

	$effect(() => {
		const file = shownFile?.file;
		if (!file) {
			posterUrl = '';
			return;
		}
		const url = URL.createObjectURL(file);
		posterUrl = url;
		return () => URL.revokeObjectURL(url);
	});

	/**
	 * A NAS or local pick has no bytes in the browser, but the worker streams
	 * exactly those files for the Upload step's right-click player, so the
	 * review asks it the same way: check first, then point the player there.
	 * When the worker is not running or has not listed the file, the stage
	 * says why; the release goes out either way.
	 */
	let streamUrl = $state('');
	let streamNote = $state('');

	$effect(() => {
		const picked = shownFile?.file ? null : (shownFile?.nasFile ?? null);
		streamUrl = '';
		streamNote = '';
		if (!picked) return;
		// A local project's video the PC worker has copied to the NAS already
		// plays from there, through the publishing worker's player — so it
		// plays in any browser, not only on the PC that holds the file.
		const project = picked.local ? projects.byId(draft.project) : undefined;
		const index = project?.local ? stagedIndex(readStaged(project.staged), picked) : -1;
		const ahead = index >= 0;
		const source: PreviewSource = ahead ? 'staged' : picked.local ? 'local' : 'nas';
		const path = ahead ? `${project!.id}/${index}` : picked.path;
		const controller = new AbortController();
		// Not copied yet: say it will play from the NAS once it is.
		const say = (note: string) =>
			(streamNote = project?.local && !ahead ? `${note} It plays here from the NAS once the worker has copied it there.` : note);
		void (async () => {
			const server = ahead ? await loadStoredPlayer() : await loadPreviewServer();
			if (controller.signal.aborted) return;
			if (!server) {
				say('The worker is not running, so there is nothing to play here. The file still goes out.');
				return;
			}
			try {
				const res = await fetch(previewCheckUrl(server.url, source, path), {
					cache: 'no-store',
					signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)])
				});
				const answer: { ok?: boolean; error?: string } = await res.json();
				if (controller.signal.aborted) return;
				if (answer.ok) streamUrl = previewVideoUrl(server.url, source, path);
				else say(previewProblem(answer.error));
			} catch {
				if (controller.signal.aborted) return;
				say(`The worker is not answering at ${server.url}, so there is nothing to play here. The file still goes out.`);
			}
		})();
		return () => controller.abort();
	});

	/**
	 * The edited upload's own video (uploadedit.ts): the file PocketBase
	 * holds for one sent from the browser, else its NAS copy through the
	 * publishing worker's player (storedcopy.ts), else the folder pick it was
	 * made from through the PC's — the first that answers.
	 */
	let keptUrl = $state('');
	let keptNote = $state('');

	$effect(() => {
		const kept = shownFile && !shownFile.file && !shownFile.nasFile ? shownFile.kept : null;
		keptUrl = '';
		keptNote = '';
		if (!kept) return;
		if (kept.url) {
			keptUrl = kept.url;
			return;
		}
		const controller = new AbortController();
		void (async () => {
			const [stored, pc] = await Promise.all([loadStoredPlayer().catch(() => null), loadPreviewServer().catch(() => null)]);
			const tries: [string, PreviewSource, string][] = [];
			if (stored && !mixedContent(location.protocol, stored.url)) tries.push([stored.url, 'stored', kept.job]);
			if (pc && kept.path) tries.push([pc.url, 'nas', kept.path]);
			let last = 'No worker is playing videos, so there is nothing to play here. The upload stays as it is.';
			for (const [url, source, path] of tries) {
				try {
					const res = await fetch(previewCheckUrl(url, source, path), {
						cache: 'no-store',
						signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)])
					});
					const answer: { ok?: boolean; error?: string } = await res.json();
					if (controller.signal.aborted) return;
					if (answer.ok) {
						keptUrl = previewVideoUrl(url, source, path);
						return;
					}
					last = previewProblem(answer.error);
				} catch {
					if (controller.signal.aborted) return;
					last = `The worker is not answering at ${url}, so there is nothing to play here.`;
				}
			}
			keptNote = last;
		})();
		return () => controller.abort();
	});

	$effect(() => {
		const image = shownImage?.file ?? null;
		if (!image) {
			thumbUrl = '';
			return;
		}
		const url = URL.createObjectURL(image);
		thumbUrl = url;
		return () => URL.revokeObjectURL(url);
	});


	/**
	 * `preload="metadata"` alone leaves some browsers on a blank first paint.
	 * Nudging past zero forces a frame to be decoded and shown.
	 */
	function showFirstFrame(event: Event) {
		const video = event.currentTarget as HTMLVideoElement;
		if (video.currentTime === 0) video.currentTime = 0.1;
		// Seen: TikTok's preview rule is met for this slot, and a folder pick's
		// length — unknown until now — is checked against TikTok's limit.
		if (shownVideo) draft.markPreviewed(shownVideo.slot, video.duration);
	}

	// The latest creator info on every visit, as for the Details box.
	$effect(() => {
		if (rows.some((row) => row.platform === 'tiktok')) untrack(() => void accounts.checkTikTok());
	});

	// Which pane the stage shows: the video, or an image at the same size, so
	// the preview is actually judgeable — the reel cover of Instagram and
	// Facebook (coverimage.ts), one tab per image once they were unlinked. TikTok takes a cover *time*
	// (its `coverFrame` option), so it is not on a tab. Falls back to the
	// video if no image platform is in the plan.
	interface ImageTab {
		key: string;
		label: string;
		noun: string;
		platforms: ImagePlatform[];
		file: File | null;
	}
	let tab = $state('video');
	let imagePlatforms = $derived(rows.map((row) => row.platform).filter(isImagePlatform));
	let imageTabs = $derived.by((): ImageTab[] => {
		if (imagePlatforms.length === 0) return [];
		if (draft.imagesLinked) {
			return [
				{ key: 'image', label: 'Cover', noun: 'cover', platforms: imagePlatforms, file: draft.thumbnail }
			];
		}
		// Unlinked: Instagram's picture and YouTube's and Facebook's, TikTok on one of them.
		return imageGroups(imagePlatforms, false).map((group) => ({
			key: `image-${group.slot}`,
			label: 'Cover',
			noun: 'cover',
			platforms: group.platforms,
			file: draft.imageFor(group.platforms[0])
		}));
	});
	let shownImage = $derived(imageTabs.find((t) => t.key === tab) ?? null);
	let shownTab = $derived(shownImage ? 'image' : 'video');
	// The platforms that will actually get the image shown, and those it does not fit.
	let imageGoesTo = $derived(
		shownImage ? shownImage.platforms.filter((p) => imageFits(shownImage!.file, p)) : []
	);
	let imageMisses = $derived(
		shownImage?.file ? shownImage.platforms.filter((p) => !imageFits(shownImage!.file, p)) : []
	);
	let paneNoun = $derived(shownImage?.noun ?? 'thumbnail');
	let stageImage = $derived(shownTab === 'image' ? thumbUrl : '');
	let portrait = $state(false);

	// The thumbnail blown up to the whole window, for the last look before it
	// goes out. Portalled to <body>: a transformed ancestor would otherwise pin
	// a fixed element to the card instead of the viewport.
	let maximised = $state(false);

	let detailFor = $state<PlanRow | null>(null);
	let detailOpen = $state(false);

	function openDetail(row: PlanRow) {
		detailFor = row;
		detailOpen = true;
	}
</script>

<div class="wrap">
	<section class="card summary">
		<div class="tabs" role="tablist">
			{#each videos as entry (entry.slot)}
				{@const on = shownTab === 'video' && shownVideo?.slot === entry.slot}
				<button
					class="tab"
					class:active={on}
					role="tab"
					aria-selected={on}
					onclick={() => {
						tab = 'video';
						videoTab = entry.slot;
					}}
				>
					{#if videos.length > 1}
						{#each entry.platforms as id (id)}
							<PlatformIcon platform={id} size={14} />
						{/each}
					{/if}
					Video
				</button>
			{/each}
			{#each imageTabs as image (image.key)}
				<button
					class="tab"
					class:active={shownImage?.key === image.key}
					role="tab"
					aria-selected={shownImage?.key === image.key}
					onclick={() => (tab = image.key)}
				>
					{#each image.platforms as id (id)}
						<PlatformIcon platform={id} size={14} />
					{/each}
					{image.label}
				</button>
			{/each}
		</div>

		{#if shownTab === 'video'}
			{#if posterUrl || streamUrl || keptUrl}
				<!-- svelte-ignore a11y_media_has_caption -->
				<video
					class="poster"
					src={posterUrl || streamUrl || keptUrl}
					controls
					playsinline
					preload="metadata"
					onloadeddata={showFirstFrame}
				></video>
			{:else}
				<div class="poster empty">
					<svg viewBox="0 0 24 24" width="28" height="28" fill="none" aria-hidden="true">
						<path
							d="M4 6.5A2.5 2.5 0 0 1 6.5 4h7A2.5 2.5 0 0 1 16 6.5v11A2.5 2.5 0 0 1 13.5 20h-7A2.5 2.5 0 0 1 4 17.5v-11ZM16 9.5l4-2.2v9.4l-4-2.2"
							stroke="currentColor"
							stroke-width="1.7"
							stroke-linejoin="round"
						/>
					</svg>
					{#if shownFile?.nasFile}
						<p>{streamNote || 'Asking the worker for the file…'}</p>
					{:else if shownFile?.kept}
						<p>{keptNote || 'Asking the worker for the video…'}</p>
					{/if}
				</div>
			{/if}
		{:else if stageImage}
			<div class="stage">
				<button
					class="zoomable"
					onclick={() => (maximised = true)}
					aria-label="Show the {paneNoun} at full size"
					title="Maximise"
				>
					<img
						class="poster"
						class:portrait
						src={stageImage}
						alt="The {paneNoun}"
						onload={(e) => {
							const img = e.currentTarget as HTMLImageElement;
							portrait = img.naturalHeight > img.naturalWidth;
						}}
					/>
				</button>
				<button
					class="maximise"
					onclick={() => (maximised = true)}
					aria-label="Show the {paneNoun} at full size"
					title="Maximise"
				>
					<svg viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true">
						<path
							d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"
							stroke="currentColor"
							stroke-width="1.9"
							stroke-linecap="round"
							stroke-linejoin="round"
						/>
					</svg>
				</button>
			</div>
			{#if imageMisses.length > 0}
				<p class="imagenote">
					Goes to {imageGoesTo.map((p) => PLATFORMS[p].label).join(' and ') || 'neither platform'};
					{imageMisses.map((p) => PLATFORMS[p].label).join(' and ')} will pick a frame, because the image
					is outside its limits.
				</p>
			{/if}
		{:else if shownTab === 'image'}
			<div class="poster empty">
				<p>No {paneNoun} chosen. Each platform will pick a frame.</p>
			</div>
		{/if}

		<div class="file">
			<div class="filemeta">
				<p class="name">{(shownVideo && draft.slotName(shownVideo.slot)) || 'No file'}</p>
				<p class="sub">
					<!--
						Both routes have to report here. A watch-folder pick has a name and a
						size but no bytes in the browser, so it has no duration and no poster
						frame — reading only the uploaded file left this screen claiming "No file"
						for a video that was in fact chosen.
					-->
					{#if shownFile?.file}
						{formatBytes(shownFile.file.size)}
						{#if shownFile.duration}<span class="dot">·</span>{formatDuration(shownFile.duration)}{/if}
						<span class="dot">·</span>
						{#if destination}
							will be copied to <span class="dest">{destination.label || destination.path || 'unnamed'}</span>
						{:else}
							uploads to the NAS on confirm
						{/if}
					{:else if shownFile?.kept}
						{formatBytes(shownFile.kept.size)}
						{#if shownFile.kept.duration}<span class="dot">·</span>{formatDuration(shownFile.kept.duration)}{/if}
						<span class="dot">·</span>the queued upload's video, kept — nothing is sent again
					{:else if shownFile?.nasFile}
						{formatBytes(shownFile.nasFile.size)}
						<span class="dot">·</span>{shownFile.nasFile.local
							? 'in a local folder, copied to the NAS by the worker'
							: 'already on the NAS, nothing to transfer'}
						{#if destination}
							<span class="dot">·</span>will be copied to
							<span class="dest">{destination.label || destination.path || 'unnamed'}</span>
						{/if}
					{/if}
				</p>
			</div>
		</div>
	</section>

	{#if fileMentions.length > 0}
		<p class="warnline brandwarn">
			<svg viewBox="0 0 24 24" width="14" height="14" fill="none" aria-hidden="true">
				<path d="M12 3.5 21 19.5H3L12 3.5Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />
				<path d="M12 10v4M12 16.4v.4" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />
			</svg>
			This upload is for {brands.current?.name}, but its video or project folder names
			{fileMentions.map(mentionWords).join(' and ')}.
		</p>
	{/if}

	{#if draft.submission && rows.length === 1 && !draft.editing}
		<p class="subline">Counted with "{draft.submission.label}" as one submission on the Dashboard.</p>
	{/if}

	<ul class="rows">
		{#each rows as row (row.platform)}
			{@const def = PLATFORMS[row.platform]}
			{@const label = def.hasTitle ? row.title : firstLine(row.description)}
			{@const named = mentionsIn(postTexts(row))}
			{@const visibility = visibilityWarning(row)}
			{@const issues = tiktokIssues(row)}
			{@const grant = grantIssues(row)}
			{@const mentioned = mentionsOf(row)}
			{@const account = accountFor(row.platform)}
			{@const allowance = postAllowance(accounts.for(row.platform))}
			{@const overAllowance = allowanceWarning(allowance, dueAt(row))}
			{@const tiktokDraft = row.platform === 'tiktok' && isDraft(row.options)}
			{@const disclosure = row.platform === 'tiktok' && !tiktokDraft ? readDisclosure(row.options) : null}
			<li class="card" class:flagged={row.overLimit || row.errors > 0}>
				<span class="ic"><PlatformIcon platform={row.platform} size={20} /></span>

				<div class="body">
					<div class="titleline">
						{#if tiktokDraft}
							<p class="title">Draft for the TikTok inbox: the caption is written in TikTok</p>
						{:else}
							<p class="title" class:empty={!label}>
								{def.hasTitle ? 'Title' : 'Caption'}: {label ? `"${label}"` : '(none)'}
							</p>
						{/if}
						<button class="info" onclick={() => openDetail(row)} aria-label="Show description for {def.label}">
							<svg viewBox="0 0 24 24" width="15" height="15" fill="none">
								<circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.6" />
								<path
									d="M12 11v5.5M12 7.6v.9"
									stroke="currentColor"
									stroke-width="1.8"
									stroke-linecap="round"
								/>
							</svg>
						</button>
						<p class="date">{whenLine(row)}</p>
					</div>
					{#each named as mention (mention.brandId)}
						<p class="warnline" title="Check the brand: this goes out as {account || brands.current?.name}.">
							<svg viewBox="0 0 24 24" width="14" height="14" fill="none" aria-hidden="true">
								<path
									d="M12 3.5 21 19.5H3L12 3.5Z"
									stroke="currentColor"
									stroke-width="1.8"
									stroke-linejoin="round"
								/>
								<path d="M12 10v4M12 16.4v.4" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />
							</svg>
							Names {mentionWords(mention)}, but this upload is for {brands.current?.name}
						</p>
					{/each}
					{#if visibility}
						<p class="warnline" title={visibilityHint(row)}>
							<svg viewBox="0 0 24 24" width="14" height="14" fill="none" aria-hidden="true">
								<path
									d="M12 3.5 21 19.5H3L12 3.5Z"
									stroke="currentColor"
									stroke-width="1.8"
									stroke-linejoin="round"
								/>
								<path d="M12 10v4M12 16.4v.4" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />
							</svg>
							Visibility: {visibility}
						</p>
					{/if}
					{#if overAllowance}
						<p class="warnline">
							<svg viewBox="0 0 24 24" width="14" height="14" fill="none" aria-hidden="true">
								<path
									d="M12 3.5 21 19.5H3L12 3.5Z"
									stroke="currentColor"
									stroke-width="1.8"
									stroke-linejoin="round"
								/>
								<path d="M12 10v4M12 16.4v.4" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />
							</svg>
							{overAllowance}
						</p>
					{/if}
					{#each issues as issue (issue)}
						<p class="warnline">
							<svg viewBox="0 0 24 24" width="14" height="14" fill="none" aria-hidden="true">
								<path
									d="M12 3.5 21 19.5H3L12 3.5Z"
									stroke="currentColor"
									stroke-width="1.8"
									stroke-linejoin="round"
								/>
								<path d="M12 10v4M12 16.4v.4" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />
							</svg>
							{issue}
						</p>
					{/each}
					{#each mentioned.filter((n) => n.state !== 'found') as note (note.mention.start)}
						<p class="warnline">
							<svg viewBox="0 0 24 24" width="14" height="14" fill="none" aria-hidden="true">
								<path
									d="M12 3.5 21 19.5H3L12 3.5Z"
									stroke="currentColor"
									stroke-width="1.8"
									stroke-linejoin="round"
								/>
								<path d="M12 10v4M12 16.4v.4" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />
							</svg>
							{note.words}
						</p>
					{/each}
					{#each grant as issue (issue)}
						<p class="warnline" title="Sign the channel in again with {YOUTUBE_EDIT_SETUP} to let flock edit it after upload.">
							<svg viewBox="0 0 24 24" width="14" height="14" fill="none" aria-hidden="true">
								<path
									d="M12 3.5 21 19.5H3L12 3.5Z"
									stroke="currentColor"
									stroke-width="1.8"
									stroke-linejoin="round"
								/>
								<path d="M12 10v4M12 16.4v.4" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />
							</svg>
							{issue}
						</p>
					{/each}
					{#if tiktokDraft}
						<p class="consent">Only the video is sent. {DRAFT_INBOX_NOTICE}</p>
					{/if}
					{#if disclosure}
						<!-- TikTok's label and declaration, worded as their guidelines require.
						     ' and ' as an expression: Svelte trims spaces at the edges of a block. -->
						{#if disclosureLabel(disclosure)}
							<p class="consent">{disclosureLabel(disclosure)}</p>
						{/if}
						<p class="consent">
							{CONSENT_PREFIX}{#each consentLinks(disclosure) as link, i (link.url)}{#if i > 0}{' and '}{/if}<a
									href={link.url}
									target="_blank"
									rel="noopener">{link.label}</a
								>{/each}.
						</p>
					{/if}
					<p class="meta">
						{#if videos.length > 1}
							<span class="dot">·</span>file: {draft.slotName(draft.slotFor(row.platform))}
						{/if}
						{#if account}
							<span class="dot">·</span>as {account}
						{/if}
						{#if allowance}
							<span class="dot">·</span><span title={allowanceHint(allowance)}>{allowanceLabel(allowance)}</span>
						{/if}
						{#if mentioned.some((n) => n.state === 'found')}
							<span class="dot">·</span>mentions {mentioned
								.filter((n) => n.state === 'found')
								.map((n) => (n.name ? `@${n.key} (${n.name})` : `@${n.key}`))
								.join(', ')}
						{/if}
						{#if row.platform === 'youtube' && playlistsOf(row.options).length}
							{@const titles = playlistsOf(row.options)}
							<span class="dot">·</span>{titles.length > 1 ? 'playlists' : 'playlist'}: {titles.join(', ')}
						{/if}
						<!-- TikTok's disclosure has its own label line above, in TikTok's words. -->
						{#if row.platform === 'youtube' && hasPaidPromotion(row.options)}
							<span class="dot">·</span>paid promotion
						{/if}
						{#if row.platform === 'instagram' && isTrial(row.options)}
							<span class="dot">·</span>trial reel: non-followers only, until {trialWords(row.options[TRIAL_OPTION])}
						{/if}
						{#if row.platform === 'instagram' && hasPaidLabel(row.options)}
							<span class="dot">·</span>Paid partnership label
						{/if}
						{#if row.options[CAMPAIGN_OPTION] === true}
							<span class="dot">·</span>Jestr campaign
						{/if}
						{#if row.platform === 'tiktok' && imageFits(draft.imageFor('tiktok'), 'tiktok')}
							<span class="dot">·</span><span title="TikTok takes no cover picture: the worker holds the image 0.2 s in the video and makes it the cover"
								>cover image at the {coverAt(draft.overrides) === 'start' ? 'beginning' : 'end'}</span
							>
						{/if}
						{#if row.hits > 0}
							<span class="dot">·</span><span class="adapted">{row.hits} adapted</span>
						{/if}
						{#if row.overLimit}
							<span class="dot">·</span><span class="bad">over character limit</span>
						{/if}
						{#if row.errors > 0}
							<span class="dot">·</span><span class="bad">rule error</span>
						{/if}
					</p>
				</div>
			</li>
		{/each}
	</ul>
</div>

<svelte:window
	onkeydown={(e) => {
		if (e.key === 'Escape') maximised = false;
	}}
/>

{#if maximised && stageImage}
	<button
		class="lightbox"
		use:portal
		onclick={() => (maximised = false)}
		aria-label="Close the full-size {paneNoun}"
	>
		<img src={stageImage} alt="{paneNoun} at full size" />
	</button>
{/if}

<Modal bind:open={detailOpen} width="640px">
	{#snippet header()}
		{#if detailFor}
			<div class="dhead">
				<span class="ic"><PlatformIcon platform={detailFor.platform} size={19} /></span>
				<div>
					<h2>{PLATFORMS[detailFor.platform].label}</h2>
					<p>{formatSchedule(detailFor.date, detailFor.time)}</p>
				</div>
			</div>
		{/if}
	{/snippet}

	{#if detailFor}
		{@const def = PLATFORMS[detailFor.platform]}
		<div class="detail">
			{#if def.hasTitle}
				<div>
					<div class="blockhead">
						<span class="label">Title</span>
						<CharCount value={detailFor.title} limit={def.titleLimit} />
					</div>
					<p class="out">{detailFor.title || '(no title)'}</p>
				</div>
			{/if}

			<div>
				<div class="blockhead">
					<span class="label">{def.hasTitle ? 'Description' : 'Caption'}</span>
					<CharCount value={detailFor.description} limit={def.descriptionLimit} />
				</div>
				<p class="out pre">{detailFor.description || '(no description)'}</p>
			</div>

			<div>
				<span class="label">Adaptations applied</span>
				<AdaptationSummary hits={detailFor.allHits} compact />
			</div>

			<div>
				<span class="label">Publish options</span>
				<dl class="opts">
					{#each def.fields as field (field.key)}
						{@const value = detailFor.options[field.key]}
						<div>
							<dt>{field.label}</dt>
							<dd>
								{#if typeof value === 'boolean'}
									{value ? 'Yes' : 'No'}
								{:else if Array.isArray(value)}
									{value.length ? value.join(', ') : '—'}
								{:else}
									{value === '' || value === undefined ? '—' : value}
								{/if}
							</dd>
						</div>
					{/each}
				</dl>
			</div>
		</div>
	{/if}

	{#snippet footer()}
		<button class="btn btn-primary" onclick={() => (detailOpen = false)}>Close</button>
	{/snippet}
</Modal>

<style>
	/* The video on the left, the per-platform list beside it. */
	.wrap {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(360px, 520px);
		gap: 20px;
		align-items: start;
	}

	.summary {
		padding: 16px;
		display: grid;
		justify-items: center;
		gap: 14px;
	}

	/* A fixed 16:9 stage rather than the video's own ratio: a portrait clip would
	   otherwise be taller than the screen at this width. `contain` letterboxes
	   instead of cropping, so the frame shown is the whole frame. */
	.poster {
		width: 100%;
		/* Wide enough to watch, never taller than the screen. */
		max-width: min(100%, calc(70vh * 16 / 9));
		justify-self: center;
		aspect-ratio: 16 / 9;
		object-fit: contain;
		border-radius: 12px;
		background: #000;
		border: 1px solid var(--border-strong);
	}

	.poster.empty {
		display: grid;
		place-content: center;
		justify-items: center;
		gap: 8px;
		background: var(--bg-elev);
		color: var(--text-faint);
	}

	.poster.empty p {
		margin: 0;
		font-size: 12.5px;
	}

	/* A proper tab strip: a rule under the row, and the open tab standing on it
	   with its underline in the accent, so the row reads as tabs at a glance. */
	.tabs {
		width: 100%;
		display: flex;
		gap: 2px;
		border-bottom: 1px solid var(--border-strong);
	}

	.tab {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		margin-bottom: -1px;
		padding: 9px 16px;
		border: 1px solid transparent;
		border-bottom: 2px solid transparent;
		border-radius: 9px 9px 0 0;
		background: none;
		color: var(--text-dim);
		font: inherit;
		font-size: 12.5px;
		font-weight: 600;
		cursor: pointer;
		transition:
			color 0.12s,
			background 0.12s;
	}

	.tab:hover {
		color: var(--text);
		background: var(--surface-2);
	}

	.tab.active {
		color: var(--text);
		background: var(--surface-2);
		border-color: var(--border-strong);
		border-bottom-color: var(--pink);
	}

	.stage {
		position: relative;
		width: min(100%, calc(70vh * 16 / 9));
		justify-self: center;
	}

	.stage .poster {
		display: block;
		width: 100%;
		max-width: 100%;
	}

	.imagenote {
		margin: 8px 0 0;
		font-size: 12px;
		color: var(--warn);
	}

	/* A portrait image (a Short's or reel's cover): show it whole rather than crop it to the stage. */
	.poster.portrait {
		object-fit: contain;
		background: #000;
	}

	.zoomable {
		display: block;
		width: 100%;
		padding: 0;
		border: 0;
		background: none;
		cursor: zoom-in;
	}

	.maximise {
		position: absolute;
		top: 10px;
		right: 10px;
		display: grid;
		place-items: center;
		width: 32px;
		height: 32px;
		border-radius: 8px;
		border: 1px solid rgba(255, 255, 255, 0.18);
		background: rgba(8, 6, 14, 0.7);
		color: #fff;
		cursor: zoom-in;
	}

	.maximise:hover {
		background: rgba(8, 6, 14, 0.9);
		border-color: var(--pink);
	}

	.lightbox {
		position: fixed;
		inset: 0;
		z-index: 1000;
		display: grid;
		place-items: center;
		padding: 40px;
		border: 0;
		background: rgba(8, 6, 14, 0.94);
		cursor: zoom-out;
	}

	.lightbox img {
		max-width: 100%;
		max-height: 100%;
		object-fit: contain;
		border-radius: 8px;
		box-shadow: 0 24px 70px rgba(0, 0, 0, 0.7);
	}

	/* TikTok's declaration line: quiet, but present on every post. */
	.consent {
		margin: 4px 0 0;
		font-size: 11.5px;
		color: var(--text-faint);
	}

	.consent a {
		color: inherit;
		font-weight: 600;
	}

	.warnline {
		display: flex;
		align-items: center;
		gap: 6px;
		margin: 5px 0 0;
		font-size: 12px;
		font-weight: 650;
		color: var(--warn);
	}

	/* The video or project folder naming another brand, above the rows. */
	.warnline.brandwarn {
		margin: 0 0 8px;
		padding: 9px 14px;
		border: 1px solid rgba(251, 191, 36, 0.35);
		border-radius: var(--radius);
		background: rgba(251, 191, 36, 0.06);
		font-size: 12.5px;
	}

	.file {
		width: 100%;
		display: flex;
		align-items: center;
		gap: 12px;
	}

	.ic {
		flex: none;
		width: 34px;
		height: 34px;
		display: grid;
		place-items: center;
		border-radius: 10px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		color: var(--pink);
	}

	.filemeta {
		flex: 1;
		min-width: 0;
	}

	.name {
		margin: 0;
		font-size: 13.5px;
		font-weight: 570;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.sub {
		margin: 2px 0 0;
		font-size: 11.5px;
		color: var(--text-faint);
	}

	.dot {
		margin: 0 6px;
		opacity: 0.5;
	}

	.dest {
		color: var(--pink-soft);
		font-family: var(--mono);
		font-size: 11px;
	}

	.rows {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 8px;
	}

	.rows li {
		display: flex;
		align-items: center;
		gap: 13px;
		padding: 13px 16px;
	}

	.rows li.flagged {
		border-color: rgba(251, 191, 36, 0.35);
	}

	.rows .ic {
		color: inherit;
	}

	.body {
		flex: 1;
		min-width: 0;
	}

	/* Title left, date right, on one line — and when they meet, the title is
	   the one that wraps. */
	.titleline {
		display: flex;
		align-items: flex-start;
		gap: 7px;
	}

	.title {
		flex: 1 1 auto;
		min-width: 0;
		margin: 0;
		font-size: 13.5px;
		font-weight: 560;
		line-height: 1.4;
		overflow-wrap: anywhere;
	}

	.title.empty {
		color: var(--text-faint);
		font-style: italic;
	}

	.info {
		flex: none;
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		border-radius: 6px;
		color: var(--text-faint);
	}

	.info:hover {
		background: var(--surface-3);
		color: var(--pink);
	}

	.meta {
		margin: 2px 0 0;
		font-size: 11.5px;
		color: var(--text-faint);
	}

	/* With the platform name gone, the first item must not start with a dot. */
	.meta .dot:first-child {
		display: none;
	}

	.adapted {
		color: #cfa8fb;
	}

	.bad {
		color: var(--warn);
	}

	.date {
		flex: none;
		margin: 0 0 0 auto;
		font-size: 12.5px;
		font-weight: 570;
		line-height: 1.4;
		white-space: nowrap;
		text-align: right;
	}

	.dhead {
		display: flex;
		align-items: center;
		gap: 12px;
	}

	.dhead h2 {
		font-size: 16px;
	}

	.dhead p {
		margin: 2px 0 0;
		font-size: 12px;
		color: var(--text-dim);
	}

	.detail {
		display: grid;
		gap: 20px;
	}

	.blockhead {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 12px;
	}

	.blockhead .label {
		margin-bottom: 8px;
	}

	.out {
		margin: 0;
		padding: 11px 13px;
		border-radius: var(--radius);
		background: var(--bg-elev);
		border: 1px solid var(--border);
		font-size: 13px;
		line-height: 1.6;
	}

	.out.pre {
		white-space: pre-wrap;
		max-height: 220px;
		overflow-y: auto;
	}

	.opts {
		margin: 0;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 1px;
		background: var(--border);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		overflow: hidden;
	}

	.opts > div {
		display: flex;
		justify-content: space-between;
		gap: 10px;
		padding: 8px 11px;
		background: var(--bg-elev);
	}

	dt {
		font-size: 11.5px;
		color: var(--text-faint);
	}

	dd {
		margin: 0;
		font-size: 11.5px;
		font-weight: 550;
		text-align: right;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	@media (max-width: 1040px) {
		.wrap {
			grid-template-columns: 1fr;
		}
	}

	@media (max-width: 640px) {
		.opts {
			grid-template-columns: 1fr;
		}
	}

	.subline {
		margin: 0 0 10px;
		font-size: 12px;
		color: var(--text-dim);
	}
</style>
