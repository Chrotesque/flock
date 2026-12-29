<script lang="ts">
	import { extensionDetailsBoxes, jestrOn as jestrEnabled } from '$lib/extensions';
	import { untrack } from 'svelte';
	import { base } from '$app/paths';
	import ThumbnailPicker from '../ThumbnailPicker.svelte';
	import {
		PICKED_PLATFORMS,
		coverAt,
		imageFits,
		imageGroups,
		isImagePlatform,
		tiktokImageNote,
		withCoverAt,
		type ImagePlatform
	} from '$lib/coverimage';
	import FoldBox from '../FoldBox.svelte';
	import SubmissionPicker from '../SubmissionPicker.svelte';
	import FormatTestPicker from '../FormatTestPicker.svelte';
	import { formatTests } from '$lib/stores/formattests.svelte';
	import PlaylistPicker from '../PlaylistPicker.svelte';
	import PlatformIcon from '../PlatformIcon.svelte';
	import Checkbox from '../Checkbox.svelte';
	import TagInput from '../TagInput.svelte';
	import CharCount from '../CharCount.svelte';
	import { PLATFORMS } from '$lib/platforms';
	import { draft } from '$lib/stores/draft.svelte';
	import { settings } from '$lib/stores/settings.svelte';
	import { general } from '$lib/stores/general.svelte';
	import { JESTR_PLATFORMS, tickedIn, withTick } from '$lib/jestrcampaign';
	import { templates, tokenOf } from '$lib/stores/templates.svelte';
	import {
		loadPlaylists,
		loadRecentTags,
		scoreTitle,
		suggestTitles,
		recentTitles,
		type TitleSuggestion
	} from '$lib/repo';
	import { tagSets } from '$lib/stores/tagsets.svelte';
	import { accounts } from '$lib/stores/accounts.svelte';
	import { youtubeCanEdit, YOUTUBE_EDIT_SETUP } from '$lib/accounts';
	import { playlistsOf, withPlaylists } from '$lib/playlists';
	import { brands } from '$lib/stores/brands.svelte';
	import { mergeTagGroups, tagListLength, parseTagList } from '$lib/format';
	import { checkTags } from '$lib/tagcheck';
	import {
		audienceChoices,
		readDisclosure,
		disclosureLabel,
		consentLinks,
		CONSENT_PREFIX,
		PRIVATE_BLOCKS_BRANDED,
		BRANDED_BLOCKS_PRIVATE,
		DISCLOSURE_INCOMPLETE,
		DISCLOSURE_TOGGLE,
		DRAFT_INBOX_NOTICE,
		DRAFT_TAKES_NOTHING,
		POST_MODE_OPTION,
		postModeOf
	} from '$lib/tiktok';
	import {
		captionSegments,
		findMentions,
		handleKey,
		lowerMentions,
		mentionAt,
		mentionNotes,
		replaceMention,
		tiktokSearchUrl,
		type Mention
	} from '$lib/tiktokmentions';
	import { tiktokHandles } from '$lib/stores/tiktokhandles.svelte';
	import { ago } from '$lib/workerstatus';
	import { portal } from '$lib/portal';
	import { TRIALS_SETTING, SHARE_SETTING, isTrial, trialWords, withTrial } from '$lib/trialreel';
	import { hasPaidLabel, withPaidLabel } from '$lib/paidpartnership';
	import { hasPaidPromotion, withPaidPromotion } from '$lib/studio';
	import { storageUsage } from '$lib/stores/storageusage.svelte';
	import type { PlatformId, PlaylistIndex, TextTemplate } from '$lib/types';

	templates.load();
	general.load();
	tagSets.load();

	/* ---- which platform is being composed ---- */

	/**
	 * Keeps the composed platform valid — on first render, and after the one
	 * being edited is unticked here or disabled in Settings.
	 *
	 * Depends on the active list only: reading `composing` as a dependency would
	 * re-run this every time it is written, which is the same shape as the
	 * PlatformModal and WeekCalendar loops. Hence the untrack.
	 */
	$effect(() => {
		const active = draft.activePlatforms;
		if (active.length === 0) return;
		const current = untrack(() => draft.composing);
		if (!current || !active.includes(current)) draft.composing = active[0];
	});

	let composing = $derived(
		draft.composing && draft.activePlatforms.includes(draft.composing) ? draft.composing : null
	);
	let def = $derived(composing ? PLATFORMS[composing] : null);
	let text = $derived(composing ? draft.textFor(composing) : { title: '', description: '' });

	/* ---- YouTube's playlist, the reel cover ----
	 *
	 * The playlist is YouTube-only, so it only renders while YouTube is going
	 * to get this upload. The playlist list comes from the worker by way of PocketBase,
	 * exactly like the watch folder: the browser holds no Google credentials.
	 * The choice is per upload and lives only in the draft's overrides — there
	 * is no saved default, since no two uploads want the same one. What is kept
	 * is a list of titles (playlists.ts), as many as the upload names, which
	 * is what the worker matches on.
	 */

	let youtubeActive = $derived(draft.activePlatforms.includes('youtube'));

	// The Jestr campaign tick: one per upload, written on its YouTube, Instagram
	// and TikTok posts (jestrcampaign.ts); shown while composing one of those,
	// and only with the Jestr extension on.
	let jestrPlatforms = $derived(JESTR_PLATFORMS.filter((p) => draft.activePlatforms.includes(p)));
	let showJestrBox = $derived(
		jestrEnabled() && composing !== null && jestrPlatforms.includes(composing)
	);
	let jestrTicked = $derived(tickedIn(draft.overrides));
	// Instagram's trial reel tick (trialreel.ts): only for a brand that has
	// them switched on, or a post that already is one.
	let trialTicked = $derived(isTrial(draft.overrides.instagram));
	let showTrialBox = $derived(
		composing === 'instagram' && (settings.defaultsFor('instagram')[TRIALS_SETTING] === true || trialTicked)
	);
	// Instagram's Paid partnership label (paidpartnership.ts): offered once the
	// worker has the online storage it needs, or on a post that carries it.
	let paidTicked = $derived(hasPaidLabel(draft.overrides.instagram));
	let showPaidBox = $derived(composing === 'instagram' && (storageUsage.value?.ready === true || paidTicked));
	$effect(() => {
		if (composing === 'instagram') void storageUsage.load();
	});
	let tiktokActive = $derived(draft.activePlatforms.includes('tiktok'));
	// The image box is the cover of YouTube, Instagram and Facebook. TikTok
	// takes one of their pictures — put into its video by the worker since
	// v0.16.44 — and has no picker of its own since v0.16.45 (the user's
	// call), so its box only says where in the video the picture goes
	// (coverimage.ts).
	let imagePlatforms = $derived(draft.activePlatforms.filter(isImagePlatform));
	let imageComposing = $derived(composing && isImagePlatform(composing) ? composing : null);
	let showImageBox = $derived(imagePlatforms.length > 0 && imageComposing !== null);
	let tiktokImageBox = $derived(imageComposing === 'tiktok');
	// The picture the box in view picks: linked, one for both; unlinked, the
	// platform in view's own. TikTok takes one of them too (Instagram's, else
	// the other), but its box is its own, so the picker boxes leave it out
	// (v0.16.46, the user's call).
	let imageGroup = $derived(
		imageGroups(draft.activePlatforms, draft.imagesLinked).find(
			(g) => imageComposing !== null && g.platforms.includes(imageComposing)
		) ?? null
	);
	let boxSlot = $derived(imageGroup?.slot ?? 'thumbnail');
	let imageBoxPlatforms = $derived<ImagePlatform[]>(
		tiktokImageBox ? ['tiktok'] : (imageGroup?.platforms ?? imagePlatforms).filter((p) => p !== 'tiktok')
	);
	// Where TikTok's image goes in its video; the end unless chosen otherwise.
	let placement = $derived(coverAt(draft.overrides));
	let imageBoxLabel = $derived(tiktokImageBox ? 'Cover Time' : 'Cover');
	let imageBoxFile = $derived(imageComposing ? draft.imageFor(imageComposing) : null);
	let imageBoxDone = $derived(
		imageBoxFile !== null && imageBoxPlatforms.every((p) => imageFits(imageBoxFile, p))
	);
	// Unlinked, Instagram has its own picture and YouTube and Facebook share
	// the other, so there is something to link only with Instagram and one of
	// them ticked — or for a draft that was unlinked.
	let linkable = $derived(
		draft.activePlatforms.includes('instagram') &&
			draft.activePlatforms.some((p) => p !== 'instagram' && isImagePlatform(p) && PICKED_PLATFORMS.includes(p))
	);
	let showLinkSwitch = $derived(!tiktokImageBox && (linkable || !draft.imagesLinked));
	// The boxes follow the pill being composed, like the playlist box: the
	// TikTok box shows only while TikTok is.
	let showTiktokBox = $derived(tiktokActive && composing === 'tiktok');
	let playlists = $state<PlaylistIndex | null>(null);
	let playlistsLoading = $state(false);

	// The playlists of the channel the brand in view uploads to.
	let youtubeChannel = $derived(accounts.for('youtube')?.account_id ?? '');
	// Whether the channel's grant may add to a playlist; null until the worker has said.
	let playlistAllowed = $derived(youtubeCanEdit(accounts.for('youtube')));

	async function refreshPlaylists() {
		playlistsLoading = true;
		try {
			playlists = await loadPlaylists(untrack(() => youtubeChannel));
		} catch {
			playlists = null;
		} finally {
			playlistsLoading = false;
		}
	}
	// Re-read when the brand, and with it the channel, changes.
	$effect(() => {
		void youtubeChannel;
		untrack(() => void refreshPlaylists());
	});

	let chosenPlaylists = $derived(playlistsOf(draft.overrides.youtube));
	function setPlaylists(titles: string[]) {
		draft.overrides.youtube = withPlaylists(draft.overrides.youtube ?? {}, titles);
	}

	// Per upload as well, and off unless switched on: it changes too often to
	// be a saved default, and a default of "yes" would mislabel every other
	// video. TikTok's commercial-content disclosure, its Content Disclosure
	// Setting — inside the TikTok box, in TikTok's words, since v0.11.8.
	// YouTube's paid promotion has a box of its own (studio.ts).
	let paidPromotion = $derived(Boolean(draft.overrides.tiktok?.discloseContent));

	function setPaidPromotion(on: boolean) {
		draft.overrides.tiktok = { ...(draft.overrides.tiktok ?? {}), discloseContent: on };
	}

	/* ---- TikTok's per-post rules ----
	 *
	 * TikTok's Content Sharing Guidelines are what its Direct Post review
	 * grades, word for word: the audience picked by hand from what the account
	 * offers with nothing preselected, comments, Duet and Stitch off until
	 * ticked and greyed out where the account has them off, the disclosure kind
	 * with TikTok's own label text, and the declaration line. Hence a box of
	 * per-upload controls here rather than saved defaults in Settings. The
	 * rules and the wording live in $lib/tiktok; the account comes from the
	 * worker's creator row.
	 */
	accounts.load();

	// The latest creator info each time the box is shown, as the guidelines
	// ask: the worker reads it on request (accounts.checkTikTok), at most once
	// a minute. The line says how fresh what is shown is.
	$effect(() => {
		if (showTiktokBox) untrack(() => void accounts.checkTikTok());
	});
	let tiktokCheckLine = $derived.by(() => {
		const check = accounts.tiktokCheck;
		const read = accounts.tiktok?.fetchedAt ? Date.parse(accounts.tiktok.fetchedAt) : NaN;
		const when = Number.isFinite(read) ? ago(Date.now() - read) : 'never';
		if (check.state === 'checking') return 'Checking the account with TikTok…';
		if (check.state === 'done') return `Checked with TikTok ${when}.`;
		if (check.state === 'timeout') return `The worker holding the TikTok login did not answer; what is shown was read ${when}.`;
		if (check.state === 'failed') return `Could not check with TikTok just now; what is shown was read ${when}.`;
		return '';
	});
	let tiktokOptions = $derived(draft.overrides.tiktok ?? {});
	let tiktokAudience = $derived(String(tiktokOptions.privacy ?? ''));
	let tiktokDisclosure = $derived(readDisclosure(tiktokOptions));
	let tiktokLabel = $derived(disclosureLabel(tiktokDisclosure));
	let tiktokConsent = $derived(consentLinks(tiktokDisclosure));
	let tiktokAudiences = $derived(audienceChoices(accounts.tiktok));
	let tiktokBranded = $derived(tiktokDisclosure.disclosed && tiktokDisclosure.brandedContent);
	let tiktokLocked = $derived(
		Boolean(
			accounts.tiktok?.commentDisabled || accounts.tiktok?.duetDisabled || accounts.tiktok?.stitchDisabled
		)
	);

	// Straight to the profile, or a draft in the creator's TikTok inbox
	// (tiktok.ts): a draft takes only the video, so the box then holds none of
	// the post's choices — TikTok asks for them when the draft is posted.
	let tiktokMode = $derived(postModeOf(tiktokOptions));
	let tiktokDraft = $derived(tiktokMode === 'draft');
	let captionCopied = $state(false);
	async function copyCaption() {
		try {
			await navigator.clipboard.writeText(tiktokCaption);
			captionCopied = true;
			setTimeout(() => (captionCopied = false), 2000);
		} catch {
			captionCopied = false;
		}
	}

	function setTikTok(key: string, value: string | boolean) {
		draft.overrides.tiktok = { ...(draft.overrides.tiktok ?? {}), [key]: value };
	}

	/* ---- TikTok's caption cut-off ----
	 *
	 * A textarea cannot colour part of its own text, so a mirror of the caption
	 * sits behind it with the part past the visible length tinted, and the
	 * textarea's own text is made transparent over it. The textarea is grown to
	 * fit rather than scrolled while the mirror is there, so the two can never
	 * scroll apart.
	 */
	let captionPreview = $derived(def?.visibleCaption ?? null);
	let captionHidden = $derived(
		captionPreview === null ? 0 : Math.max(0, text.description.length - captionPreview)
	);

	$effect(() => {
		if (captionPreview === null || !descEl) return;
		void text.description;
		descEl.style.height = 'auto';
		descEl.style.height = `${descEl.scrollHeight + 2}px`;
		return () => {
			if (descEl) descEl.style.height = '';
		};
	});

	/* ---- TikTok's @mentions ----
	 *
	 * TikTok links a mention only when it is the account's handle exactly, in
	 * lower case, and a caption cannot be edited once posted
	 * (tiktokmentions.ts). So while TikTok is composed, every mention is
	 * marked in the mirror, listed under the caption with the account's own
	 * name once the worker has asked TikTok, and an upper-case one holds
	 * Continue with a button that fixes it. Typing after an @ opens a list of
	 * the accounts flock knows that fit, picked with the arrows and Enter.
	 */
	let mentionsOn = $derived(composing === 'tiktok');
	let mentions = $derived(mentionsOn ? findMentions(text.description) : []);
	let notes = $derived(mentionsOn ? mentionNotes(text.description, tiktokHandles.rows) : []);
	let caseNotes = $derived(notes.filter((n) => n.state === 'case'));
	let segments = $derived(captionSegments(text.description, captionPreview, mentions));
	let mentionStates = $derived(
		mentions.map((m) => notes.find((n) => n.mention.start === m.start)?.state ?? 'bare')
	);

	// Every handle TikTok's caption names is asked about while TikTok is
	// ticked, whichever platform is composed: a pasted caption is checked
	// before anyone looks at it.
	let tiktokCaption = $derived(draft.textFor('tiktok').description);
	$effect(() => {
		if (!tiktokActive) return;
		const handles = findMentions(tiktokCaption).map((m) => handleKey(m.handle));
		untrack(() => {
			tiktokHandles.load();
			tiktokHandles.want(handles);
		});
	});

	function segmentClass(index: number, cut: boolean): string {
		const state = index < 0 ? '' : `mention ${mentionStates[index]}`;
		return `${cut ? 'cut' : ''} ${state}`.trim();
	}

	// Where the caret is, for the popup; -1 while the caption is not focused.
	let captionCaret = $state(-1);
	let dismissedAt = $state(-1);
	let choiceIndex = $state(0);
	let mirrorEl = $state<HTMLDivElement | null>(null);
	let popAt = $state<{ left: number; top: number } | null>(null);

	function trackCaret() {
		captionCaret = descEl === document.activeElement ? (descEl?.selectionEnd ?? -1) : -1;
	}

	let activeMention = $derived(mentionsOn && captionCaret >= 0 ? mentionAt(mentions, captionCaret) : null);
	let activeIndex = $derived(activeMention ? mentions.indexOf(activeMention) : -1);
	let activeKey = $derived(activeMention ? handleKey(activeMention.handle) : '');
	let exactRow = $derived(activeKey ? tiktokHandles.rows[activeKey] : undefined);
	let popupOpen = $derived(activeMention !== null && dismissedAt !== activeMention.start);
	let choices = $derived.by(() => {
		if (!popupOpen || !activeMention) return [];
		const exact = exactRow?.status === 'found' ? [exactRow] : [];
		return [...exact, ...tiktokHandles.suggest(activeMention.handle)];
	});

	// A new mention, or a new handle typed, starts at the top of the list and
	// may be dismissed afresh.
	$effect(() => {
		void activeKey;
		choiceIndex = 0;
	});
	$effect(() => {
		const start = activeMention?.start ?? -1;
		if (start !== untrack(() => dismissedAt)) dismissedAt = -1;
	});

	// Placed under the mention as the mirror draws it; fixed and portalled,
	// so the card cannot clip it. Measured straight from the effect, which
	// runs once the mirror is updated — not on an animation frame, which a
	// background tab never runs.
	function placePopup() {
		const mark = activeIndex >= 0 ? mirrorEl?.querySelector(`[data-mention="${activeIndex}"]`) : null;
		if (!mark) {
			popAt = null;
			return;
		}
		const rect = mark.getBoundingClientRect();
		popAt = { left: Math.max(8, Math.min(rect.left, window.innerWidth - 348)), top: rect.bottom + 6 };
	}
	$effect(() => {
		if (!popupOpen) return;
		void text.description;
		void activeIndex;
		untrack(placePopup);
		window.addEventListener('scroll', placePopup, true);
		window.addEventListener('resize', placePopup);
		return () => {
			window.removeEventListener('scroll', placePopup, true);
			window.removeEventListener('resize', placePopup);
		};
	});

	function pickHandle(handle: string) {
		const mention = activeMention;
		if (!mention) return;
		const { text: next, caret: at } = replaceMention(text.description, mention, handle);
		setField('description', next);
		place('description', at);
		captionCaret = at;
		dismissedAt = mention.start;
	}

	function onCaptionKey(event: KeyboardEvent) {
		if (!popupOpen || !activeMention) return;
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			dismissedAt = activeMention.start;
			return;
		}
		if (choices.length === 0) return;
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			const step = event.key === 'ArrowDown' ? 1 : choices.length - 1;
			choiceIndex = (choiceIndex + step) % choices.length;
			return;
		}
		// Enter on a handle already typed exactly is a line break, not a pick.
		const choice = choices[choiceIndex];
		if ((event.key === 'Enter' || event.key === 'Tab') && choice.handle !== activeMention.handle) {
			event.preventDefault();
			pickHandle(choice.handle);
		}
	}

	/** Writes one mention, or every one, in lower case, leaving the caret alone. */
	function fixMention(mention: Mention | null) {
		const value = text.description;
		setField(
			'description',
			mention
				? value.slice(0, mention.start + 1) + handleKey(mention.handle) + value.slice(mention.end)
				: lowerMentions(value)
		);
	}

	let listedLabel = $derived.by(() => {
		if (!playlists?.fetchedAt) return 'never';
		const at = new Date(playlists.fetchedAt);
		if (Number.isNaN(at.getTime())) return 'never';
		const mins = Math.round((Date.now() - at.getTime()) / 60000);
		if (mins < 1) return 'just now';
		if (mins < 60) return `${mins} min ago`;
		return at.toLocaleString();
	});

	/* ---- vidIQ title score ----
	 *
	 * Held against the exact title it was measured on, so editing the title
	 * clears the number rather than leaving a stale score attached to different
	 * words.
	 */

	let scoring = $state(false);
	let scoreValue = $state<number | null>(null);
	let scoreFor = $state('');
	let scoreError = $state('');

	async function runScore() {
		if (!composing) return;
		const title = text.title;
		if (!title.trim()) return;

		scoring = true;
		scoreError = '';
		try {
			const result = await scoreTitle(title, { platform: composing, format: 'long' });
			if (result.status === 'done') {
				scoreValue = result.score;
				scoreFor = title;
			} else {
				scoreValue = null;
				scoreError = result.error;
			}
		} catch (err) {
			scoreValue = null;
			scoreError = err instanceof Error ? err.message : String(err);
		} finally {
			scoring = false;
		}
	}

	/* ---- vidIQ title suggestions ----
	 *
	 * One call returns several scored options built on what has been typed, where
	 * scoring a single title costs the same — so this is the cheaper way to
	 * compare. flock passes the channel's own recent titles along, which the
	 * browser extension on a single video page has no way to know.
	 */

	let suggesting = $state(false);
	let suggestions = $state<TitleSuggestion[]>([]);
	let suggestFor = $state('');
	let suggestError = $state('');

	async function runSuggest() {
		if (!composing) return;
		const title = text.title;
		if (!title.trim() && !text.description.trim()) return;

		suggesting = true;
		suggestError = '';
		suggestions = [];
		try {
			const previous = await recentTitles(composing, brands.currentId);
			const result = await suggestTitles(title, {
				platform: composing,
				description: text.description,
				previous,
				format: 'long'
			});
			if (result.status === 'done') {
				suggestions = result.titles;
				suggestFor = title;
				if (result.titles.length === 0) suggestError = 'vidIQ returned no suggestions.';
			} else {
				suggestError = result.error;
			}
		} catch (err) {
			suggestError = err instanceof Error ? err.message : String(err);
		} finally {
			suggesting = false;
		}
	}

	function useSuggestion(entry: TitleSuggestion) {
		setField('title', entry.title);
		// The suggestion arrived with a score, so adopting it adopts that too
		// rather than making you pay to score what vidIQ just scored.
		if (entry.score !== null) {
			scoreValue = entry.score;
			scoreFor = entry.title;
		}
		suggestions = [];
	}

	/* ---- the promoted option field ----
	 *
	 * A platform may pull one of its options onto this screen via `composeField`
	 * in the registry; today only YouTube does, for its tags. The card only
	 * appears for those platforms, so everyone else keeps the templates box at
	 * full width.
	 */

	// What the brand's last upload for each platform went out with. Read once
	// per brand: the compose screen is not where tags are edited between
	// uploads, but switching brand switches whose memory this is.
	let recentTags = $state<Partial<Record<PlatformId, Record<string, string[]>>>>({});
	$effect(() => {
		const brand = brands.currentId;
		recentTags = {};
		if (!brand) return;
		void loadRecentTags(brand).then((found) => {
			// A slower answer for a brand since switched away from is dropped.
			if (brand === brands.currentId) recentTags = found;
		});
	});

	/** The tag boxes this platform promotes, in registry order. */
	let tagFields = $derived(
		(def?.composeFields ?? [])
			.map((key) => def?.fields.find((f) => f.key === key))
			.filter((f): f is NonNullable<typeof f> => Boolean(f) && f!.type === 'tags')
	);

	/** Which box an inserted set lands in — the last one focused. */
	let lastTagKey = $state<string | null>(null);

	/** Which tag tab is showing. "final" is the merged, read-only view. */
	let tagTab = $state<string>('final');

	let activeBoxLabel = $derived(
		tagFields.find((f) => f.key === lastTagKey)?.label ?? tagFields[0]?.label ?? '—'
	);

	// Keeps the target valid when the platform changes. Depends on the field list
	// only and reads the current key through untrack: the same shape as the
	// composing effect above, for the same reason.
	$effect(() => {
		const keys = tagFields.map((f) => f.key);
		if (keys.length === 0) return;
		const current = untrack(() => lastTagKey);
		if (!current || !keys.includes(current)) lastTagKey = keys[0];
		const tab = untrack(() => tagTab);
		if (tab !== 'final' && !keys.includes(tab)) tagTab = 'final';
	});

	/**
	 * Read straight through rather than into local state. Seeding a copy is what
	 * needs the untrack dance in PlatformModal, and there is nothing to gain from
	 * it here: the override map is already the only home this value has.
	 *
	 * Override first — an empty array is a deliberate "no tags" and must not fall
	 * through. Then the list this box went out with last time, which is the whole
	 * point of remembering it. The saved default is the fallback on a fresh
	 * install.
	 */
	function tagValue(key: string): string[] {
		if (!composing) return [];
		const raw =
			draft.overrides[composing]?.[key] ??
			recentTags[composing]?.[key] ??
			settings.defaultsFor(composing)[key];
		return Array.isArray(raw) ? raw : [];
	}

	function setTagField(key: string, next: string[]) {
		if (!composing) return;
		draft.overrides[composing] = { ...(draft.overrides[composing] ?? {}), [key]: next };
	}

	/** Drops a saved set into the box that was last focused. */
	function applySet(tags: string[]) {
		const key = lastTagKey ?? tagFields[0]?.key;
		if (!key) return;
		const current = tagValue(key);
		const added = parseTagList(tags.join(','), current);
		if (added.length > 0) setTagField(key, [...current, ...added]);
	}

	function clearAllTags() {
		for (const field of tagFields) setTagField(field.key, []);
	}

	/** Which box a merged tag came from, for the tooltip on the Final tab. */
	function sourceOf(tag: string): string {
		const key = tag.toLowerCase();
		return (
			tagFields.find((f) => tagValue(f.key).some((t) => t.toLowerCase() === key))?.label ?? ''
		);
	}

	/**
	 * Deleting from the Final tab removes the tag from the box it actually lives
	 * in. Every box, in fact: the merge is case-insensitive, so a tag sitting in
	 * two boxes appears once here — taking it out of only the first would leave
	 * it to reappear the moment the list rebuilt.
	 */
	function removeEverywhere(tag: string) {
		const key = tag.toLowerCase();
		for (const field of tagFields) {
			const current = tagValue(field.key);
			const next = current.filter((t) => t.toLowerCase() !== key);
			if (next.length !== current.length) setTagField(field.key, next);
		}
	}

	/**
	 * One budget across every box, because YouTube's 500 characters cover the
	 * whole list. Counted off the *merged* list, so a tag repeated between boxes
	 * is charged once — exactly as it will be when published.
	 */
	let tagsMerged = $derived(
		mergeTagGroups(
			Object.fromEntries(tagFields.map((f) => [f.key, tagValue(f.key)])),
			tagFields.map((f) => f.key)
		)
	);
	let tagsUsed = $derived(tagListLength(tagsMerged));
	let tagsOver = $derived(tagsUsed > (def?.tagBudget?.limit ?? Infinity));

	/**
	 * A local health read on the merged list — not vidIQ's rating, which is a
	 * proprietary model over their search data and is not in their API at all.
	 * This only measures what flock can see: whether the list fits, repeats
	 * itself, or wanders away from what the video actually says.
	 */
	let tagHealth = $derived(
		checkTags(tagsMerged, `${text.title} ${text.description}`, def?.tagBudget?.limit ?? 500)
	);
	let tagIssues = $derived(tagHealth.findings.filter((f) => f.kind !== 'empty'));

	/** True while every box still shows what the last upload used, untouched. */
	let showingRecent = $derived(
		Boolean(
			composing &&
				tagFields.length > 0 &&
				tagFields.every((f) => draft.overrides[composing!]?.[f.key] === undefined) &&
				tagFields.some((f) => (recentTags[composing!]?.[f.key]?.length ?? 0) > 0)
		)
	);

	/* ---- template insertion ----
	 *
	 * A template lands wherever the caret last was, which means remembering the
	 * field and offsets before the click moves focus to the button.
	 */

	type Field = 'title' | 'description';

	let titleEl = $state<HTMLInputElement | null>(null);
	let descEl = $state<HTMLTextAreaElement | null>(null);
	let lastField = $state<Field>('description');
	let caret = { start: 0, end: 0 };

	// A new panel may not render a title at all, and its fields are fresh
	// anyway — start the caret somewhere that always exists. Depends on the
	// composed platform only, and writes nothing it reads.
	$effect(() => {
		void composing;
		lastField = 'description';
		caret = { start: 0, end: 0 };
	});

	function elementFor(field: Field) {
		return field === 'title' ? titleEl : descEl;
	}

	function remember(field: Field) {
		const el = elementFor(field);
		if (!el) return;
		lastField = field;
		caret = { start: el.selectionStart ?? 0, end: el.selectionEnd ?? 0 };
	}

	/**
	 * Writes the element as well as the store. These are controlled inputs, so
	 * Svelte only touches the DOM when the bound value actually changes — and an
	 * expansion can land on the exact string already bound (retyping the same
	 * `{name}` over the text it produced last time). The field would then keep
	 * showing the raw braces forever.
	 */
	function setField(field: Field, value: string) {
		if (!composing) return;
		draft.setText(composing, field, value);
		const el = elementFor(field);
		if (el && el.value !== value) el.value = value;
	}

	function place(field: Field, at: number) {
		const el = elementFor(field);
		if (!el) return;
		// After the DOM has taken the new value, or the caret jumps to the end.
		requestAnimationFrame(() => {
			el.focus();
			el.setSelectionRange(at, at);
			caret = { start: at, end: at };
		});
	}

	function insert(template: TextTemplate) {
		if (!composing) return;
		// A caption-only platform has no title element for the text to land in.
		const field: Field = lastField === 'title' && !def?.hasTitle ? 'description' : lastField;
		const value = draft.textFor(composing)[field];
		const next = value.slice(0, caret.start) + template.content + value.slice(caret.end);
		setField(field, next);
		place(field, caret.start + template.content.length);
	}

	/**
	 * Swaps the first `{name}` that matches a template as it is typed. Unknown
	 * names are left alone, so braces stay usable as ordinary text.
	 */
	function onFieldInput(field: Field, event: Event) {
		const el = event.currentTarget as HTMLInputElement | HTMLTextAreaElement;
		const value = el.value;
		setField(field, value);
		remember(field);

		for (const match of value.matchAll(/\{([^{}]+)\}/g)) {
			const template = templates.byName(match[1]);
			if (!template || match.index === undefined) continue;
			const next =
				value.slice(0, match.index) + template.content + value.slice(match.index + match[0].length);
			setField(field, next);
			place(field, match.index + template.content.length);
			return;
		}
	}

	/* ---- template preview on hover ---- */

	let hovered = $state<TextTemplate | null>(null);
	let popX = $state(0);
	let popY = $state(0);
	let hoverTimer: ReturnType<typeof setTimeout> | null = null;

	function previewOn(event: MouseEvent, template: TextTemplate) {
		const el = event.currentTarget as HTMLElement;
		if (hoverTimer) clearTimeout(hoverTimer);
		hoverTimer = setTimeout(() => {
			const rect = el.getBoundingClientRect();
			popX = rect.left + rect.width / 2;
			popY = rect.top - 8;
			hovered = template;
		}, 300);
	}

	function previewOff() {
		if (hoverTimer) clearTimeout(hoverTimer);
		hoverTimer = null;
		hovered = null;
	}

	$effect(() => () => {
		if (hoverTimer) clearTimeout(hoverTimer);
	});

	// The brand's format tests, for the box below to know whether to show.
	$effect(() => {
		void formatTests.load();
		return formatTests.subscribe();
	});
</script>

{#snippet linkSwitch()}
	<!--
		One picture for every platform that takes one (linked rings), or one
		each (broken rings). Shown only while there are two to link.
	-->
	<button
		class="linkswitch"
		class:on={draft.imagesLinked}
		role="switch"
		aria-checked={draft.imagesLinked}
		aria-label="Same image for every platform that takes one"
		title={draft.imagesLinked
			? 'One image for every platform that takes one. Switch off to give Instagram its own.'
			: 'Instagram has its own image; the others share one. Switch on to use one for all.'}
		onclick={() => draft.linkImages(!draft.imagesLinked)}
	>
		<svg viewBox="0 0 24 24" width="17" height="17" fill="none" aria-hidden="true">
			{#if draft.imagesLinked}
				<circle cx="8.6" cy="12" r="5" stroke="currentColor" stroke-width="1.8" />
				<circle cx="15.4" cy="12" r="5" stroke="currentColor" stroke-width="1.8" />
			{:else}
				<circle cx="6.2" cy="12" r="4.2" stroke="currentColor" stroke-width="1.8" />
				<circle cx="17.8" cy="12" r="4.2" stroke="currentColor" stroke-width="1.8" />
				<path
					d="M11 7.6 12 9.6M13 14.4l-1 2M12 4.8v1.6M12 17.6v1.6"
					stroke="currentColor"
					stroke-width="1.6"
					stroke-linecap="round"
				/>
			{/if}
		</svg>
		<span class="track"><span class="knob"></span></span>
	</button>
{/snippet}

{#snippet pencil()}
	<svg viewBox="0 0 24 24" width="11" height="11" fill="none" aria-hidden="true">
		<path
			d="M4.5 19.5h4L19 9l-4-4L4.5 15.5v4Z"
			stroke="currentColor"
			stroke-width="1.7"
			stroke-linejoin="round"
		/>
	</svg>
{/snippet}

<div class="stage">
	<div class="col">
		<section class="main card">
			{#if composing && def}
				{#if def.hasTitle}
					<div class="field">
						<div class="fieldhead">
							<label class="label" for="title">Title</label>

							{#if composing === 'youtube'}
								<!--
									The score comes back through the worker, because vidIQ has no
									REST API and its key must not ship in a static build. On
									demand rather than as you type: each call costs credits.
								-->
								<button
									class="score"
									class:done={scoreFor === text.title && scoreValue !== null}
									disabled={scoring || !text.title.trim()}
									onclick={runScore}
									title="Score this title with vidIQ"
								>
									{#if scoring}
										Scoring…
									{:else if scoreFor === text.title && scoreValue !== null}
										vidIQ {scoreValue}<span class="outof">/100</span>
									{:else}
										Score title
									{/if}
								</button>
								<button
									class="score"
									disabled={suggesting || (!text.title.trim() && !text.description.trim())}
									onclick={runSuggest}
									title="Ask vidIQ for scored alternatives built on this title"
								>
									{suggesting ? 'Thinking…' : 'Suggest'}
								</button>
							{/if}

							<CharCount value={text.title} limit={def.titleLimit} />
						</div>

						{#if composing === 'youtube'}
							{#if scoreError}
								<p class="scoreerr">{scoreError}</p>
							{/if}
							{#if suggestError}
								<p class="scoreerr">{suggestError}</p>
							{/if}

							{#if suggestions.length > 0}
								<ul class="suggestions">
									{#each suggestions as entry (entry.title)}
										<li>
											<button class="usetitle" onclick={() => useSuggestion(entry)}>
												<span class="stext">{entry.title}</span>
												{#if entry.score !== null}
													<span
														class="sscore"
														class:better={scoreValue !== null &&
															scoreFor === suggestFor &&
															entry.score > scoreValue}
													>
														{entry.score}
													</span>
												{/if}
											</button>
										</li>
									{/each}
								</ul>
								<p class="suggestnote">
									Click one to use it — its score comes with it, so adopting a suggestion costs
									nothing further. Built on your title, your description, and your last
									{def.label} titles.
								</p>
							{/if}
						{/if}
						<input
							id="title"
							class="input"
							bind:this={titleEl}
							value={text.title}
							oninput={(e) => onFieldInput('title', e)}
							onfocus={() => remember('title')}
							onclick={() => remember('title')}
							onkeyup={() => remember('title')}
							onselect={() => remember('title')}
							placeholder="Title for {def.label}"
							autocomplete="off"
						/>
					</div>
				{/if}

				<div class="field">
					<div class="fieldhead">
						<label class="label" for="description">
							{def.hasTitle ? 'Description' : 'Caption'}
						</label>
						<CharCount value={text.description} limit={def.descriptionLimit} />
					</div>
					<div class="captionwrap">
						{#if captionPreview !== null}
							<div class="mirror" aria-hidden="true" bind:this={mirrorEl}>{#each segments as segment, i (i)}<span
									class={segmentClass(segment.mention, segment.cut)}
									data-mention={segment.mention < 0 ? undefined : segment.mention}>{segment.text}</span
								>{/each}{'​'}</div>
						{/if}
						<textarea
							id="description"
							class="textarea"
							class:seethrough={captionPreview !== null}
							bind:this={descEl}
							value={text.description}
							oninput={(e) => {
								onFieldInput('description', e);
								trackCaret();
							}}
							onfocus={() => {
								remember('description');
								trackCaret();
							}}
							onclick={() => {
								remember('description');
								trackCaret();
							}}
							onkeyup={() => {
								remember('description');
								trackCaret();
							}}
							onselect={() => {
								remember('description');
								trackCaret();
							}}
							onkeydown={onCaptionKey}
							onblur={() => (captionCaret = -1)}
							role={mentionsOn ? 'combobox' : undefined}
							aria-expanded={mentionsOn ? popupOpen : undefined}
							aria-controls={mentionsOn ? 'mention-list' : undefined}
							aria-autocomplete={mentionsOn ? 'list' : undefined}
							placeholder="{def.hasTitle ? 'Description' : 'Caption'} for {def.label}"
						></textarea>
					</div>
					{#if notes.length > 0}
						<ul class="mentions">
							{#each notes as note (note.mention.start)}
								<li class={note.state}>
									<span class="mstate" aria-hidden="true">
										{#if note.state === 'found'}✓{:else if note.state === 'checking'}…{:else}!{/if}
									</span>
									<span class="mhandle">@{note.mention.handle}</span>
									{#if note.state === 'found'}
										<span class="mwords">{note.name || 'on TikTok'}</span>
									{:else if note.state === 'case'}
										<span class="mwords">will not link: TikTok handles are lower case.</span>
										<button class="mfix" onclick={() => fixMention(note.mention)}>Make it @{note.key}</button>
									{:else if note.state === 'long'}
										<span class="mwords">is longer than a TikTok handle can be.</span>
									{:else if note.state === 'missing'}
										<span class="mwords">TikTok has no public account by that name.</span>
										<a class="mfix" href={tiktokSearchUrl(note.mention.handle)} target="_blank" rel="noopener">
											Search TikTok ↗
										</a>
									{:else if note.state === 'failed'}
										<span class="mwords">{note.words.replace(/^Could not ask TikTok about @\S+: /, 'not checked: ')}</span>
										<button class="mfix" onclick={() => void tiktokHandles.recheck(note.key)}>Ask again</button>
									{:else}
										<span class="mwords">
											asking TikTok…{tiktokHandles.rows[note.key]?.error
												? ` ${tiktokHandles.rows[note.key].error}`
												: ''}
										</span>
									{/if}
								</li>
							{/each}
							{#if caseNotes.length > 1}
								<li class="mall">
									<button class="mfix" onclick={() => fixMention(null)}>Make every handle lower case</button>
								</li>
							{/if}
						</ul>
					{/if}
					{#if tiktokHandles.error && mentionsOn && notes.length > 0}
						<p class="mentionerr">Could not ask the worker about these handles: {tiktokHandles.error}</p>
					{/if}
					{#if popupOpen && popAt && activeMention}
						<div
							class="mentionpop"
							id="mention-list"
							role="listbox"
							aria-label="TikTok accounts"
							tabindex="-1"
							style="left: {popAt.left}px; top: {popAt.top}px"
							use:portal
							onmousedown={(e) => e.preventDefault()}
						>
							{#if activeKey === ''}
								<p class="popline">Type the account's handle — the part after tiktok.com/@.</p>
							{:else if !exactRow || exactRow.status === 'pending'}
								<p class="popline">
									<span class="mhandle">@{activeKey}</span> — asking TikTok…{exactRow?.error ? ` ${exactRow.error}` : ''}
								</p>
							{:else if exactRow.status === 'missing'}
								<p class="popline warn">
									TikTok has no public account <span class="mhandle">@{activeKey}</span>.
								</p>
							{:else if exactRow.status === 'failed'}
								<p class="popline warn">Could not ask TikTok about <span class="mhandle">@{activeKey}</span>.</p>
							{/if}
							{#each choices as choice, i (choice.handle)}
								<button
									class="popchoice"
									class:current={i === choiceIndex}
									role="option"
									aria-selected={i === choiceIndex}
									tabindex="-1"
									onclick={() => pickHandle(choice.handle)}
									onmouseenter={() => (choiceIndex = i)}
								>
									<span class="mhandle">@{choice.handle}</span>
									<span class="popname">{choice.name}</span>
									{#if choice.handle === activeKey}
										<span class="popexact">✓ this handle</span>
									{:else if choice.used}
										<span class="popused">used before</span>
									{/if}
								</button>
							{/each}
							{#if activeMention.handle !== activeKey && exactRow?.status === 'found'}
								<p class="popnote">Picking it writes @{activeKey}: upper case would not link.</p>
							{/if}
							{#if activeKey}
								<a class="popsearch" href={tiktokSearchUrl(activeMention.handle)} target="_blank" rel="noopener">
									Search TikTok for “{activeMention.handle}” ↗
								</a>
							{/if}
						</div>
					{/if}
					{#if captionPreview !== null}
						<p class="cutnote" class:over={captionHidden > 0}>
							{#if captionHidden > 0}
								{captionHidden} characters sit behind "more" — {def.label} shows about the first
								{captionPreview} under the video.
							{:else}
								{def.label} shows about the first {captionPreview} characters under the video;
								anything past that turns red here.
							{/if}
						</p>
					{/if}
				</div>

				<p class="note">{def.fieldNote}</p>

				<!-- Templates belong to the text, so they live in the same card as it
				     — which is also what frees the row below for a full-width tags
				     box. -->
				<div class="tpl">
					<header class="tplhead">
						<span class="label">Templates</span>
						<a
							class="edit"
							href="{base}/settings?section=templates"
							title="Edit templates"
							aria-label="Edit templates"
						>
							{@render pencil()}
						</a>
						<span class="tplnote">
							Click to drop one in at the cursor, or type its name in braces.
						</span>
					</header>

					{#if templates.loading}
						<p class="tplempty">Loading…</p>
					{:else if templates.items.length === 0}
						<p class="tplempty">
							None yet — add reusable text in
							<a href="{base}/settings?section=templates">Settings</a>.
						</p>
					{:else}
						<div class="chips">
							{#each templates.items as template (template.id)}
								<button
									class="chip"
									onclick={() => insert(template)}
									onmouseenter={(e) => previewOn(e, template)}
									onmouseleave={previewOff}
									onfocus={(e) => previewOn(e as unknown as MouseEvent, template)}
									onblur={previewOff}
								>
									{template.name.trim() || 'Unnamed'}
								</button>
							{/each}
						</div>
						<p class="target">
							Inserts into <strong>{def.label}</strong>'s
							<strong>
								{#if lastField === 'title' && def.hasTitle}title{:else if def.hasTitle}description{:else}caption{/if}
							</strong>.
						</p>
					{/if}
				</div>
			{:else}
				<p class="emptypanel">Pick a platform above to start writing.</p>
			{/if}
		</section>

		{#if tagFields.length > 0 && def && composing}
			<section class="tagcard card">
				<header class="taghead">
					<span class="label">Tags</span>
					<a
						class="edit"
						href="{base}/settings?platform={composing}&tab=tags"
						title="Edit tag sets"
						aria-label="Edit tag sets"
					>
						{@render pencil()}
					</a>

					{#if tagsMerged.length > 0}
						<span
							class="health"
							class:poor={tagHealth.score < 60}
							class:fair={tagHealth.score >= 60 && tagHealth.score < 85}
							title="flock's own check — not vidIQ's rating"
						>
							Health {tagHealth.score}<span class="tagtotal">/100</span>
						</span>
					{/if}

					<span class="tagbudget" class:over={tagsOver}>
						{tagsUsed} / {def.tagBudget?.limit} characters
						<span class="tagtotal">· {tagsMerged.length} tags in total</span>
					</span>
				</header>

				{#if tagsOver}
					<p class="tagwarn">
						Over {def.label}'s limit — the upload would be rejected. A tag containing a space is
						counted as though it were quoted, and the separators count too.
					</p>
				{/if}

				<!--
					One box at a time, full width. Four side by side left each too
					narrow to read a filled list in; tabs give the whole width to
					whichever group is being worked on. "Final" is the merged result —
					read-only, because it is computed, and copyable because that is the
					only reason to look at it.
				-->
				<div class="tagtabs" role="tablist">
					<button
						class="tagtab"
						class:on={tagTab === 'final'}
						role="tab"
						aria-selected={tagTab === 'final'}
						onclick={() => (tagTab = 'final')}
					>
						Final Tags
						<em>{tagsMerged.length}</em>
					</button>
					{#each tagFields as field (field.key)}
						<button
							class="tagtab"
							class:on={tagTab === field.key}
							role="tab"
							aria-selected={tagTab === field.key}
							onclick={() => {
								tagTab = field.key;
								lastTagKey = field.key;
							}}
						>
							{field.label}
							<em>{tagValue(field.key).length}</em>
						</button>
					{/each}
					<button
						class="tagclear"
						onclick={clearAllTags}
						disabled={tagsMerged.length === 0}
						aria-label="Remove every tag from every box"
						title="Remove every tag from every box"
					>
						<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
							<path
								d="M4 4l8 8M12 4l-8 8"
								fill="none"
								stroke="currentColor"
								stroke-width="1.9"
								stroke-linecap="round"
							/>
						</svg>
					</button>
				</div>

				{#if tagTab === 'final'}
					<div class="finalbox">
						{#if tagsMerged.length === 0}
							<p class="finalempty">
								Nothing yet. Fill any of the other tabs and the combined list appears here.
							</p>
						{:else}
							<div class="finaltags">
								{#each tagsMerged as tag (tag.toLowerCase())}
									{@const from = sourceOf(tag)}
									<span class="tag" title={from ? `From ${from}` : ''}>
										{tag}
										<button onclick={() => removeEverywhere(tag)} aria-label="Remove {tag}">
											<svg viewBox="0 0 12 12" width="9" height="9">
												<path
													d="M3 3l6 6M9 3l-6 6"
													stroke="currentColor"
													stroke-width="1.7"
													stroke-linecap="round"
												/>
											</svg>
										</button>
									</span>
								{/each}
							</div>
							<p class="finalnote">
								The single list {def.label} receives — every box merged, in tab order, with
								duplicates removed. Removing one here takes it out of whichever box it came
								from; hover a tag to see which.
							</p>

							{#if tagIssues.length > 0}
								<ul class="checks">
									{#each tagIssues as finding (finding.kind)}
										<li class={finding.severity}>
											<span class="checkmsg">{finding.message}</span>
											{#if finding.cost > 0}
												<span class="checkcost">−{finding.cost}</span>
											{/if}
											{#if finding.tags.length > 0}
												<span class="checktags">{finding.tags.join(', ')}</span>
											{/if}
										</li>
									{/each}
								</ul>
								<p class="checknote">
									flock's own check, not vidIQ's rating — that one is a model over their search
									data and is not in their API. This reads only what is here: whether the list
									fits, repeats itself, or drifts from what the video says.
								</p>
							{/if}
						{/if}
					</div>
				{:else}
					{#each tagFields as field (field.key)}
						{#if tagTab === field.key}
							<div class="tagbox">
								<TagInput
									value={tagValue(field.key)}
									placeholder="Paste a comma-separated list, or type one and press Enter"
									clearable
									label={field.label}
									big
									onfocus={() => (lastTagKey = field.key)}
									onchange={(next) => setTagField(field.key, next)}
								/>
							</div>
						{/if}
					{/each}
				{/if}

				{#if tagSets.items.length > 0}
					<div class="tagsets">
						<span class="setlabel">Add a set</span>
						{#each tagSets.items as set (set.id)}
							<button
								class="chip"
								disabled={set.tags.length === 0 || tagTab === 'final'}
								onclick={() => applySet(set.tags)}
								title="{set.tags.length} tags into {activeBoxLabel}"
							>
								{set.name.trim() || 'Unnamed'}
								<em>{set.tags.length}</em>
							</button>
						{/each}
						<span class="settarget">
							{#if tagTab === 'final'}
								pick a box first
							{:else}
								into <strong>{activeBoxLabel}</strong>
							{/if}
						</span>
					</div>
				{/if}

				{#if showingRecent}
					<p class="reused">
						Carried over from your last {def.label} upload.
						<button class="relink" onclick={clearAllTags}>Clear all</button>
					</p>
				{/if}
			</section>
		{/if}
	</div>

	<div class="aside">
	<div class="side">

		<!-- The upload's, not a platform's: shown whichever one is composed. Never folded — it is one line. -->
		<FoldBox label="Product name">
			<input
				class="input"
				type="text"
				maxlength="200"
				placeholder="The game this video is about"
				aria-label="Product name"
				bind:value={draft.product}
			/>
		</FoldBox>

		<!-- The brand's running format tests (formattest.ts), when this profile uses them. -->
		{#if general.value.formatTests && formatTests.available && (formatTests.running(brands.currentId).length > 0 || draft.formatTest)}
			<FoldBox
				label="Format test"
				done={Boolean(draft.formatTest)}
				summary={formatTests.byId(draft.formatTest)?.name ?? ''}
			>
				<FormatTestPicker />
			</FoldBox>
		{/if}

		<!-- An upload to one platform can be counted with an earlier one (submissions.ts). -->
		{#if draft.activePlatforms.length === 1 && !draft.editing}
			<FoldBox label="Submission" platforms={draft.activePlatforms} done={Boolean(draft.submission)} summary={draft.submission?.label ?? ''}>
				<SubmissionPicker />
			</FoldBox>
		{/if}

		{#if showJestrBox}
			<FoldBox label="Jestr" platforms={jestrPlatforms}>
				<Checkbox
					checked={jestrTicked}
					label="Jestr campaign"
					onchange={(next) => (draft.overrides = withTick(draft.overrides, next))}
				/>
			</FoldBox>
		{/if}

		{#if showTrialBox}
			<FoldBox label="Trial Reel" platforms={['instagram']}>
				<Checkbox
					checked={trialTicked}
					label="Post as a trial reel"
					onchange={(next) => (draft.overrides = withTrial(draft.overrides, next))}
				/>
				{#if trialTicked}
					{@const own = draft.overrides.instagram?.trial}
					<p class="boxnote">
						Only people who do not follow the account see it, until {trialWords(
							typeof own === 'string' ? own : settings.defaultsFor('instagram')[SHARE_SETTING]
						)}. It is in no feed and takes no collaborators.
					</p>
					{#if storageUsage.missing}
						<p class="boxnote warn">{storageUsage.missing}</p>
					{/if}
				{/if}
			</FoldBox>
		{/if}

		{#if composing === 'youtube'}
			<FoldBox label="Paid Promotion" platforms={['youtube']}>
				<Checkbox
					checked={hasPaidPromotion(draft.overrides.youtube)}
					label="Includes paid promotion"
					onchange={(next) => (draft.overrides = withPaidPromotion(draft.overrides, next))}
				/>
				{#if hasPaidPromotion(draft.overrides.youtube)}
					<p class="boxnote">YouTube shows viewers “Includes paid promotion” when the video starts.</p>
				{/if}
			</FoldBox>
		{/if}

		{#if showPaidBox}
			<FoldBox label="Paid Partnership" platforms={['instagram']}>
				<Checkbox
					checked={paidTicked}
					label="Paid partnership label"
					onchange={(next) => (draft.overrides = withPaidLabel(draft.overrides, next))}
				/>
				{#if paidTicked}
					<p class="boxnote">Instagram shows “Paid partnership” on the reel, for ads and branded content.</p>
					{#if storageUsage.missing && !trialTicked}
						<p class="boxnote warn">{storageUsage.missing}</p>
					{/if}
				{/if}
			</FoldBox>
		{/if}

		{#if showTiktokBox}
			<section class="videocard card tiktokbox">
				<span class="label">
					Post to TikTok
					<span class="icons"><PlatformIcon platform="tiktok" size={13} /></span>
				</span>

				<div class="coverat first" role="radiogroup" aria-label="How the video goes to TikTok">
					<span class="coveratlabel">Send</span>
					{#each [['direct', 'As a post'], ['draft', 'As a draft']] as [value, label] (value)}
						<button
							class="coveratopt"
							class:on={tiktokMode === value}
							role="radio"
							aria-checked={tiktokMode === value}
							onclick={() => setTikTok(POST_MODE_OPTION, value)}
						>
							{label}
						</button>
					{/each}
				</div>

				{#if accounts.tiktok}
					<p class="ttline">
						{tiktokDraft ? 'Sending to' : 'Posting as'} <strong>{accounts.tiktok.nickname || accounts.tiktok.username}</strong>
						<span class="ttfaint">@{accounts.tiktok.username}</span>
					</p>
					{#if tiktokCheckLine}
						<p class="ttnote ttfaint" class:ttwarn={accounts.tiktokCheck.state === 'failed' || accounts.tiktokCheck.state === 'timeout'}>
							{tiktokCheckLine}
						</p>
					{/if}
				{:else}
					<p class="ttline ttfaint">
						The worker has not read the TikTok account yet. Once it runs, the account and
						the audiences it offers appear here.
					</p>
				{/if}

				{#if tiktokDraft}
					<p class="ttnote">flock uploads the video to your TikTok inbox at its slot. {DRAFT_INBOX_NOTICE}</p>
					<p class="ttnote ttfaint">{DRAFT_TAKES_NOTHING}</p>
					{#if tiktokCaption.trim()}
						<button class="btn ttcopy" onclick={() => void copyCaption()}>
							{captionCopied ? 'Caption copied' : 'Copy the caption for TikTok'}
						</button>
					{/if}
				{:else}
				<label class="ttfield">
					<span class="ttlabel">Who can view this video</span>
					<select
						class="playlist"
						value={tiktokAudience}
						onchange={(e) => setTikTok('privacy', e.currentTarget.value)}
					>
						<option value="">Choose…</option>
						{#each tiktokAudiences as choice (choice)}
							<option
								value={choice}
								disabled={choice === 'Private' && tiktokBranded}
								title={choice === 'Private' && tiktokBranded ? BRANDED_BLOCKS_PRIVATE : undefined}
							>
								{choice}
							</option>
						{/each}
					</select>
				</label>
				{#if tiktokBranded}
					<p class="ttnote">{BRANDED_BLOCKS_PRIVATE}</p>
				{/if}

				<span class="ttlabel">Allow users to</span>
				<div class="ttchecks">
					<Checkbox
						checked={tiktokOptions.allowComments === true}
						label="Comment"
						disabled={accounts.tiktok?.commentDisabled ?? false}
						onchange={(next) => setTikTok('allowComments', next)}
					/>
					<Checkbox
						checked={tiktokOptions.allowDuet === true}
						label="Duet"
						disabled={accounts.tiktok?.duetDisabled ?? false}
						onchange={(next) => setTikTok('allowDuet', next)}
					/>
					<Checkbox
						checked={tiktokOptions.allowStitch === true}
						label="Stitch"
						disabled={accounts.tiktok?.stitchDisabled ?? false}
						onchange={(next) => setTikTok('allowStitch', next)}
					/>
				</div>
				{#if tiktokLocked}
					<p class="ttnote ttfaint">Greyed-out options are switched off in the account's own settings.</p>
				{/if}

				<button
					class="ttswitch"
					role="switch"
					aria-checked={paidPromotion}
					title={DISCLOSURE_INCOMPLETE}
					onclick={() => setPaidPromotion(!paidPromotion)}
				>
					<span class="tttrack"><span class="ttknob"></span></span>
					<span>{DISCLOSURE_TOGGLE}</span>
				</button>

				{#if tiktokDisclosure.disclosed}
					<div class="ttchecks" title={DISCLOSURE_INCOMPLETE}>
						<Checkbox
							checked={tiktokDisclosure.yourBrand}
							label="Your brand"
							onchange={(next) => setTikTok('brandOrganic', next)}
						/>
						<Checkbox
							checked={tiktokDisclosure.brandedContent}
							label="Branded content"
							disabled={tiktokAudience === 'Private'}
							onchange={(next) => setTikTok('brandContent', next)}
						/>
					</div>
					{#if tiktokAudience === 'Private'}
						<p class="ttnote">{PRIVATE_BLOCKS_BRANDED}</p>
					{/if}
					{#if tiktokLabel}
						<p class="ttnote">{tiktokLabel}</p>
					{/if}
				{/if}

				<!-- ' and ' as an expression: Svelte trims spaces at the edges of a block. -->
				<p class="ttconsent">
					{CONSENT_PREFIX}{#each tiktokConsent as link, i (link.url)}{#if i > 0}{' and '}{/if}<a
							href={link.url}
							target="_blank"
							rel="noopener">{link.label}</a
						>{/each}.
				</p>
				{/if}

				{#each draft.tiktokProblems as problem (problem)}
					<p class="warnbox tt">{problem}</p>
				{/each}
			</section>
		{/if}

		{#if youtubeActive && composing === 'youtube'}
			<FoldBox
				label={chosenPlaylists.length > 1 ? 'Playlists' : 'Playlist'}
				platforms={['youtube']}
				done={chosenPlaylists.length > 0}
				foldOnDone={false}
			>
				<PlaylistPicker
					chosen={chosenPlaylists}
					items={playlists?.items ?? []}
					disabled={!playlists?.items.length}
					onchange={setPlaylists}
				/>
				{#if playlistsLoading}
					<p class="nasnote">Looking…</p>
				{:else if !playlists}
					<p class="nasnote">The worker has not listed the channel's playlists yet.</p>
				{:else if playlists.error}
					<p class="nasnote bad">{playlists.error}</p>
				{:else}
					<p class="nasnote faint">
						{playlists.items.length} on the channel, listed {listedLabel}.
						<button class="relink" onclick={refreshPlaylists}>Refresh</button>
					</p>
				{/if}
				{#if playlistAllowed === false}
					<p class="nasnote bad">
						This channel's grant is upload-only, so the video will not be added. Sign it in again with
						<code>{YOUTUBE_EDIT_SETUP}</code>.
					</p>
				{:else if playlistAllowed === null}
					<p class="nasnote faint">
						Adding needs the worker authorised with <code>--with-playlists</code>.
					</p>
				{/if}
			</FoldBox>
		{/if}

		{#if showImageBox}
			{#key imageBoxLabel}
				{#if tiktokImageBox}
					<!--
						TikTok takes no picture, only a moment: Instagram's or Facebook's
						picture is held 0.2 s in its video. Never folded — the choice is
						all the box holds, and it always has one (the end by default).
					-->
					<FoldBox label={imageBoxLabel} platforms={imageBoxPlatforms} done={false}>
						<div class="coverat first" role="radiogroup" aria-label="Where TikTok's cover image goes">
							<span class="coveratlabel">In the video</span>
							{#each [['start', 'Beginning'], ['end', 'End']] as [value, label] (value)}
								<button
									class="coveratopt"
									class:on={placement === value}
									role="radio"
									aria-checked={placement === value}
									onclick={() => (draft.overrides = withCoverAt(draft.overrides, value as 'start' | 'end'))}
								>
									{label}
								</button>
							{/each}
						</div>
						<p class="boxnote">{tiktokImageNote(draft.activePlatforms, draft.imagesLinked, imageBoxFile)}</p>
						<p class="boxnote">
							TikTok takes no cover picture, so the image is held for 0.2 s at the {placement === 'start'
								? 'beginning'
								: 'end'} of the video and made its cover.{placement === 'start'
								? ' At the beginning it is the first thing viewers see.'
								: ' At the end it leaves the opening untouched; viewers who reach the end see it before the loop.'}
						</p>
					</FoldBox>
				{:else}
					<FoldBox
						label={imageBoxLabel}
						platforms={imageBoxPlatforms}
						done={imageBoxDone}
						summary={imageBoxFile?.name ?? ''}
						action={showLinkSwitch ? linkSwitch : undefined}
					>
						{#if boxSlot === 'cover'}
							<ThumbnailPicker platforms={imageBoxPlatforms} bind:file={draft.cover} />
						{:else}
							<ThumbnailPicker platforms={imageBoxPlatforms} bind:file={draft.thumbnail} />
						{/if}
					</FoldBox>
				{/if}
			{/key}
		{/if}

		<!-- What extensions add for the platform composed (extensions.ts DetailsBox). -->
		{#if !draft.editing}
			{#each extensionDetailsBoxes(composing) as box (box.label)}
				<FoldBox label={box.label} platforms={[box.platform]} done={box.done?.() ?? false} foldOnDone={false} summary={box.summary?.() ?? ''}>
					<box.Box />
				</FoldBox>
			{/each}
		{/if}
	</div>
	</div>
</div>

{#if hovered}
	<div class="preview" style="left: {popX}px; top: {popY}px" role="tooltip" use:portal>
		<p class="previewname">
			{hovered.name.trim() || 'Unnamed'}
			{#if hovered.name.trim()}
				<span class="previewtoken">{'{'}{tokenOf(hovered.name)}{'}'}</span>
			{/if}
		</p>
		<p class="previewbody">{hovered.content || '(empty)'}</p>
	</div>
{/if}


<style>
	.stage {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 20px;
		align-items: start;
	}

	/* The side column: platforms, then the per-upload boxes for whichever
	   platform is being composed. Fixed width, so only the compose card gives
	   when the window does; below 1040px the whole stage stacks. */
	.aside {
		display: grid;
		grid-template-columns: 300px;
		gap: 20px;
		align-items: start;
		position: sticky;
		top: 0;
	}

	/* The compose card and the boxes under it, as their own column.
	   They used to be two rows of .stage that .side spanned — and a spanning
	   item taller than the rows it covers has its excess distributed into them,
	   which silently reopened the gap here to 60px however small row-gap was
	   set. Separate columns cannot inflate each other. */
	.col {
		min-width: 0;
		display: grid;
		gap: 12px;
		align-content: start;
	}

	/* ---- compose panel ---- */

	.main {
		padding: 22px;
		display: grid;
		gap: 20px;
	}








	.fieldhead {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 12px;
	}

	.fieldhead .label {
		margin-bottom: 8px;
	}

	/* Sits between the label and the character count, so the title row carries
	   everything about the title. */
	.score {
		margin-right: auto;
		margin-left: 10px;
		padding: 2px 9px;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--bg-elev);
		color: var(--text-dim);
		font-size: 10.5px;
		font-weight: 600;
		transition: color 0.14s, border-color 0.14s;
	}

	.score:hover:not(:disabled) {
		color: var(--text);
		border-color: var(--pink);
	}

	.score:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	.score.done {
		border-color: var(--ok);
		color: var(--ok);
	}

	.outof {
		opacity: 0.6;
		font-weight: 400;
	}

	.suggestions {
		list-style: none;
		margin: 0 0 12px;
		padding: 0;
		display: grid;
		gap: 5px;
	}

	.usetitle {
		width: 100%;
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 8px 10px;
		border-radius: var(--radius-sm);
		border: 1px solid var(--border);
		background: var(--bg-elev);
		text-align: left;
		transition: border-color 0.14s, background 0.14s;
	}

	.usetitle:hover {
		border-color: var(--pink);
		background: var(--accent-grad-soft);
	}

	.stext {
		flex: 1;
		min-width: 0;
		font-size: 13px;
		color: var(--text);
	}

	.sscore {
		flex: none;
		min-width: 26px;
		padding: 1px 6px;
		border-radius: 999px;
		background: var(--surface-3);
		color: var(--text-dim);
		font-size: 10.5px;
		font-weight: 700;
		text-align: center;
		font-variant-numeric: tabular-nums;
	}

	/* Marked only when it actually beats the score already on screen. */
	.sscore.better {
		background: rgba(52, 211, 153, 0.16);
		color: var(--ok);
	}

	.suggestnote {
		margin: 0 0 6px;
		font-size: 10.5px;
		line-height: 1.45;
		color: var(--text-faint);
	}

	.scoreerr {
		margin: 0 0 6px;
		font-size: 11px;
		color: var(--danger);
	}

	.note {
		margin: -6px 0 0;
		font-size: 11.5px;
		color: var(--text-faint);
		line-height: 1.45;
	}

	.emptypanel {
		margin: 0;
		padding: 26px 0;
		text-align: center;
		font-size: 13px;
		color: var(--text-faint);
	}

	/* ---- templates ---- */

	/* Templates now sit inside the compose card, below the text they insert
	   into — which is also what frees the row beneath for full-width tags. */
	.tpl {
		padding-top: 16px;
		border-top: 1px solid var(--border);
	}

	/* ---- tags: full width, one shared budget ---- */

	.tagcard {
		padding: 16px 18px 18px;
	}

	.taghead {
		display: flex;
		align-items: center;
		gap: 10px;
		flex-wrap: wrap;
		margin-bottom: 12px;
	}

	.taghead .label {
		margin-bottom: 0;
	}

	/* flock's own read, kept visually distinct from the character budget so the
	   two are not mistaken for one number. */
	.health {
		margin-left: auto;
		padding: 2px 9px;
		border-radius: 999px;
		border: 1px solid var(--ok);
		color: var(--ok);
		font-size: 10.5px;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}

	.health.fair {
		border-color: var(--warn);
		color: var(--warn);
	}

	.health.poor {
		border-color: var(--danger);
		color: var(--danger);
	}

	.checks {
		list-style: none;
		margin: 12px 0 0;
		padding: 0;
		display: grid;
		gap: 6px;
	}

	.checks li {
		display: flex;
		align-items: baseline;
		flex-wrap: wrap;
		gap: 4px 8px;
		padding: 7px 10px;
		border-radius: var(--radius-sm);
		background: var(--bg-elev);
		border-left: 2px solid var(--text-faint);
		font-size: 11.5px;
		line-height: 1.45;
		color: var(--text-dim);
	}

	.checks li.error {
		border-left-color: var(--danger);
		color: var(--danger);
	}

	.checks li.warn {
		border-left-color: var(--warn);
	}

	.checkcost {
		font-family: var(--mono);
		font-size: 10px;
		color: var(--text-faint);
	}

	.checktags {
		flex-basis: 100%;
		font-size: 10.5px;
		color: var(--text-faint);
		overflow-wrap: anywhere;
	}

	.checknote {
		margin: 10px 0 0;
		font-size: 10.5px;
		line-height: 1.45;
		color: var(--text-faint);
	}

	.tagbudget {
		margin-left: auto;
		font-size: 11.5px;
		font-weight: 600;
		color: var(--text-dim);
		font-variant-numeric: tabular-nums;
	}

	.tagbudget.over {
		color: var(--danger);
	}

	.tagtotal {
		font-weight: 400;
		color: var(--text-faint);
	}

	.tagwarn {
		margin: 0 0 12px;
		padding: 8px 11px;
		border-radius: var(--radius-sm);
		background: rgba(248, 113, 113, 0.1);
		border: 1px solid rgba(248, 113, 113, 0.3);
		color: var(--danger);
		font-size: 11.5px;
		line-height: 1.45;
	}

	/* ---- one tag box at a time ---- */

	/* Empties every box at once, from the far end of the tab strip. */
	.tagclear {
		margin-left: auto;
		align-self: center;
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		border-radius: 7px;
		border: 0;
		background: none;
		color: var(--text-faint);
		cursor: pointer;
	}

	.tagclear:hover:not(:disabled) {
		color: var(--danger);
		background: rgba(248, 113, 113, 0.14);
	}

	.tagclear:disabled {
		opacity: 0.35;
		cursor: default;
	}

	.tagtabs {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		padding: 3px;
		margin-bottom: 14px;
		background: var(--bg-elev);
		border: 1px solid var(--border);
		border-radius: 10px;
	}

	.tagtab {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 6px 12px;
		border-radius: 7px;
		font-size: 12.5px;
		font-weight: 560;
		color: var(--text-dim);
		transition: background 0.15s, color 0.15s;
	}

	.tagtab:hover {
		color: var(--text);
	}

	.tagtab.on {
		background: var(--surface-3);
		color: var(--text);
	}

	.tagtab em {
		font-style: normal;
		min-width: 16px;
		padding: 0 4px;
		border-radius: 999px;
		background: var(--surface-2);
		font-family: var(--mono);
		font-size: 10px;
		color: var(--text-faint);
		text-align: center;
	}

	.tagtab.on em {
		background: var(--accent-grad-soft);
		color: var(--pink-soft);
	}

	/* The merged result. Selectable so it can be copied out, but not editable —
	   it is computed from the boxes. */
	.finalbox {
		min-height: 150px;
		padding: 11px 12px;
		border-radius: var(--radius);
		background: var(--bg-elev);
		border: 1px solid var(--border);
	}

	.finaltags {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	/* Matches the boxes' own chips, so the merged view reads as the same
	   material rather than a different kind of thing. */
	.finaltags .tag {
		display: inline-flex;
		font-weight: 600;
		align-items: center;
		gap: 5px;
		padding: 3px 6px 3px 9px;
		border-radius: 7px;
		font-size: 12px;
		background: var(--accent-grad-soft);
		border: 1px solid rgba(255, 77, 158, 0.28);
		color: var(--pink-soft);
	}

	.finaltags .tag button {
		display: grid;
		place-items: center;
		width: 14px;
		height: 14px;
		border-radius: 4px;
		color: inherit;
		opacity: 0.7;
	}

	.finaltags .tag button:hover {
		opacity: 1;
		background: rgba(255, 77, 158, 0.2);
	}

	.finalnote,
	.finalempty {
		margin: 10px 0 0;
		font-size: 11px;
		line-height: 1.45;
		color: var(--text-faint);
	}

	.finalempty {
		margin: 0;
	}

	/* Only rendered when sets exist, so the row takes no space otherwise. */
	.tagsets {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 6px;
		margin-top: 14px;
		padding-top: 14px;
		border-top: 1px solid var(--border);
	}

	.setlabel,
	.settarget {
		font-size: 11px;
		color: var(--text-faint);
	}

	.settarget strong {
		color: var(--pink-soft);
		font-weight: 600;
	}

	.chip em {
		font-style: normal;
		margin-left: 5px;
		font-family: var(--mono);
		font-size: 10px;
		color: var(--text-faint);
	}

	.tagbox {
		min-width: 0;
	}

	/* An edit link back to wherever the thing is actually managed. */
	/* Icon only — the tooltip carries the wording. */
	.edit {
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		border-radius: 6px;
		border: 1px solid var(--border);
		color: var(--text-faint);
		transition: color 0.14s, border-color 0.14s;
	}

	.edit:hover {
		color: var(--pink-soft);
		border-color: var(--pink);
	}

	.reused {
		margin: 12px 0 0;
		font-size: 11px;
		color: var(--text-faint);
	}

	.tplhead {
		display: flex;
		align-items: baseline;
		gap: 10px;
		flex-wrap: wrap;
	}

	.tplhead .label {
		margin-bottom: 0;
	}

	.tplnote {
		font-size: 11.5px;
		color: var(--text-faint);
	}

	.tplempty {
		margin: 10px 0 0;
		font-size: 12.5px;
		color: var(--text-faint);
	}

	.tplempty a {
		color: var(--pink-soft);
	}

	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-top: 12px;
	}

	.chip {
		padding: 6px 12px;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--bg-elev);
		color: var(--text-dim);
		font-size: 12px;
		font-weight: 570;
		transition: background 0.14s, color 0.14s, border-color 0.14s;
	}

	.chip:hover:not(:disabled) {
		border-color: var(--pink);
		background: var(--accent-grad-soft);
		color: var(--text);
	}

	.chip:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	.target {
		margin: 10px 0 0;
		font-size: 11px;
		color: var(--text-faint);
	}

	.target strong {
		color: var(--pink-soft);
		font-weight: 600;
	}

	/* ---- template preview ---- */

	.preview {
		position: fixed;
		z-index: 40;
		width: 300px;
		transform: translate(-50%, -100%);
		padding: 11px 13px;
		border-radius: var(--radius);
		background: var(--surface-3);
		border: 1px solid var(--border-strong);
		box-shadow: 0 12px 34px rgba(0, 0, 0, 0.55);
		pointer-events: none;
	}

	.previewname {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 10px;
		margin: 0 0 5px;
		font-size: 11px;
		font-weight: 650;
		letter-spacing: 0.05em;
		text-transform: uppercase;
		color: var(--text-faint);
	}

	.previewtoken {
		font-family: var(--mono);
		font-size: 10.5px;
		letter-spacing: 0;
		text-transform: none;
		color: var(--pink-soft);
	}

	.previewbody {
		margin: 0;
		font-size: 12.5px;
		line-height: 1.5;
		white-space: pre-wrap;
		max-height: 190px;
		overflow: hidden;
	}

	/* ---- side column: the per-upload boxes for the platform being written ---- */

	.side {
		min-width: 0;
		display: grid;
		gap: 20px;
		align-content: start;
	}

	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 7px;
	}

	/* Linked rings or broken ones, then the switch itself. */
	.linkswitch {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		padding: 2px 0;
		color: var(--text-faint);
	}

	.linkswitch.on {
		color: var(--pink-soft);
	}

	.track {
		position: relative;
		width: 30px;
		height: 17px;
		border-radius: 999px;
		background: var(--surface-3);
		border: 1px solid var(--border-strong);
		transition: background 0.16s, border-color 0.16s;
	}

	.knob {
		position: absolute;
		top: 2px;
		left: 2px;
		width: 11px;
		height: 11px;
		border-radius: 999px;
		background: var(--text-dim);
		transition: transform 0.16s, background 0.16s;
	}

	.linkswitch.on .track {
		background: var(--accent-grad);
		border-color: transparent;
	}

	.linkswitch.on .knob {
		transform: translateX(13px);
		background: #fff;
	}

	.linkswitch:hover .track {
		border-color: var(--pink-soft);
	}

	.warnbox {
		margin: 14px 0 0;
		padding: 9px 11px;
		border-radius: var(--radius-sm);
		background: rgba(251, 191, 36, 0.1);
		border: 1px solid rgba(251, 191, 36, 0.3);
		color: var(--warn);
		font-size: 11.5px;
	}

	.nasnote {
		margin: 8px 0 0;
		font-size: 11.5px;
		line-height: 1.45;
		color: var(--text-faint);
	}

	.nasnote.bad {
		color: var(--danger);
	}


	.nasnote code {
		font-family: var(--mono);
		font-size: 10.5px;
		overflow-wrap: anywhere;
	}

	.relink {
		color: var(--pink-soft);
		font-size: 11.5px;
		text-decoration: underline;
	}







	/* ---- caption mirror ---- */

	.captionwrap {
		position: relative;
	}

	.mirror {
		position: absolute;
		inset: 0;
		padding: 11px 13px;
		border: 1px solid transparent;
		border-radius: var(--radius);
		background: var(--bg-elev);
		font: inherit;
		line-height: 1.6;
		white-space: pre-wrap;
		overflow-wrap: break-word;
		overflow: hidden;
		color: var(--text);
		pointer-events: none;
	}

	.mirror .cut {
		color: #f08b8b;
	}

	/* A mention's mark: only decoration, so the mirror lays out exactly like
	   the textarea over it. */
	.mirror .mention {
		text-decoration-line: underline;
		text-decoration-thickness: 1.5px;
		text-underline-offset: 3px;
		text-decoration-skip-ink: none;
	}

	.mirror .mention.found {
		text-decoration-color: var(--ok);
	}

	.mirror .mention.checking {
		text-decoration-style: dotted;
		text-decoration-color: var(--text-faint);
	}

	.mirror .mention.case,
	.mirror .mention.long,
	.mirror .mention.missing,
	.mirror .mention.failed {
		text-decoration-style: wavy;
		text-decoration-color: var(--warn);
	}

	.mirror .mention.case:not(.cut),
	.mirror .mention.long:not(.cut) {
		color: var(--warn);
	}

	.mirror .mention.bare {
		text-decoration-line: none;
	}

	/* ---- the mentions under the caption, and the popup after an @ ---- */

	.mentions {
		list-style: none;
		margin: 7px 0 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 3px;
		font-size: 12px;
		color: var(--text-dim);
	}

	.mentions li {
		display: flex;
		align-items: baseline;
		flex-wrap: wrap;
		gap: 0 6px;
	}

	.mstate {
		width: 12px;
		text-align: center;
		font-weight: 700;
		color: var(--text-faint);
	}

	.mentions .found .mstate {
		color: var(--ok);
	}

	.mentions .case,
	.mentions .long,
	.mentions .missing,
	.mentions .failed {
		color: var(--warn);
	}

	.mentions .case .mstate,
	.mentions .long .mstate,
	.mentions .missing .mstate,
	.mentions .failed .mstate {
		color: var(--warn);
	}

	.mentions .mall {
		padding-left: 18px;
	}

	.mhandle {
		font-weight: 600;
		color: var(--text);
	}

	.mfix {
		padding: 1px 8px;
		border: 1px solid var(--border-strong);
		border-radius: 999px;
		background: var(--surface);
		color: var(--text);
		font: inherit;
		font-size: 11.5px;
		cursor: pointer;
		text-decoration: none;
	}

	.mfix:hover,
	.mfix:focus-visible {
		border-color: var(--pink);
		color: var(--pink-soft);
	}

	.mentionerr {
		margin: 6px 0 0;
		font-size: 11.5px;
		color: var(--warn);
	}

	.mentionpop {
		position: fixed;
		z-index: 60;
		width: 340px;
		max-width: calc(100vw - 16px);
		padding: 6px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-sm);
		background: var(--surface);
		box-shadow: var(--shadow);
		font-size: 12.5px;
		color: var(--text-dim);
	}

	.popline {
		margin: 0;
		padding: 5px 7px;
	}

	.popline.warn {
		color: var(--warn);
	}

	.popchoice {
		display: flex;
		align-items: baseline;
		gap: 8px;
		width: 100%;
		padding: 6px 7px;
		border: 0;
		border-radius: 6px;
		background: transparent;
		color: var(--text-dim);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}

	.popchoice.current {
		background: var(--accent-grad-soft);
	}

	.popname {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.popexact {
		color: var(--ok);
		font-size: 11px;
	}

	.popused {
		color: var(--text-faint);
		font-size: 11px;
	}

	.popnote {
		margin: 2px 0 0;
		padding: 3px 7px;
		font-size: 11.5px;
		color: var(--text-faint);
	}

	.popsearch {
		display: block;
		margin-top: 4px;
		padding: 6px 7px 3px;
		border-top: 1px solid var(--border);
		font-size: 11.5px;
		color: var(--text-faint);
		text-decoration: none;
	}

	.popsearch:hover {
		color: var(--pink-soft);
	}

	.textarea.seethrough {
		/* Block, not the inline-block default: the inline baseline gap would make
		   the wrapper, and so the mirror, a few pixels taller than the box. */
		display: block;
		position: relative;
		background: transparent;
		color: transparent;
		caret-color: var(--text);
		font: inherit;
		line-height: 1.6;
		resize: none;
		overflow: hidden;
	}

	.textarea.seethrough::selection {
		background: rgba(255, 77, 158, 0.3);
	}

	.cutnote {
		margin: 6px 0 0;
		font-size: 11.5px;
		color: var(--text-faint);
	}

	.cutnote.over {
		color: #f08b8b;
	}

	.label .icons {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		margin-left: 7px;
		vertical-align: -2px;
	}

	.playlist {
		width: 100%;
		padding: 9px 10px;
		border-radius: var(--radius-sm);
		border: 1px solid var(--border);
		background: var(--bg-elev);
		color: var(--text);
		font: inherit;
		font-size: 13px;
	}

	.playlist:hover {
		border-color: var(--border-strong);
	}

	.videocard {
		padding: 18px 16px;
		display: grid;
		gap: 4px;
		/* Grid items default to min-width: auto, which let a long file name push
		   this card straight out of its 320px track. */
		min-width: 0;
	}

	/* TikTok's per-post controls, worded as their guidelines require. */
	.tiktokbox {
		gap: 8px;
	}

	.ttcopy {
		justify-self: start;
		font-size: 12px;
	}

	.ttline {
		margin: 0;
		font-size: 12.5px;
	}

	.ttwarn {
		color: var(--warn);
	}

	/* TikTok's Content Disclosure Setting: a switch, off until turned on. */
	.ttswitch {
		display: inline-flex;
		align-items: center;
		gap: 9px;
		justify-self: start;
		padding: 2px 0;
		font: inherit;
		font-size: 12.5px;
		font-weight: 560;
		color: var(--text);
		background: none;
		border: none;
		cursor: pointer;
	}

	.tttrack {
		position: relative;
		flex: none;
		width: 30px;
		height: 17px;
		border-radius: 999px;
		background: var(--surface-3);
		border: 1px solid var(--border-strong);
		transition: background 0.15s, border-color 0.15s;
	}

	.ttknob {
		position: absolute;
		top: 2px;
		left: 2px;
		width: 11px;
		height: 11px;
		border-radius: 50%;
		background: var(--text-dim);
		transition: transform 0.15s, background 0.15s;
	}

	.ttswitch[aria-checked='true'] .tttrack {
		background: var(--accent-grad);
		border-color: var(--pink);
	}

	.ttswitch[aria-checked='true'] .ttknob {
		transform: translateX(13px);
		background: #fff;
	}

	.ttline strong {
		font-weight: 600;
	}

	.ttfaint {
		color: var(--text-faint);
	}

	.ttfield {
		display: grid;
		gap: 5px;
	}

	.ttlabel {
		margin-top: 4px;
		font-size: 11px;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--text-faint);
	}

	.ttchecks {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 16px;
	}

	.ttnote {
		margin: 0;
		font-size: 11.5px;
	}

	.coverat {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-top: 10px;
	}

	.coverat.first {
		margin-top: 0;
	}

	.coveratlabel {
		margin-right: 4px;
		font-size: 11px;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--text-faint);
	}

	.coveratopt {
		padding: 4px 11px;
		border: 1px solid var(--border-strong);
		border-radius: 999px;
		background: none;
		color: var(--text-dim);
		font: inherit;
		font-size: 12px;
		cursor: pointer;
	}

	.coveratopt:hover {
		border-color: var(--pink);
		color: var(--text);
	}

	.coveratopt.on {
		border-color: transparent;
		background: var(--accent-grad);
		color: #fff;
	}

	.boxnote {
		margin: 8px 0 0;
		font-size: 11.5px;
		line-height: 1.45;
		color: var(--text-faint);
	}

	.boxnote.warn {
		color: var(--warn);
	}

	.ttconsent {
		margin: 6px 0 0;
		font-size: 11.5px;
		color: var(--text-faint);
	}

	.ttconsent a {
		color: inherit;
		font-weight: 600;
	}

	.warnbox.tt {
		margin-top: 4px;
	}

	@media (max-width: 1040px) {
		.stage {
			grid-template-columns: 1fr;
		}
		.aside {
			grid-template-columns: 1fr;
			position: static;
		}
	}
</style>
