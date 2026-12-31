// The Instagram adapter: one upload_targets row -> one Reel on the account,
// through the Instagram API with Facebook Login, where the Instagram account
// is reached through the Facebook Page it is linked to.
//
// Facebook Login rather than Instagram Login, because only this flavour takes
// the video as bytes (the resumable upload on rupload.facebook.com): Instagram
// Login takes a reel only as a `video_url` it fetches, which needs a public
// address no self-hosted install should have to provide. The cover is the one
// thing Instagram still fetches by URL with either login, so the image is
// put on the linked Page as an unpublished photo, its address on Meta's own
// image servers handed over as `cover_url`, and the photo deleted afterwards.
//
// Instagram cannot schedule either, but its publishing comes in two halves: a
// container is created and the bytes uploaded and processed first, and a
// separate media_publish call is what puts it on the profile. So each reel
// is uploaded hours ahead of its slot (`prepareReel`, driven by igprep.mjs,
// through Meta's refusal streaks), and the loop takes the target up two
// minutes before its slot only to make the publish call on the minute — the
// one platform here that can hit it. The upload inside `publishToInstagram`
// is the fallback for a prepared container that is no longer usable. Everything read out of `options` is a parameter the
// container call actually takes.

import { fetchOrExplain, isNetworkError } from './net.mjs';
import { streamRequest, videoMime, sleep, msUntil, MiB } from './upload.mjs';
import { pickAccount, instagramReady } from './accounts.mjs';
import { COVER_MISSING, triedFor, withCoverRetries } from './coverretry.mjs';
import { hostVideo } from './storage.mjs';
import { taskProgress, taskTries } from './taskscope.mjs';

const GRAPH = 'https://graph.facebook.com';
const UPLOAD = 'https://rupload.facebook.com/ig-api-upload';

/**
 * Reading the account and the Page, publishing to the account, and putting
 * an unpublished photo on the Page for the cover. `business_management` is
 * what lets /me/accounts list a Page that sits in a business portfolio.
 *
 * The consent screen and the Graph API Explorer both let a permission be left
 * out, so each one says what goes missing without it: a required one stops
 * the setup, an optional one only costs what `without` names.
 */
export const INSTAGRAM_PERMISSIONS = [
	{ name: 'instagram_basic', use: 'reading the Instagram account', required: true },
	{ name: 'instagram_content_publish', use: 'publishing reels to it', required: true },
	{ name: 'pages_show_list', use: 'finding the Page it is linked to', required: true },
	{ name: 'pages_read_engagement', use: 'reading that Page and taking its token', required: true },
	{
		name: 'pages_manage_posts',
		use: 'putting the cover on the Page as an unpublished photo',
		required: false,
		without: 'no custom cover; every reel takes the frame at its Cover frame time'
	},
	{
		name: 'business_management',
		use: 'finding a Page that sits in a business portfolio',
		required: false,
		without: 'a Page held in a business portfolio may not be found'
	},
	{
		name: 'instagram_manage_insights',
		use: 'reading how many views each reel has',
		required: false,
		without: "no reel views; flock can still post, but not say how the account's reels are doing"
	},
	{
		name: 'read_insights',
		use: "reading how many views each reel on the Facebook Page has",
		required: false,
		without: 'no Facebook reel views; their likes and comments are still read'
	}
];

export const INSTAGRAM_SCOPES = INSTAGRAM_PERMISSIONS.map((p) => p.name);

/**
 * Deleting posts, from the Dashboard's row menu or by an extension. Not in
 * the consent dialog's scopes, since Facebook refuses the whole dialog over
 * one the app has not been given; the Graph API Explorer's list names it.
 */
export const DELETE_PERMISSION = {
	name: 'instagram_manage_contents',
	use: 'deleting a post when you ask for it on the Dashboard, and for extensions that do',
	required: false,
	without: 'posts can only be deleted in the Instagram app'
};

/**
 * Which of flock's permissions a token lacks, from /me/permissions rows
 * (`{ permission, status }`). Only `granted` counts; `declined` and `expired`
 * are as good as absent.
 */
export function checkGrant(rows) {
	const granted = new Set(
		(rows ?? []).filter((row) => row.status === 'granted').map((row) => row.permission)
	);
	const absent = INSTAGRAM_PERMISSIONS.filter((p) => !granted.has(p.name));
	return { missing: absent.filter((p) => p.required), optional: absent.filter((p) => !p.required) };
}

// Instagram's stated limits for a Reel.
// IG User Media, Reel specifications: "File size: 300MB maximum" (src/lib/filesize.ts says the same on Review).
const MAX_BYTES = 300 * 1000 * 1000;
const MIN_SECONDS = 3;
const MAX_SECONDS = 15 * 60;
const ACCEPTED_MIME = new Set(['video/mp4', 'video/quicktime']);
const CAPTION_LIMIT = 2200;
const MAX_COLLABORATORS = 3;

// The container is polled this often and for this long. Instagram suggests
// once a minute for five minutes; a long reel can take more. A poll that
// cannot reach Instagram is a missed poll, not a failed reel; this many in a
// row, with the wait growing to three intervals, is when it stops.
const STATUS_EVERY_MS = 10_000;
const STATUS_TIMEOUT_MS = 30 * 60_000;
const MAX_STATUS_MISSES = 12;
const RATE_LIMIT_CODES = new Set([4, 17, 32, 613]);

// How long one reel keeps taking new containers when rupload turns the bytes
// down in a way a new container gets past (`freshContainerHelps`), or the
// connection fails: new tries start until UPLOAD_GRACE_MS past the slot, or
// past the start for a reel picked up late (a retry pressed after its slot),
// pausing longer each time. The cap is only for refusals that come at once.
// On 20 Oct 2026 Meta refused every container for over 20 minutes; three
// tries 30 s apart had given up five minutes before the slot.
const UPLOAD_GRACE_MS = 15 * 60_000;
const UPLOAD_PAUSES_MS = [30_000, 60_000, 120_000];
const MAX_UPLOAD_ATTEMPTS = 12;

// How often the account's details are re-read for the compose screen.
const ACCOUNT_TTL_MS = 30 * 60_000;

const SETUP = 'pnpm worker:auth --instagram --token';
const REAUTH = `Re-authorise with:  ${SETUP}`;

/**
 * One account to talk to Instagram as: an entry of `config.instagram.accounts`
 * (the account, its Page and that Page's token) plus the Graph version. Every
 * call below takes one of these, never the whole config, so a post can only
 * go out through the account it names — see `pickAccount`.
 */
export function instagramAccount(config, wanted = '') {
	const ready = config.instagram.accounts.filter(instagramReady);
	const account = pickAccount(ready, wanted, (a) => a.igUserId, 'Instagram', SETUP);
	return { ...account, apiVersion: config.instagram.apiVersion };
}

function base(ig) {
	return `${GRAPH}/${ig.apiVersion}`;
}

/**
 * The Page token. Derived from a long-lived user token it does not expire,
 * so there is nothing to renew — it dies only when the grant is revoked, the
 * password changes or the person loses the Page, and then the consent flow is
 * the way back.
 */
function token(ig) {
	if (!ig.pageAccessToken) throw new Error(`${ig.label ?? 'Instagram'} is not set up. ${ig.reauth ?? REAUTH}`);
	return ig.pageAccessToken;
}

/** The profile address, for when the reel's own permalink cannot be read. */
function profileUrl(ig) {
	return ig.username ? `https://www.instagram.com/${ig.username}/` : 'https://www.instagram.com/';
}

/** A Graph API error, named for the platform asked (`label`: Instagram, or Facebook for facebook.mjs). */
export class GraphError extends Error {
	constructor(err, status, label = 'Instagram') {
		const code = err.code ?? status;
		const sub = err.error_subcode ? `/${err.error_subcode}` : '';
		const trace = err.fbtrace_id ? ` (trace ${err.fbtrace_id})` : '';
		super(`${label} ${code}${sub}: ${err.error_user_msg || err.message || 'unknown error'}${trace}`);
		this.code = Number(err.code ?? status);
		this.subcode = Number(err.error_subcode ?? 0);
		this.status = status;
	}
}

async function parse(res, label = 'Instagram') {
	const text = await res.text();
	let json = {};
	try {
		json = text ? JSON.parse(text) : {};
	} catch {
		// Reported below with the status.
	}
	if (!res.ok || json.error) throw new GraphError(json.error ?? { message: text.slice(0, 300) }, res.status, label);
	return json;
}

/**
 * One Graph API call. Parameters go in the query for a GET or DELETE and the
 * form body for a POST; objects and arrays are sent as JSON, which is how the
 * API takes a list of collaborators. `ig` is any Page-token holder with an
 * `apiVersion` — facebook.mjs passes its Pages, with `label` and `reauth`.
 */
export async function graph(ig, path, { method = 'GET', params = {}, files = {} } = {}) {
	const url = new URL(`${base(ig)}${path}`);
	const form = new URLSearchParams();
	for (const [key, value] of Object.entries(params)) {
		if (value === undefined || value === null || value === '') continue;
		form.set(key, typeof value === 'string' ? value : JSON.stringify(value));
	}
	form.set('access_token', token(ig));

	// A POST carrying files ({ bytes, mimeType, name }) goes as multipart.
	const attached = Object.entries(files);
	if (method === 'POST' && attached.length > 0) {
		const body = new FormData();
		for (const [key, value] of form) body.set(key, value);
		for (const [key, file] of attached) {
			body.set(key, new Blob([file.bytes], { type: file.mimeType }), file.name || key);
		}
		return parse(await fetchOrExplain(url, { method, body }), ig.label);
	}

	if (method === 'POST') {
		return parse(
			await fetchOrExplain(url, {
				method,
				headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
				body: form
			}),
			ig.label
		);
	}
	url.search = form.toString();
	return parse(await fetchOrExplain(url, { method }), ig.label);
}

/** A failed status poll worth trying again: no network, a server error or a rate limit. */
export function transientGraphError(err) {
	return isNetworkError(err) || (err instanceof GraphError && (err.status >= 500 || RATE_LIMIT_CODES.has(err.code)));
}

/** What a Graph error means for the person reading the log. */
export function explain(err) {
	if (!(err instanceof GraphError)) return err;
	const byCode = {
		190: `The Instagram token is dead (revoked, or the password changed). ${REAUTH}`,
		10: `The grant lacks a permission this needs. ${REAUTH}`,
		200: `The grant lacks a permission this needs, or this Facebook account cannot act for the Page. ${REAUTH}`,
		4: 'Instagram rate limit hit; upload again later.',
		17: 'Instagram rate limit hit; upload again later.',
		32: 'Instagram rate limit hit; upload again later.',
		613: 'Instagram rate limit hit; upload again later.'
	};
	const bySubcode = {
		2207001: 'Instagram says this account is not eligible to publish through the API (it must be a Business or Creator account).',
		2207003: 'Instagram timed out reading the video.',
		2207026: 'Instagram does not support this video. It takes MP4 or MOV with H.264/HEVC video and AAC audio, 23 to 60 fps.',
		2207027: 'The media was not ready to publish.',
		2207032: 'Instagram failed to create the media.',
		2207042: "Instagram's publishing limit for this account (100 posts a day) is reached.",
		2207050: 'The Instagram account is restricted from publishing.',
		2207051: 'Instagram blocked the post as spam.',
		2207053: 'Instagram reported an unknown upload error. Upload again.'
	};
	const hint = bySubcode[err.subcode] ?? byCode[err.code];
	return hint ? new Error(`${hint} (${err.message})`) : err;
}

/** What a user token was actually granted, as /me/permissions rows. */
export async function grantedPermissions(apiVersion, userToken) {
	const url = new URL(`${GRAPH}/${apiVersion}/me/permissions`);
	url.searchParams.set('access_token', userToken);
	const body = await parse(await fetchOrExplain(url));
	return body.data ?? [];
}

/**
 * Whether a token's `debug_token` answer allows `scope` for one Instagram
 * account: a grant can name the accounts it is for, and then holds for those.
 */
export function tokenAllows(data, scope, igUserId) {
	if (!data?.is_valid || !(data.scopes ?? []).includes(scope)) return false;
	const targets = (data.granular_scopes ?? []).find((g) => g.scope === scope)?.target_ids;
	return !Array.isArray(targets) || targets.length === 0 || targets.map(String).includes(String(igUserId));
}

/** Whether an account's stored token may delete its posts, as Meta says now. */
export async function canDeleteMedia(config, ig) {
	const { appId, appSecret } = config.instagram;
	if (!appId || !appSecret) throw new Error('The worker has no Meta app ID and secret, so it cannot ask what the sign-in allows.');
	const url = new URL(`${base(ig)}/debug_token`);
	url.searchParams.set('input_token', token(ig));
	url.searchParams.set('access_token', `${appId}|${appSecret}`);
	const { data } = await parse(await fetchOrExplain(url));
	return tokenAllows(data, DELETE_PERMISSION.name, ig.igUserId);
}

/** A post's views as Instagram counts them now (null when it gives none), or that it is gone. */
export async function readMediaViews(ig, id) {
	try {
		const item = await graph(ig, `/${id}`, { params: { fields: 'id,insights.metric(views)' } });
		const value = item.insights?.data?.[0]?.values?.[0]?.value ?? item.insights?.data?.[0]?.total_value?.value;
		return { gone: false, views: value == null ? null : Number(value) };
	} catch (err) {
		if (err instanceof GraphError && err.code === 100 && err.subcode === 33) return { gone: true, views: null };
		throw explain(err);
	}
}

/** Deletes a post from Instagram for good; needs DELETE_PERMISSION. */
export async function deleteInstagramMedia(ig, id) {
	let answer;
	try {
		answer = await graph(ig, `/${id}`, { method: 'DELETE' });
	} catch (err) {
		throw explain(err);
	}
	if (answer.success !== true) throw new Error('Instagram did not confirm that the post was deleted.');
}

/**
 * Deletes a post somebody asked to have deleted. One that is gone already, or
 * whose deletion went through though the answer was lost, counts as deleted.
 */
export async function removeInstagramPost(config, account, id, api = { views: readMediaViews, remove: deleteInstagramMedia }) {
	const ig = instagramAccount(config, account);
	if ((await api.views(ig, id)).gone) return { unchanged: true };
	try {
		await api.remove(ig, id);
	} catch (err) {
		const after = await api.views(ig, id).catch(() => null);
		if (!after?.gone) throw err;
	}
	return {};
}

/** Account id → whether its sign-in may delete, as last answered: a check that fails changes nothing. */
const mayDelete = new Map();

async function knownCanDelete(config, ig) {
	try {
		mayDelete.set(ig.igUserId, await canDeleteMedia(config, ig));
	} catch {
		// Asked again with the next refresh.
	}
	return mayDelete.get(ig.igUserId) ?? false;
}

/**
 * Every Page the user token can act for, with the Instagram account linked to
 * it, if any. Used once, by the consent flow, to find the account and to
 * take the Page's own token.
 */
export async function listPages(apiVersion, userToken) {
	const url = new URL(`${GRAPH}/${apiVersion}/me/accounts`);
	url.searchParams.set('fields', 'id,name,access_token,instagram_business_account{id,username}');
	url.searchParams.set('limit', '100');
	url.searchParams.set('access_token', userToken);
	const body = await parse(await fetchOrExplain(url));
	return (body.data ?? []).map((page) => ({
		id: String(page.id),
		name: page.name ?? '',
		accessToken: page.access_token ?? '',
		igUserId: page.instagram_business_account ? String(page.instagram_business_account.id) : '',
		username: page.instagram_business_account?.username ?? ''
	}));
}

/**
 * Who the token posts as, plus how much of the day's publishing allowance
 * is used. The allowance is informational — the account itself answering is
 * the check that matters — so a failure there is swallowed.
 */
export async function accountInfo(ig) {
	const me = await graph(ig, `/${ig.igUserId}`, { params: { fields: 'id,username,name' } });
	const info = {
		userId: String(me.id ?? ig.igUserId),
		username: me.username ?? '',
		name: me.name ?? '',
		pageId: ig.pageId,
		pageName: ig.pageName,
		quotaUsed: null,
		quotaTotal: null
	};
	try {
		const limit = await graph(ig, `/${ig.igUserId}/content_publishing_limit`, {
			params: { fields: 'quota_usage,config' }
		});
		const row = limit.data?.[0];
		if (row) {
			info.quotaUsed = Number(row.quota_usage ?? 0);
			info.quotaTotal = Number(row.config?.quota_total ?? 0);
		}
	} catch {
		// Informational only.
	}
	return info;
}

/**
 * Whether Instagram refused the container over the Paid partnership label
 * (an account it does not allow branded content for, say) rather than over
 * the reel: then the reel goes out without the label, and the post says so.
 */
export function labelRefused(err, params) {
	return Boolean(params?.is_paid_partnership) && err instanceof GraphError && /partnership|branded/i.test(err.message);
}

/** How the note on such a reel starts (src/lib/paidpartnership.ts); To finish then asks for the label by hand. Keep the two in step. */
export const LABEL_MISSING = 'Paid partnership label refused';

/**
 * Makes a container; when Instagram refuses it over the label, once more
 * without, with a note on the post.
 */
async function makeContainer(ig, params, notes, log) {
	const make = () => graph(ig, `/${ig.igUserId}/media`, { method: 'POST', params });
	try {
		return await make();
	} catch (err) {
		if (!labelRefused(err, params)) throw err;
		// The caption still carries whatever notice it was written with.
		delete params.is_paid_partnership;
		const why = err.message.split('\n')[0];
		log(`${LABEL_MISSING} (${why}) — posting without it`);
		notes.push(`${LABEL_MISSING} by Instagram (${why}); add it in the Instagram app.`);
		return make();
	}
}

/** Who shares a trial reel with everyone (`trial` on the post's options, src/lib/trialreel.ts). */
export const TRIAL_STRATEGIES = ['MANUAL', 'SS_PERFORMANCE'];
/**
 * How the note starts on a reel sent as a trial that Instagram published as a
 * normal one (src/lib/trialreel.ts); it is in the post's `error`. Keep the
 * two in step.
 */
export const TRIAL_MISSED = 'Not a trial reel:';

/**
 * Whether Instagram has to fetch the video from a link (storage.mjs) for the
 * container's settings to count. On the direct upload it takes `trial_params`
 * and `is_paid_partnership` without an error and publishes a normal reel;
 * through `video_url` both worked (all tested 26 Dec 2026, v23.0).
 */
export function needsLink(params) {
	return Boolean(params.trial_params || params.is_paid_partnership);
}

/** The container's parameters, from the target's options. */
export function buildContainer(target, options, durationSeconds) {
	const params = {
		media_type: 'REELS',
		upload_type: 'resumable',
		caption: (target.description || target.title || '').slice(0, CAPTION_LIMIT),
		share_to_feed: options.shareToFeed !== false
	};

	// Seconds in the registry, milliseconds on the wire, and never past the
	// end of the video.
	const cover = Number(options.coverFrame);
	if (Number.isFinite(cover) && cover > 0) {
		let ms = Math.round(cover * 1000);
		if (durationSeconds > 0) ms = Math.min(ms, Math.max(0, durationSeconds * 1000 - 500));
		params.thumb_offset = ms;
	}

	const collaborators = (Array.isArray(options.collaborators) ? options.collaborators : [])
		.map((handle) => String(handle).trim().replace(/^@/, ''))
		.filter(Boolean)
		.slice(0, MAX_COLLABORATORS);
	if (collaborators.length > 0) params.collaborators = collaborators;

	const audio = String(options.audioName ?? '').trim();
	if (audio) params.audio_name = audio;

	// The "Paid partnership" label (src/lib/paidpartnership.ts). Meta's
	// Content Publishing API takes it on the container since April 2026,
	// Facebook Login only; it shows on a reel fetched from a link and is lost
	// on the direct upload (`needsLink`).
	if (options.paidPartnership === true) params.is_paid_partnership = true;

	// A trial reel is shown to non-followers only, so it has no place in the
	// feed and no collaborators; Meta does not say what sending either beside
	// it does, and the trial that worked had neither. An unknown strategy is
	// refused here: a trial must never go out as a normal reel instead.
	if (options.trial) {
		if (!TRIAL_STRATEGIES.includes(options.trial)) throw new Error(`Unknown trial reel setting "${options.trial}".`);
		params.trial_params = { graduation_strategy: options.trial };
		delete params.share_to_feed;
		delete params.collaborators;
	}
	if (needsLink(params)) delete params.upload_type;
	return params;
}

/**
 * Puts the cover on the linked Page as an unpublished photo — it never shows
 * on the Page — and returns its address on Meta's image servers, which is
 * public, so Instagram can fetch it as `cover_url`. The caller deletes the
 * photo once Instagram has processed the container.
 */
async function hostCover(ig, image, name) {
	const form = new FormData();
	form.set('published', 'false');
	form.set('source', new Blob([image.bytes], { type: image.mimeType }), name || 'cover');
	form.set('access_token', token(ig));
	const photo = await parse(
		await fetchOrExplain(`${base(ig)}/${ig.pageId}/photos`, { method: 'POST', body: form })
	);
	const id = String(photo.id ?? '');
	if (!id) throw new Error('the Page returned no photo id');
	try {
		const read = await graph(ig, `/${id}`, { params: { fields: 'images' } });
		// The largest rendition; Meta lists several sizes.
		const best = [...(read.images ?? [])].sort((a, b) => b.width * b.height - a.width * a.height)[0];
		if (!best?.source) throw new Error('the photo has no image address');
		return { id, url: best.source };
	} catch (err) {
		await graph(ig, `/${id}`, { method: 'DELETE' }).catch(() => {});
		throw err;
	}
}

/**
 * Sends the bytes to the container in one declared-length POST, the way the
 * resumable upload endpoint documents it. A byte range resume exists in the
 * protocol; a failure here restarts from zero, as YouTube's does.
 */
async function uploadBytes(ig, container, video, log) {
	const url = container.uri || `${UPLOAD}/${ig.apiVersion}/${container.id}`;
	const res = await streamRequest({
		url,
		method: 'POST',
		headers: {
			Authorization: `OAuth ${token(ig)}`,
			offset: '0',
			file_size: String(video.size),
			'Content-Type': 'application/octet-stream'
		},
		body: video.stream,
		size: video.size,
		onProgress: (pct) => {
			taskProgress(pct);
			log(`  ${pct}%`);
		}
	});
	let body = {};
	try {
		body = JSON.parse(res.text);
	} catch {
		// Reported below with the status.
	}
	if (res.status < 200 || res.status >= 300 || body.success === false || body.error) {
		const err = body.error ?? {};
		throw Object.assign(
			new Error(`Instagram refused the upload (${res.status}): ${err.message || res.text.slice(0, 300)}`),
			{ freshContainer: freshContainerHelps(body) }
		);
	}
}

/**
 * Whether rupload's refusal is one a new container gets past. Meta answers
 * `ProcessingFailedError`, `retriable: false`, about 35 s after taking every
 * byte. It did on 13 and 15 Oct 2026, and both times the same file went
 * through on a fresh container minutes later. `retriable` is about the
 * container, which is spent, not about the file.
 */
export function freshContainerHelps(answer) {
	return answer?.debug_info?.type === 'ProcessingFailedError';
}

/**
 * The pause before the container after try `attempt` (1-based) failed, or
 * null to give up: after MAX_UPLOAD_ATTEMPTS, or when the next try would
 * start UPLOAD_GRACE_MS or more past the slot (or past `startedAt`, if that
 * is later). Times in milliseconds; `slot` as stored.
 */
export function nextUploadPause({ attempt, slot, startedAt, now }) {
	if (attempt >= MAX_UPLOAD_ATTEMPTS) return null;
	const from = Math.max(Date.parse(slot) || 0, startedAt);
	const pause = UPLOAD_PAUSES_MS[Math.min(attempt, UPLOAD_PAUSES_MS.length) - 1];
	return now + pause < from + UPLOAD_GRACE_MS ? pause : null;
}

/**
 * Polls the container until Instagram has processed the video.
 *
 * A poll that cannot reach Instagram, or gets a server error or a rate
 * limit, is a missed poll rather than a failed reel: the container is
 * Instagram's to finish. Only a definite answer, too many misses in a row,
 * or the overall cap ends the wait. Nothing is published until the publish
 * call, so giving up here leaves no stray post behind.
 */
async function waitForContainer(ig, id, log) {
	const started = Date.now();
	let last = '';
	let misses = 0;
	while (Date.now() - started < STATUS_TIMEOUT_MS) {
		let container;
		try {
			container = await graph(ig, `/${id}`, { params: { fields: 'status_code,status' } });
			misses = 0;
		} catch (err) {
			const transient =
				isNetworkError(err) ||
				(err instanceof GraphError && (err.status >= 500 || RATE_LIMIT_CODES.has(err.code)));
			if (!transient) throw err;
			misses += 1;
			if (misses > MAX_STATUS_MISSES) {
				throw new Error(`Lost Instagram while it was processing container ${id}: ${err.message.split('\n')[0]}`);
			}
			log(`status poll failed (${err.message.split('\n')[0]}) — retrying`);
			await sleep(STATUS_EVERY_MS * Math.min(misses, 3));
			continue;
		}
		const code = String(container.status_code || '');
		if (code !== last) {
			log(`Instagram: ${code.toLowerCase().replace(/_/g, ' ') || 'no status yet'}`);
			last = code;
		}
		if (code === 'FINISHED' || code === 'PUBLISHED') return;
		if (code === 'ERROR') {
			throw new Error(`Instagram could not process the video: ${container.status || 'no detail given'}`);
		}
		if (code === 'EXPIRED') throw new Error('The Instagram container expired before it was published.');
		await sleep(STATUS_EVERY_MS);
	}
	throw new Error(
		`Instagram was still processing container ${id} after ${STATUS_TIMEOUT_MS / 60000} minutes.`
	);
}

/**
 * Publishes a finished container. Instagram occasionally answers "not ready"
 * for a container it has just called FINISHED, so that one answer is retried
 * a few times before it counts as a failure.
 */
async function publishContainer(ig, id) {
	let last;
	for (let attempt = 1; attempt <= 6; attempt++) {
		try {
			const published = await graph(ig, `/${ig.igUserId}/media_publish`, {
				method: 'POST',
				params: { creation_id: id }
			});
			// The allowance just moved: re-read the accounts on the next tick
			// rather than show the old count for half an hour.
			accountsAt = 0;
			return published;
		} catch (err) {
			last = err;
			const notReady =
				err instanceof GraphError &&
				(err.subcode === 2207027 || /not ready|try again|in progress/i.test(err.message));
			// A lost network at the minute is retried the same way: nothing has
			// been published, so a second call is safe.
			if (!notReady && !isNetworkError(err)) throw err;
			await sleep(15_000);
		}
	}
	throw last;
}

/**
 * Where a reel's container has got to — the check a worker taking over makes
 * before uploading a row again (see orphans.mjs). FINISHED is a processed
 * container nobody has published yet, which `publishReady` can finish.
 */
export async function probeInstagram(config, handle) {
	// The handle names the account the container was made under; a handle from
	// before accounts were recorded falls back to the only one, as a post does.
	const ig = instagramAccount(config, handle.account ?? '');
	const container = await graph(ig, `/${handle.containerId}`, { params: { fields: 'status_code,status' } });
	const code = String(container.status_code || '');
	if (code === 'PUBLISHED') {
		return { state: 'done', result: { url: profileUrl(ig), scheduled: false, privacyStatus: 'a reel' } };
	}
	if (code === 'FINISHED') return { state: 'ready' };
	if (code === 'IN_PROGRESS' || code === '') return { state: 'incomplete' };
	return { state: 'gone', reason: `the container is ${code.toLowerCase()}: ${container.status || 'no detail'}` };
}

/** Publishes a container another worker left processed but unpublished. */
export async function publishReady(config, handle) {
	const ig = instagramAccount(config, handle.account ?? '');
	let published;
	try {
		published = await publishContainer(ig, handle.containerId);
	} catch (err) {
		throw explain(err);
	}
	let url = profileUrl(ig);
	try {
		const media = await graph(ig, `/${published.id}`, { params: { fields: 'permalink' } });
		if (media.permalink) url = media.permalink;
	} catch {
		// The reel is up; the permalink is a nicety.
	}
	return { url, scheduled: false, privacyStatus: 'a reel' };
}

/** Deletes a cover photo another worker left on the Page of the handle's account. */
export async function dropHostedCover(config, handle) {
	const ig = instagramAccount(config, handle.account ?? '');
	await graph(ig, `/${handle.coverPhotoId}`, { method: 'DELETE' });
}

/** The account id and the container parameters a post would be made with — what igprep.mjs fingerprints. */
export function containerPlan(config, target, job) {
	const ig = instagramAccount(config, target.account ?? '');
	return { account: ig.igUserId, params: buildContainer(target, target.options ?? {}, Number(job.video_duration) || 0) };
}

/** The video, opened and checked against what Instagram takes; throws a permanent error otherwise. */
async function openChecked(pb, job) {
	const name = job.video_name || job.video;
	const duration = Number(job.video_duration) || 0;
	if (duration > 0 && (duration < MIN_SECONDS || duration > MAX_SECONDS)) {
		throw new Error(
			`Instagram takes Reels between 3 seconds and 15 minutes; this one runs ${Math.round(duration)}s.`
		);
	}
	const video = await pb.openVideo(job);
	const mime = videoMime(video, name);
	if (!ACCEPTED_MIME.has(mime)) {
		video.stream.destroy();
		throw new Error(`Instagram takes MP4 or MOV; ${name} is ${mime}.`);
	}
	if (video.size > MAX_BYTES) {
		video.stream.destroy();
		throw new Error(
			`Instagram takes Reels of up to 300 MB; this one is ${Math.round(video.size / 1e6)} MB. Export a smaller file for Instagram.`
		);
	}
	return video;
}

/**
 * One try at preparing a reel ahead of its slot (igprep.mjs): the cover on
 * the Page, a new container, the bytes, Instagram's processing, the cover
 * photo deleted. Nothing is published. `onContainer(id)` is awaited before a
 * byte goes up, so the row names the container being filled. Resolves with
 * `{ containerId, notes }`; a refusal another container may get past is
 * thrown with `retry: true`, anything else as it is.
 */
export async function prepareReel({ target, job, pb, config, log, onContainer }) {
	const ig = instagramAccount(config, target.account ?? '');
	const { params } = containerPlan(config, target, job);
	const name = job.video_name || job.video;
	const notes = [];
	let hosted = null;
	if (job.cover) {
		const got = await withCoverRetries(async () => hostCover(ig, await pb.openCover(job), job.cover), {
			retryable: transientGraphError,
			log
		});
		if (!('error' in got)) {
			hosted = got.value;
			params.cover_url = hosted.url;
			delete params.thumb_offset;
		} else {
			const why = explain(got.error).message.split('\n')[0];
			notes.push(
				`${COVER_MISSING} could not put it on the Page (${why})${triedFor(got)}. Instagram shows the frame at the cover time.`
			);
			log(notes[notes.length - 1]);
		}
	}
	const retry = (err) => Object.assign(explain(err), { retry: true });
	let link = null;
	try {
		if (needsLink(params)) {
			link = await hostVideo(pb, await openChecked(pb, job), { name, log });
			params.video_url = link.url;
		}
		let container;
		try {
			container = await makeContainer(ig, params, notes, log);
		} catch (err) {
			if (isNetworkError(err) || transientGraphError(err)) throw retry(err);
			throw explain(err);
		}
		if (!container.id) throw retry(new Error('Instagram returned no container id.'));
		await onContainer(container.id);
		if (link) {
			log(`Instagram is fetching ${name} ahead of its slot into container ${container.id} for @${ig.username || ig.igUserId}`);
		} else {
			const video = await openChecked(pb, job);
			log(
				`uploading ${name} (${(video.size / MiB).toFixed(1)} MB) ahead of its slot into container ${container.id} ` +
					`for @${ig.username || ig.igUserId}`
			);
			try {
				await uploadBytes(ig, container, video, log);
			} catch (err) {
				video.stream.destroy();
				if (err.freshContainer || isNetworkError(err)) throw retry(err);
				throw explain(err);
			}
		}
		try {
			await waitForContainer(ig, container.id, log);
		} catch (err) {
			// A container Instagram could not process is spent; another may work.
			throw retry(err);
		}
		return { containerId: container.id, notes };
	} finally {
		await dropLink(link, log);
		if (hosted) {
			await graph(ig, `/${hosted.id}`, { method: 'DELETE' }).catch((err) =>
				log(`cover photo ${hosted.id} could not be deleted from the Page — it is unpublished, so nobody sees it (${err.message.split('\n')[0]})`)
			);
		}
	}
}

/** Takes a video Instagram has fetched off the online storage; one that stays is swept up later (storage.mjs). */
async function dropLink(link, log) {
	if (!link) return;
	await link.remove().catch((err) => log(`${err.message.split('\n')[0]} — it is deleted within a day`));
}

/**
 * Publishes a reel prepared ahead (igprep.mjs) at its slot: the container is
 * read once more, the handle saved, the minute waited for and the publish
 * call made. Resolves with null when the container is not usable any more
 * (expired, refused after all), so the caller uploads the usual way.
 */
async function publishPrepared({ ig, target, prep, log, saveHandle, stillWanted }) {
	let code = '';
	try {
		const read = await graph(ig, `/${prep.containerId}`, { params: { fields: 'status_code,status' } });
		code = String(read.status_code || '');
	} catch (err) {
		log(`the reel uploaded ahead could not be read (${err.message.split('\n')[0]}) — uploading it now`);
		return null;
	}
	if (code !== 'FINISHED') {
		log(`the reel uploaded ahead reads ${code.toLowerCase() || 'empty'} — uploading it now`);
		return null;
	}
	const handle = { kind: 'instagram-container', containerId: prep.containerId, account: ig.igUserId, prep };
	await saveHandle(handle);
	log(`publishing container ${prep.containerId}, uploaded ${new Date(prep.madeAt).toLocaleTimeString()} after ${prep.tries} tr${prep.tries === 1 ? 'y' : 'ies'}`);
	return publishHeld({ ig, target, containerId: prep.containerId, handle, log, saveHandle, stillWanted, notes: prep.notes ?? [] });
}

/** Waits for the slot and publishes a processed container: the end of every reel. */
async function publishHeld({ ig, target, containerId, handle, log, saveHandle, stillWanted, notes, shareToFeed }) {
	const wait = msUntil(target.scheduled_at);
	if (wait > 0) {
		log(
			`ready — holding until ${new Date(target.scheduled_at).toLocaleTimeString()} ` +
				`(${Math.round(wait / 1000)}s)`
		);
		await sleep(wait);
	} else if (wait < -60_000) {
		log(`ready ${Math.round(-wait / 60000)} min past the slot — publishing now`);
	}

	// Moved to another brand (moves.mjs) or given a later time while it was
	// held: it must not be posted now. The container stays unpublished, and Instagram drops
	// an unpublished container within a day.
	if (stillWanted && !(await stillWanted())) {
		throw Object.assign(new Error('Moved while it was held; not posted now.'), { moved: true });
	}

	// Instagram can publish the reel and still answer the call with an error,
	// its container reading unpublished for a while after (31 Oct 2026). The
	// handle says the call was made, so that read is not believed at once
	// (orphans.mjs). A failed or slow save costs only that, never the minute.
	await Promise.race([saveHandle({ ...handle, publishCalled: true }).catch(() => {}), sleep(3_000)]);

	let published;
	try {
		published = await publishContainer(ig, containerId);
	} catch (err) {
		throw explain(err);
	}
	const mediaId = String(published.id ?? '');

	const trial = Boolean(target.options?.trial);
	let url = profileUrl(ig);
	let missed = '';
	try {
		const media = await graph(ig, `/${mediaId}`, { params: { fields: 'permalink,is_shared_to_feed' } });
		if (media.permalink) url = media.permalink;
		// Instagram names no trial, but a trial is in no feed and a reel sent
		// without a feed setting is: that is how a trial it dropped shows.
		if (trial && media.is_shared_to_feed === true) {
			missed = `${TRIAL_MISSED} Instagram published it as a normal reel, so followers can see it. Delete it in the Instagram app if that is not wanted.`;
			log(missed);
		}
	} catch {
		// The reel is up; the permalink is a nicety.
	}
	if (missed) notes = [...notes, missed];

	const feed = shareToFeed ?? (target.options ?? {}).shareToFeed !== false;
	return {
		url,
		mediaId,
		containerId,
		scheduled: false,
		privacyStatus: trial
			? missed
				? 'a normal reel, not the trial it was sent as'
				: 'a trial reel, shown to non-followers only'
			: feed
				? 'a reel, shown in the feed too'
				: 'a reel, in the Reels tab only',
		...(notes.length > 0 ? { notes } : {})
	};
}

export async function publishToInstagram({ target, job, pb, config, log, saveHandle, stillWanted }) {
	// The account this post is for, or an error — never another account.
	const ig = instagramAccount(config, target.account ?? '');
	const options = target.options ?? {};
	const name = job.video_name || job.video;
	const duration = Number(job.video_duration) || 0;

	// Uploaded ahead of its slot (igprep.mjs); the claim checked it still
	// matches the post.
	const prep = target.handle?.prep;
	if (prep?.state === 'ready' && prep.containerId) {
		const done = await publishPrepared({ ig, target, prep, log, saveHandle, stillWanted });
		if (done) return done;
	}

	let video = await openChecked(pb, job);

	const params = buildContainer(target, options, duration);

	// A custom cover goes up to the Page as an unpublished photo for Instagram
	// to fetch while it processes the container, and is deleted once that is
	// over. A failed connection or a passing Graph error is tried again for up
	// to five minutes (coverretry.mjs); after that, or on any other refusal,
	// the frame at the cover time stands in and the post carries a warning,
	// because the reel still goes out.
	const notes = [];
	let hosted = null;
	if (job.cover) {
		const got = await withCoverRetries(async () => hostCover(ig, await pb.openCover(job), job.cover), {
			retryable: transientGraphError,
			log
		});
		if (!('error' in got)) {
			hosted = got.value;
			params.cover_url = hosted.url;
			delete params.thumb_offset;
			log(`cover: ${job.cover} put on the Page as unpublished photo ${hosted.id} for Instagram to fetch`);
		} else {
			const why = explain(got.error).message.split('\n')[0];
			notes.push(
				`${COVER_MISSING} could not put it on the Page (${why})${triedFor(got)}. Instagram shows the frame at the cover time.`
			);
			log(notes[notes.length - 1]);
		}
	}
	const dropCover = async () => {
		if (!hosted) return;
		const id = hosted.id;
		hosted = null;
		try {
			await graph(ig, `/${id}`, { method: 'DELETE' });
		} catch (err) {
			log(`cover photo ${id} could not be deleted from the Page — it is unpublished, so nobody sees it (${err.message.split('\n')[0]})`);
		}
	};

	// A refusal a new container gets past (`freshContainerHelps`), or a
	// connection that failed making the container or sending the bytes, is
	// tried again on a new container, the file opened afresh, for as long as
	// `nextUploadPause` allows. Only the container that took the bytes is ever
	// published; a spent one is left unpublished, and Instagram drops those
	// within a day.
	// One try: a new container, its handle saved, the bytes sent. Resolves
	// with nothing once they are in, with the error when another container may
	// get past it, and throws anything else.
	let container;
	let handle;
	let link = null;
	const sendToContainer = async () => {
		try {
			container = await makeContainer(ig, params, notes, log);
			if (!container.id) throw new Error('Instagram returned no container id.');
		} catch (err) {
			if (isNetworkError(err)) return err;
			video.stream.destroy();
			throw err;
		}
		try {
			// Recorded before a byte goes up, or nothing does — see orphans.mjs.
			handle = {
				kind: 'instagram-container',
				containerId: container.id,
				// So a worker taking over asks with this account's token.
				account: ig.igUserId,
				...(hosted ? { coverPhotoId: hosted.id } : {})
			};
			await saveHandle(handle);
		} catch (err) {
			video.stream.destroy();
			throw err;
		}

		if (link) {
			log(`Instagram is fetching ${name} into container ${container.id} for @${ig.username || ig.igUserId}`);
			return null;
		}
		log(
			`uploading ${name} (${(video.size / MiB).toFixed(1)} MB) into container ${container.id} ` +
				`for @${ig.username || ig.igUserId}`
		);
		try {
			await uploadBytes(ig, container, video, log);
			return null;
		} catch (err) {
			if (err.freshContainer || isNetworkError(err)) return err;
			throw err;
		}
	};
	const startedAt = Date.now();
	try {
		if (needsLink(params)) {
			link = await hostVideo(pb, video, { name, log });
			params.video_url = link.url;
		}
		for (let attempt = 1; ; attempt += 1) {
			// A post's tries only show once there is more than one.
			if (attempt > 1) taskTries(attempt, MAX_UPLOAD_ATTEMPTS);
			const failure = await sendToContainer();
			if (!failure) break;
			video.stream.destroy();
			const pause = nextUploadPause({ attempt, slot: target.scheduled_at, startedAt, now: Date.now() });
			if (pause === null) {
				if (attempt > 1) failure.message += ` (gave up after ${attempt} containers)`;
				throw failure;
			}
			log(`${failure.message} — trying a new container in ${pause < 60_000 ? `${pause / 1000}s` : `${pause / 60_000} min`}`);
			await sleep(pause);
			if (!link) video = await pb.openVideo(job);
		}
		await waitForContainer(ig, container.id, log);
	} catch (err) {
		throw explain(err);
	} finally {
		await dropLink(link, log);
		await dropCover();
	}

	// The container is ready; the publish call is what hits the minute.
	return publishHeld({
		ig,
		target,
		containerId: container.id,
		handle,
		log,
		saveHandle,
		stillWanted,
		notes,
		shareToFeed: params.share_to_feed
	});
}

let accountsAt = 0;
const accountErrors = new Map();

/**
 * Publishes each account's details to the `accounts` collection — id, handle,
 * name and the day's publishing allowance, never the token: the browser holds
 * no Instagram credentials, so the worker reads them and leaves them where
 * Settings can offer the accounts to brands and the compose screen can show
 * who a reel goes out as. A failed read keeps the last good details and
 * records the error beside them; a row for an account no longer configured
 * goes.
 */
// What the stats pass reads of each post; views, reach and a reel's skip rate
// come from insights, which need instagram_manage_insights (igstats.mjs).
// Asked nested like this, a metric a post does not support (a photo has no
// skip rate) is left off that post; asked of the photo on its own it is an
// error (tried 17 Oct 2026).
const MEDIA_FIELDS =
	'id,timestamp,media_type,media_product_type,is_shared_to_feed,permalink,caption,like_count,comments_count,insights.metric(views,reach,reels_skip_rate)';

/** The account's newest posts, `limit` at most, newest first, with their insights; pages of 50. */
export async function listMedia(ig, limit = 100) {
	const out = [];
	let after = '';
	while (out.length < limit) {
		const page = await graph(ig, `/${ig.igUserId}/media`, {
			params: { fields: MEDIA_FIELDS, limit: String(Math.min(50, limit - out.length)), after }
		});
		out.push(...(page.data ?? []));
		after = page.paging?.next ? (page.paging.cursors?.after ?? '') : '';
		if (!after) break;
	}
	return out;
}

export async function refreshInstagramAccounts(pb, config, log, force = false) {
	if (!force && Date.now() - accountsAt < ACCOUNT_TTL_MS) return;
	accountsAt = Date.now();
	const now = new Date().toISOString();
	const accounts = config.instagram.accounts.filter(instagramReady);

	for (const entry of accounts) {
		const ig = { ...entry, apiVersion: config.instagram.apiVersion };
		const said = accountErrors.get(ig.igUserId) ?? '';
		try {
			const info = await accountInfo(ig);
			// The Dashboard offers Delete only where the sign-in allows it.
			const canDelete = await knownCanDelete(config, ig);
			await pb.upsertAccount('instagram', ig.igUserId, {
				handle: info.username || ig.username,
				name: info.name || ig.pageName,
				details: { fetchedAt: now, ...info, canDelete, error: '' },
				error: '',
				fetched_at: now
			});
			if (said) log(`instagram @${ig.username}: recovered`);
			accountErrors.delete(ig.igUserId);
		} catch (err) {
			const message = explain(err).message;
			if (message !== said) {
				log(`instagram @${ig.username || ig.igUserId} failed: ${message.split('\n')[0]}`);
				accountErrors.set(ig.igUserId, message);
			}
			await pb
				.upsertAccount('instagram', ig.igUserId, {
					handle: ig.username,
					name: ig.pageName,
					error: message.slice(0, 1900)
				})
				.catch(() => {});
		}
	}
	await pb.pruneAccounts('instagram', accounts.map((a) => a.igUserId)).catch(() => {});
}
