// The TikTok adapter: one upload_targets row -> one video on the account,
// through the Content Posting API's Direct Post.
//
// TikTok cannot hold a video for a release time: a post goes live the moment
// its processing finishes. So the worker holds it instead — the loop hands a
// target over only once its slot has come — and what lands on TikTok is the
// slot plus however long TikTok takes to process the file, usually a minute
// or two. Everything read out of `options` is a field the init call actually
// takes; the mapping lives here so the registry stays a description of the
// interface rather than of TikTok's wire format.

import { fetchOrExplain, isNetworkError } from './net.mjs';
import { CONFIG_PATH, saveTikTokToken } from './config.mjs';
import { createReadStream } from 'node:fs';
import { findTools, makeCoverVideo, placementOf } from './tiktokcover.mjs';
import { pickAccount } from './accounts.mjs';
import { planChunks, readChunks, videoMime, sleep, MiB } from './upload.mjs';
import { taskProgress } from './taskscope.mjs';

const SETUP = 'pnpm worker:auth --tiktok';

const TOKEN_URL = 'https://open.tiktokapis.com/v2/oauth/token/';
const API = 'https://open.tiktokapis.com/v2';

/**
 * What the consent asks for: the login itself and posting, directly
 * (video.publish) or as a draft to the creator's TikTok inbox
 * (video.upload). Nothing that reads.
 */
export const TIKTOK_SCOPES = ['user.info.basic', 'video.publish', 'video.upload'];

/** The longest video TikTok takes as a draft (its Upload reference: 10 minutes). */
export const DRAFT_MAX_SECONDS = 600;

/**
 * Whether a post goes to the creator's TikTok inbox as a draft rather than
 * straight to the profile: the Post to TikTok box's choice, `postMode`.
 */
export function isDraft(options) {
	return options?.postMode === 'draft';
}

/**
 * What the Dashboard's TikTok numbers need on top (ttstats.mjs): the
 * account's public videos with their counters, and its follower count.
 * Asked for only with `pnpm worker:auth --tiktok --with-stats`, since an app
 * whose TikTok registration does not list them cannot grant them, and asking
 * anyway could fail the sign-in.
 */
export const TIKTOK_STATS_SCOPES = ['video.list', 'user.info.stats'];

/** The scopes a sign-in asks for. */
export function tiktokScopes(withStats = false) {
	return withStats ? [...TIKTOK_SCOPES, ...TIKTOK_STATS_SCOPES] : [...TIKTOK_SCOPES];
}

/** Whether a scope string (TikTok writes them comma-separated) holds a scope. */
export function hasScope(scope, name) {
	return String(scope ?? '')
		.split(/[\s,]+/)
		.includes(name);
}

// The registry's labels against TikTok's own levels. Followers exists only on
// a private account; creator_info says which of these the account offers.
const PRIVACY_LEVELS = {
	Public: 'PUBLIC_TO_EVERYONE',
	Everyone: 'PUBLIC_TO_EVERYONE',
	Friends: 'MUTUAL_FOLLOW_FRIENDS',
	Followers: 'FOLLOWER_OF_CREATOR',
	Private: 'SELF_ONLY',
	'Only you': 'SELF_ONLY'
};
const PRIVACY_LABELS = {
	PUBLIC_TO_EVERYONE: 'Public',
	MUTUAL_FOLLOW_FRIENDS: 'Friends',
	FOLLOWER_OF_CREATOR: 'Followers',
	SELF_ONLY: 'Private'
};

// TikTok's stated limits for a file upload. The duration cap is per account
// and comes from creator_info instead.
const MAX_BYTES = 4 * 1024 * MiB;
const ACCEPTED_MIME = new Set(['video/mp4', 'video/quicktime', 'video/webm']);
const CAPTION_LIMIT = 2200;

// Status is polled this often (their limit is thirty a minute) and for this
// long before the row is given up on. Processing normally takes a minute.
// A poll that cannot reach TikTok is a missed poll, not a failed post; this
// many in a row, with the wait growing to three intervals, is when it stops.
const STATUS_EVERY_MS = 10_000;
const STATUS_TIMEOUT_MS = 30 * 60_000;
const MAX_STATUS_MISSES = 12;

// How often the creator's details are re-read for the compose screen.
const CREATOR_TTL_MS = 30 * 60_000;

/** Per account, cached until a minute before it expires — TikTok's last a day. */
const cache = new Map();
const keyOf = (account) => account.openId || account.refreshToken;
/** A refresh in flight per account, which every caller meanwhile shares. */
const refreshing = new Map();
/** The scopes each account's grant holds, as TikTok reported them on the last refresh here. */
const scopes = new Map();

/**
 * The scopes an account's grant holds: what TikTok said on this process's
 * last refresh, else what the sign-in recorded in the config.
 */
export function grantedTikTokScope(account) {
	return scopes.get(keyOf(account)) ?? account.scope ?? '';
}

/**
 * Turns an account's stored refresh token into an access token.
 *
 * TikTok may hand back a *new* refresh token with every refresh. It is written
 * straight back onto that account's entry in the config file when that
 * happens: the old one may stop working, and losing it means going through the
 * consent flow again. Which is also why two refreshes of one account never
 * run side by side — a post, the half-hourly account read and a check the
 * compose screen asked for can all want a token at once — the second waits
 * for the first's answer instead of spending a token that may be rotated.
 */
export function accessToken(config, account) {
	const cached = cache.get(keyOf(account));
	if (cached && Date.now() < cached.expiresAt) return Promise.resolve(cached.token);
	const key = keyOf(account);
	if (!refreshing.has(key)) {
		refreshing.set(
			key,
			refreshAccessToken(config, account).finally(() => refreshing.delete(key))
		);
	}
	return refreshing.get(key);
}

async function refreshAccessToken(config, account) {
	const t = config.tiktok;
	if (!account.refreshToken) throw new Error(`No TikTok refresh token. Run:  ${SETUP}`);

	const res = await fetchOrExplain(TOKEN_URL, {
		method: 'POST',
		headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({
			client_key: t.clientKey,
			client_secret: t.clientSecret,
			grant_type: 'refresh_token',
			refresh_token: account.refreshToken
		})
	});
	const text = await res.text();
	let body = {};
	try {
		body = JSON.parse(text);
	} catch {
		// Reported below as the raw text.
	}

	if (!res.ok || !body.access_token) {
		const code = body.error || `HTTP ${res.status}`;
		const why = body.error_description || text.slice(0, 300);
		if (code === 'invalid_grant' || /expired|revoked|invalid/i.test(why)) {
			throw new Error(
				`TikTok rejected the refresh token (${code}: ${why}).\n` +
					'It has expired, been revoked, or was rotated and the new one lost.\n' +
					`Re-authorise${account.username ? ` @${account.username}` : ''} with:  ${SETUP}`
			);
		}
		throw new Error(`TikTok token refresh failed (${code}): ${why}`);
	}

	if (!account.openId && body.open_id) account.openId = body.open_id;
	if (typeof body.scope === 'string' && body.scope) scopes.set(keyOf(account), body.scope);
	cache.set(keyOf(account), {
		token: body.access_token,
		expiresAt: Date.now() + Math.max(0, (body.expires_in ?? 86400) - 60) * 1000
	});
	if (body.refresh_token && body.refresh_token !== account.refreshToken) {
		// Written for the token being replaced, then remembered in memory.
		saveTikTokToken(account, body.refresh_token);
		account.refreshToken = body.refresh_token;
	}
	return body.access_token;
}

/**
 * Takes up a new grant from a sign-in's token exchange (`body` = TikTok's
 * answer: access_token, expires_in, scope). Without it a running worker kept
 * the account's old access token and scopes, cached by open id, until it
 * restarted — so a sign-in that added the reading scopes read as lacking them
 * (found on 26 Nov 2026 with the first page sign-in on the live key).
 */
export function rememberGrant(account, body) {
	const key = keyOf(account);
	scopes.delete(key);
	cache.delete(key);
	if (typeof body?.scope === 'string' && body.scope) scopes.set(key, body.scope);
	if (body?.access_token) {
		cache.set(key, {
			token: body.access_token,
			expiresAt: Date.now() + Math.max(0, (body.expires_in ?? 86400) - 60) * 1000
		});
	}
}

/** Drops an account's cached token, so the next call re-refreshes. Used after a rejected token. */
export function forgetToken(account) {
	cache.delete(keyOf(account));
}

/**
 * The account a post goes out as: exactly the one it names, or the only one
 * when it names none — never a guess between several (accounts.mjs).
 */
export function tiktokAccount(config, wanted = '') {
	return pickAccount(config.tiktok.accounts, wanted, (account) => account.openId, 'TikTok', SETUP);
}

export class TikTokError extends Error {
	constructor(code, message, logId, status) {
		super(`TikTok ${code}: ${message}${logId ? ` (log ${logId})` : ''}`);
		this.code = code;
		this.status = status;
	}
}

/**
 * One call to TikTok's API. The posting endpoints and video/list are POSTs,
 * user/info a GET, and most failures come back as HTTP 200 with an error
 * code in the body, so the body's code is what decides. A rejected access
 * token is retried once with a fresh one.
 */
async function api(config, account, path, body, { method = 'POST', retry = true } = {}) {
	const token = await accessToken(config, account);
	const res = await fetchOrExplain(`${API}${path}`, {
		method,
		headers: {
			Authorization: `Bearer ${token}`,
			...(method === 'POST' ? { 'Content-Type': 'application/json; charset=UTF-8' } : {})
		},
		body: body === undefined ? undefined : JSON.stringify(body)
	});
	const text = await res.text();
	let json = {};
	try {
		json = text ? JSON.parse(text) : {};
	} catch {
		// Fall through: a non-JSON body is reported with its status.
	}
	const code = json.error?.code ?? (res.ok ? 'ok' : `http_${res.status}`);
	if (code === 'access_token_invalid' && retry) {
		forgetToken(account);
		return api(config, account, path, body, { method, retry: false });
	}
	if (code !== 'ok') {
		throw new TikTokError(code, json.error?.message || text.slice(0, 300), json.error?.log_id, res.status);
	}
	return json.data ?? {};
}

/** What video/list is asked for of each video (video.list). */
export const VIDEO_FIELDS = [
	'id',
	'create_time',
	'cover_image_url',
	'share_url',
	'video_description',
	'title',
	'duration',
	'view_count',
	'like_count',
	'comment_count',
	'share_count'
];
/** TikTok's page size cap for video/list. */
const VIDEO_PAGE = 20;

/**
 * The account's newest public videos, `limit` at most, newest first, with
 * their counters (video.list). TikTok pages by a cursor of milliseconds.
 */
export async function listVideos(config, account, limit) {
	const out = [];
	let cursor;
	while (out.length < limit) {
		const data = await api(config, account, `/video/list/?fields=${VIDEO_FIELDS.join(',')}`, {
			max_count: Math.min(VIDEO_PAGE, limit - out.length),
			...(cursor === undefined ? {} : { cursor })
		});
		const videos = Array.isArray(data.videos) ? data.videos : [];
		out.push(...videos);
		if (!data.has_more || videos.length === 0 || data.cursor == null) break;
		cursor = data.cursor;
	}
	return out.slice(0, limit);
}

/** What user/info is asked for: who it is (user.info.basic) and its counts (user.info.stats). */
export const USER_STATS_FIELDS = ['open_id', 'display_name', 'follower_count', 'likes_count', 'video_count'];

/** The account's follower, like and video counts (user.info.stats). */
export async function userStats(config, account) {
	const data = await api(config, account, `/user/info/?fields=${USER_STATS_FIELDS.join(',')}`, undefined, { method: 'GET' });
	const user = data.user ?? {};
	const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
	return {
		openId: String(user.open_id ?? ''),
		displayName: String(user.display_name ?? ''),
		followers: n(user.follower_count),
		likes: n(user.likes_count),
		videos: n(user.video_count)
	};
}

/**
 * Who the token posts as, and what they are allowed.
 *
 * TikTok requires this before every post, and it is the only place their
 * rules for the account are stated: the privacy levels it offers, whether
 * comments, duets and stitches are switched off in its settings (in which
 * case a post may not switch them on), and the longest video it may post.
 */
export async function creatorInfo(config, account) {
	const data = await api(config, account, '/post/publish/creator_info/query/');
	return {
		username: data.creator_username ?? '',
		nickname: data.creator_nickname ?? '',
		avatar: data.creator_avatar_url ?? '',
		privacyOptions: Array.isArray(data.privacy_level_options) ? data.privacy_level_options : [],
		commentDisabled: Boolean(data.comment_disabled),
		duetDisabled: Boolean(data.duet_disabled),
		stitchDisabled: Boolean(data.stitch_disabled),
		maxDurationSeconds: Number(data.max_video_post_duration_sec ?? 0)
	};
}

/** A privacy level in the registry's words. */
export function privacyLabel(level) {
	return PRIVACY_LABELS[level] ?? level;
}

/**
 * The level to post at, checked against what the account actually offers.
 *
 * Failing here is deliberate: TikTok rejects a level the account does not
 * offer anyway, and downgrading quietly — public asked for, private posted —
 * would hide a video the user meant to be seen. A private account, and an app
 * TikTok has not audited yet, both cannot post publicly at all. A post with
 * no audience is refused too, never sent as Public: TikTok's guidelines want
 * it picked by hand with no default (the compose screen enforces the same).
 */
export function resolvePrivacy(wanted, creator) {
	const label = String(wanted ?? '').trim();
	if (!label) {
		throw new Error('No audience was chosen for this TikTok post — TikTok wants it picked by hand. Choose one and upload again.');
	}
	const level = PRIVACY_LEVELS[label];
	if (!level) throw new Error(`"${label}" is not a TikTok audience. Choose one and upload again.`);
	if (creator.privacyOptions.length > 0 && !creator.privacyOptions.includes(level)) {
		const offered = creator.privacyOptions.map(privacyLabel).join(', ');
		throw new Error(
			`TikTok does not offer "${label}" on @${creator.username} — it offers ${offered}. ` +
				(level === 'PUBLIC_TO_EVERYONE'
					? 'A private account cannot post publicly, and neither can an app TikTok has not audited yet. '
					: '') +
				'Pick another audience for TikTok and upload again.'
		);
	}
	return level;
}

/** The request body for the init call, from the target's options. */
function buildPostInfo(target, options, creator, level, durationSeconds) {
	const disclose = Boolean(options.discloseContent);
	// The compose screen writes the two kinds as booleans; a row from before it
	// did carries the old `disclosure` select instead.
	const legacy = String(options.disclosure || '');
	const brandOrganic =
		disclose && (options.brandOrganic === true || legacy === 'Your brand' || legacy === 'Both');
	const brandContent =
		disclose && (options.brandContent === true || legacy === 'Branded content' || legacy === 'Both');
	if (brandContent && level === 'SELF_ONLY') {
		throw new Error(
			'TikTok does not allow branded content on a post only you can see. ' +
				'Either widen the audience or disclose it as "Your brand".'
		);
	}

	// Seconds in the registry, milliseconds on the wire, and never past the
	// end of the video.
	let coverMs = Math.round(Math.max(0, Number(options.coverFrame) || 0) * 1000);
	if (durationSeconds > 0) coverMs = Math.min(coverMs, Math.max(0, durationSeconds * 1000 - 500));

	const info = {
		title: (target.description || target.title || '').slice(0, CAPTION_LIMIT),
		privacy_level: level,
		// Off unless ticked — TikTok's own default, and where the compose
		// screen's boxes start — and the account's own settings win either way:
		// TikTok refuses a post that switches on what the creator switched off.
		disable_comment: options.allowComments !== true || creator.commentDisabled,
		disable_duet: options.allowDuet !== true || creator.duetDisabled,
		disable_stitch: options.allowStitch !== true || creator.stitchDisabled,
		video_cover_timestamp_ms: coverMs,
		brand_content_toggle: brandContent,
		brand_organic_toggle: brandOrganic
	};
	// Only when ticked, so an untouched upload's request stays what it was.
	if (options.aiGenerated) info.is_aigc = true;
	return info;
}

/** What TikTok's init error codes mean for the person reading the log. */
function explainInit(err) {
	const hints = {
		unaudited_client_can_only_post_to_private_accounts:
			'TikTok has not audited the app yet. Until it has, it may only post to a TikTok ' +
			'account set to private (TikTok app: Settings, Privacy, Private account).',
		reached_active_user_cap:
			'An unaudited TikTok app may serve only a handful of accounts, and this one is over that cap.',
		privacy_level_option_mismatch: 'That audience is not offered on this account.',
		spam_risk_too_many_posts: 'TikTok says this account has posted too much today. Try again tomorrow.',
		spam_risk_user_banned_from_posting: 'TikTok has banned this account from posting.',
		scope_not_authorized:
			'The TikTok sign-in does not allow this kind of post (video.publish, or video.upload for a draft). ' +
				'Sign the account in again.',
		spam_risk_too_many_pending_share:
			'TikTok holds at most 5 drafts a day waiting in the inbox. Post or delete some in the TikTok app first.',
		rate_limit_exceeded: 'TikTok rate limit hit; upload again in a few minutes.',
		url_ownership_unverified: 'TikTok refused the upload source.'
	};
	const hint = hints[err.code];
	return hint ? `${hint} (${err.message})` : err.message;
}

/** What a FAILED status's fail_reason means. */
function explainFailure(reason) {
	const hints = {
		file_format_check_failed:
			'TikTok rejected the file format. It takes MP4, MOV or WebM with H.264 video and AAC audio.',
		duration_check_failed: 'The video is too long or too short for this account.',
		frame_rate_check_failed: 'TikTok wants a frame rate between 23 and 60 fps.',
		picture_size_check_failed: 'The resolution is too small for TikTok (at least 360p).',
		spam_risk_text: 'TikTok flagged the caption as spam.',
		spam_risk_too_many_posts: 'TikTok says this account has posted too much today.',
		spam_risk_user_banned_from_posting: 'TikTok has banned this account from posting.',
		auth_removed:
			"The account revoked flock's access on TikTok. Re-authorise with:  pnpm worker:auth --tiktok",
		publish_cancelled: "The post was cancelled on TikTok's side.",
		internal: 'TikTok reported an internal error. Upload again.'
	};
	return hints[reason]
		? `${hints[reason]} (${reason})`
		: `TikTok failed the post: ${reason || 'no reason given'}`;
}

/**
 * PUTs one range of the file. Retried a few times on a network fault or a
 * server-side status; a 4xx other than a timeout is final, since re-sending
 * the same bytes to the same range will not change the answer.
 */
async function putChunk(uploadUrl, chunk, range, total, mime) {
	let last;
	for (let attempt = 1; attempt <= 3; attempt++) {
		let res;
		try {
			res = await fetchOrExplain(uploadUrl, {
				method: 'PUT',
				headers: {
					'Content-Type': mime,
					'Content-Range': `bytes ${range.start}-${range.end}/${total}`
				},
				body: chunk
			});
		} catch (err) {
			last = err;
			await sleep(2000 * attempt);
			continue;
		}
		const text = await res.text();
		if (res.ok) return;
		last = new Error(
			`TikTok refused bytes ${range.start}-${range.end} (${res.status}): ${text.slice(0, 300)}`
		);
		if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) break;
		await sleep(2000 * attempt);
	}
	throw last;
}

/**
 * Polls the publish until TikTok says it is live, or says why it is not.
 *
 * Once the bytes are up, the post is TikTok's to finish whether or not this
 * side can see it. So a poll that cannot reach TikTok, or gets a server
 * error or a rate limit, is a missed poll rather than a failed post — only
 * a definite answer, too many misses in a row, or the overall cap ends the
 * wait, and the last two say so, because the post may still appear.
 */
async function waitForPublish(config, account, publishId, username, log, draft = false) {
	const started = Date.now();
	let lastStatus = '';
	let misses = 0;
	const unsure = (what) =>
		new Error(
			`${what} The upload itself completed (publish ${publishId}), so the post may still ` +
				`appear on @${username} — check there before uploading again.`
		);

	while (Date.now() - started < STATUS_TIMEOUT_MS) {
		let data;
		try {
			data = await api(config, account, '/post/publish/status/fetch/', { publish_id: publishId });
			misses = 0;
		} catch (err) {
			const transient =
				isNetworkError(err) ||
				(err instanceof TikTokError && (err.status >= 500 || err.code === 'rate_limit_exceeded'));
			if (!transient) throw err;
			misses += 1;
			if (misses > MAX_STATUS_MISSES) {
				throw unsure(`Lost TikTok while it was processing: ${err.message.split('\n')[0]}.`);
			}
			log(`status poll failed (${err.message.split('\n')[0]}) — retrying`);
			await sleep(STATUS_EVERY_MS * Math.min(misses, 3));
			continue;
		}

		const status = String(data.status || '');
		if (status !== lastStatus) {
			log(`TikTok: ${status.toLowerCase().replace(/_/g, ' ') || 'no status yet'}${statusDetails(data)}`);
			lastStatus = status;
		}
		if (status === 'PUBLISH_COMPLETE') {
			// Sic: the field is misspelt in the API itself.
			const ids = data.publicaly_available_post_id ?? data.publicly_available_post_id ?? [];
			return { postIds: Array.isArray(ids) ? ids.map(String) : [] };
		}
		// A draft is done once TikTok has put it in the inbox: the creator
		// finishes and posts it in the app, whenever they like.
		if (draft && status === 'SEND_TO_USER_INBOX') return { postIds: [], inbox: true };
		if (status === 'FAILED') throw new Error(explainFailure(data.fail_reason));
		await sleep(STATUS_EVERY_MS);
	}
	throw unsure(`TikTok was still processing after ${STATUS_TIMEOUT_MS / 60000} minutes.`);
}

/**
 * Where a post TikTok accepted has got to — the check a worker taking over
 * makes before posting a row again (see orphans.mjs). PROCESSING_UPLOAD means
 * the chunks were still going up; anything else short of done or failed is
 * TikTok finishing the post on its own.
 */
export async function probeTikTok(config, handle) {
	// A handle from before accounts names the username only.
	const wanted =
		handle.account ||
		config.tiktok.accounts.find((account) => account.username && account.username === handle.username)
			?.openId ||
		'';
	const account = tiktokAccount(config, wanted);
	const data = await api(config, account, '/post/publish/status/fetch/', { publish_id: handle.publishId });
	const status = String(data.status || '');
	if (status === 'PUBLISH_COMPLETE') {
		// Sic: the field is misspelt in the API itself.
		const ids = data.publicaly_available_post_id ?? data.publicly_available_post_id ?? [];
		const postId = Array.isArray(ids) && ids.length > 0 ? String(ids[0]) : '';
		const profile = `https://www.tiktok.com/@${handle.username}`;
		return {
			state: 'done',
			result: { url: postId ? `${profile}/video/${postId}` : profile, scheduled: false, privacyStatus: 'posted' }
		};
	}
	if (status === 'SEND_TO_USER_INBOX') {
		return { state: 'done', result: draftResult(handle.username) };
	}
	if (status === 'FAILED') return { state: 'gone', reason: explainFailure(data.fail_reason) };
	// PROCESSING_UPLOAD after every byte went up is TikTok working on the post
	// (17 Dec 2026: two posts sat in it for 30 minutes, nothing ever public).
	if (status === 'PROCESSING_UPLOAD' || status === '') return { state: handle.uploaded ? 'processing' : 'incomplete' };
	return { state: 'processing' };
}

/**
 * What else TikTok's status answer says, for the log: the bytes it counts as
 * received and any reason, so a post that never leaves processing shows
 * whether TikTok had all of it.
 */
export function statusDetails(data) {
	const parts = [];
	if (Number.isFinite(data?.uploaded_bytes)) parts.push(`${data.uploaded_bytes} bytes received`);
	if (Number.isFinite(data?.downloaded_bytes) && data.downloaded_bytes > 0) parts.push(`${data.downloaded_bytes} downloaded`);
	if (data?.fail_reason) parts.push(`reason ${data.fail_reason}`);
	return parts.length ? ` (${parts.join(', ')})` : '';
}

export async function publishToTikTok({ target, job, pb, config, log, saveHandle }) {
	const options = target.options ?? {};

	// The account the post's brand chose; a post for an account this worker
	// holds no token for is refused, never posted as another one.
	const account = tiktokAccount(config, target.account ?? '');
	// Their rules require this before every post: it is where the account's
	// privacy levels and interaction settings come from.
	const creator = await creatorInfo(config, account);
	const duration = Number(job.video_duration) || 0;
	if (isDraft(options)) return sendDraft({ job, pb, config, account, creator, options, duration, log, saveHandle });

	const level = resolvePrivacy(options.privacy, creator);
	const postInfo = buildPostInfo(target, options, creator, level, duration);

	if (creator.maxDurationSeconds > 0 && duration > creator.maxDurationSeconds) {
		throw new Error(
			`The video runs ${Math.round(duration)}s but @${creator.username} may post ` +
				`at most ${creator.maxDurationSeconds}s through the API.`
		);
	}

	// A cover image goes into the video itself (tiktokcover.mjs); without
	// ffmpeg, or on any failure, the original goes out with a note and the
	// frame at the cover time, as before.
	const notes = [];
	const withCover = job.tiktok_cover ? await coverVideo({ job, pb, config, options, creator, log, notes }) : null;
	if (withCover) postInfo.video_cover_timestamp_ms = withCover.coverMs;
	try {
		return await sendVideo({ target, job, pb, config, account, creator, level, postInfo, log, saveHandle, withCover, notes });
	} finally {
		await withCover?.cleanup();
	}
}

/**
 * The video with the cover image held at its start or end, or null with a
 * note when it cannot be made — the post then goes out without it.
 */
async function coverVideo({ job, pb, config, options, creator, log, notes }) {
	const at = placementOf(options);
	const skip = (why) => {
		notes.push(`TikTok cover image not added: ${why}. The cover is the frame at the cover time.`);
		log(`  cover image skipped: ${why}`);
		return null;
	};
	const tools = await findTools(config, CONFIG_PATH);
	if (!tools) return skip('ffmpeg is not installed where the worker runs');
	try {
		const image = await pb.openTikTokCover(job);
		const original = await pb.openVideo(job);
		log(`  putting the cover image at the ${at === 'start' ? 'beginning' : 'end'} of the video`);
		const made = await makeCoverVideo({ tools, video: original, image: image.bytes, imageType: image.mimeType, at });
		if (creator.maxDurationSeconds > 0 && made.duration > creator.maxDurationSeconds) {
			await made.cleanup();
			return skip(`with it the video would run past the ${creator.maxDurationSeconds}s @${creator.username} may post`);
		}
		log(`  cover image in: ${(made.size / MiB).toFixed(1)} MB, cover at ${(made.coverMs / 1000).toFixed(2)}s`);
		return made;
	} catch (err) {
		return skip(String(err?.message ?? err).split('\n')[0]);
	}
}

/** What a draft in the inbox is recorded as: the profile, since no post exists yet. */
function draftResult(username, notes = []) {
	return {
		url: `https://www.tiktok.com/@${username}`,
		scheduled: false,
		privacyStatus: 'draft',
		draft: true,
		notes: [
			`Sent to @${username}'s TikTok inbox as a draft: open the notification in the TikTok app to finish and post it.`,
			...notes
		]
	};
}

/**
 * A draft: the video goes to the creator's TikTok inbox (Content Posting
 * API, Upload — scope video.upload), where they finish and post it in
 * TikTok's own editor. TikTok takes no caption, audience or interaction
 * settings with it — those are chosen in the app — so only the bytes go,
 * the cover image put into them as for a direct post (the frame is then
 * there to pick as the cover). Done once TikTok says the notification went
 * out (SEND_TO_USER_INBOX).
 */
async function sendDraft({ job, pb, config, account, creator, options, duration, log, saveHandle }) {
	if (duration > DRAFT_MAX_SECONDS) {
		throw new Error(
			`The video runs ${Math.round(duration)}s; TikTok takes a draft of at most ${DRAFT_MAX_SECONDS / 60} minutes.`
		);
	}
	const notes = [];
	const withCover = job.tiktok_cover ? await coverVideo({ job, pb, config, options, creator, log, notes }) : null;
	try {
		const { publishId } = await uploadVideo({
			job,
			pb,
			config,
			account,
			creator,
			withCover,
			log,
			saveHandle,
			path: '/post/publish/inbox/video/init/',
			body: {},
			what: `as a draft to @${creator.username}'s inbox`
		});
		await waitForPublish(config, account, publishId, creator.username, log, true);
		return { ...draftResult(creator.username, notes), publishId, postId: '' };
	} finally {
		await withCover?.cleanup();
	}
}

/** The upload itself: init, the chunks, the wait for TikTok to publish. */
async function sendVideo({ target, job, pb, config, account, creator, level, postInfo, log, saveHandle, withCover, notes }) {
	const { publishId } = await uploadVideo({
		job,
		pb,
		config,
		account,
		creator,
		withCover,
		log,
		saveHandle,
		path: '/post/publish/video/init/',
		body: { post_info: postInfo },
		what: `as @${creator.username}, ${privacyLabel(level).toLowerCase()}`
	});

	const outcome = await waitForPublish(config, account, publishId, creator.username, log);
	const postId = outcome.postIds[0] ?? '';
	const url = postId
		? `https://www.tiktok.com/@${creator.username}/video/${postId}`
		: `https://www.tiktok.com/@${creator.username}`;

	return {
		url,
		publishId,
		postId,
		scheduled: false,
		privacyStatus: privacyLabel(level).toLowerCase(),
		...(notes.length > 0 ? { notes } : {})
	};
}

/**
 * The bytes, either route: the init call at `path` with `body` plus the
 * file's source_info, the handle saved before a byte goes up, then the
 * chunks. Returns TikTok's publish id.
 */
async function uploadVideo({ job, pb, config, account, creator, withCover, log, saveHandle, path, body, what }) {
	const video = withCover
		? { stream: createReadStream(withCover.path), size: withCover.size, mimeType: 'video/mp4' }
		: await pb.openVideo(job);
	const mime = withCover ? 'video/mp4' : videoMime(video, job.video_name);
	if (!ACCEPTED_MIME.has(mime)) {
		video.stream.destroy();
		throw new Error(`TikTok takes MP4, MOV or WebM; ${job.video_name || job.video} is ${mime}.`);
	}
	if (video.size > MAX_BYTES) {
		video.stream.destroy();
		throw new Error(
			`TikTok caps an upload at 4 GB; this one is ${(video.size / 1024 / MiB).toFixed(2)} GB.`
		);
	}

	const plan = planChunks(video.size);
	log(
		`posting ${job.video_name || job.video} (${(video.size / MiB).toFixed(1)} MB, ` +
			`${plan.count} chunk${plan.count === 1 ? '' : 's'}) ${what}`
	);

	let init;
	try {
		init = await api(config, account, path, {
			...body,
			source_info: {
				source: 'FILE_UPLOAD',
				video_size: video.size,
				chunk_size: plan.chunkSize,
				total_chunk_count: plan.count
			}
		});
	} catch (err) {
		video.stream.destroy();
		throw err instanceof TikTokError ? new Error(explainInit(err)) : err;
	}
	if (!init.publish_id || !init.upload_url) {
		video.stream.destroy();
		throw new Error('TikTok accepted the post but returned no upload URL.');
	}
	// Logged before a byte goes up: it is the only handle on the post if the
	// worker loses sight of it afterwards.
	log(`TikTok accepted the post as publish ${init.publish_id}`);
	// And recorded, or nothing goes up — see orphans.mjs.
	const handle = {
		kind: 'tiktok-publish',
		publishId: init.publish_id,
		username: creator.username,
		account: account.openId,
		...(path.includes('/inbox/') ? { draft: true } : {})
	};
	try {
		await saveHandle(handle);
	} catch (err) {
		video.stream.destroy();
		throw err;
	}

	// The upload URL is short-lived (TikTok says about an hour), which a very
	// large file over a slow uplink can outrun; the chunk error then names it.
	let index = 0;
	let reported = 0;
	for await (const chunk of readChunks(video.stream, plan.ranges)) {
		const range = plan.ranges[index++];
		await putChunk(init.upload_url, chunk, range, video.size, mime);
		const pct = Math.floor(((range.end + 1) / video.size) * 100);
		taskProgress(pct);
		if (pct >= reported + 10 || index === plan.count) {
			reported = pct;
			log(`  ${pct}%`);
		}
	}

	// Every byte is up: from here TikTok's PROCESSING_UPLOAD means TikTok is
	// at work on the post, not that the upload stopped (probeTikTok). Never
	// fatal — the post is TikTok's now either way.
	await saveHandle({ ...handle, uploaded: true }).catch((err) =>
		log(`could not note the finished upload on the row (${err.message.split('\n')[0]})`)
	);

	return { publishId: init.publish_id };
}

let creatorsAt = 0;
const creatorErrors = new Map();

/**
 * Publishes every account's creator details to the `accounts` collection,
 * keyed by its open id: the browser holds no TikTok credentials, so the worker
 * reads them and leaves them where Settings can offer each account to a brand
 * and the compose screen can show who the post goes out as and which
 * audiences exist (`details`). A failed read keeps the last good details and
 * records the error beside them, said once per account; a row of an account
 * no longer connected goes.
 */
export async function refreshTikTokCreators(pb, config, log, force = false) {
	if (!force && Date.now() - creatorsAt < CREATOR_TTL_MS) return;
	creatorsAt = Date.now();
	const now = new Date().toISOString();
	const ids = [];

	for (const account of config.tiktok.accounts) {
		const name = account.username ? `@${account.username}` : account.openId || 'an account';
		const said = creatorErrors.get(keyOf(account)) ?? '';
		try {
			const creator = await creatorInfo(config, account);
			account.username = creator.username || account.username;
			account.nickname = creator.nickname || account.nickname;
			const id = account.openId || creator.username;
			ids.push(id);
			await pb.upsertAccount('tiktok', id, {
				handle: creator.username,
				name: creator.nickname,
				// Whether this sign-in may send drafts: one made before flock
				// asked for video.upload may not, and the box says so.
				details: { fetchedAt: now, ...creator, canDraft: hasScope(grantedTikTokScope(account), 'video.upload'), error: '' },
				error: '',
				fetched_at: now
			});
			if (said) log(`tiktok ${name}: recovered`);
			creatorErrors.delete(keyOf(account));
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			if (message !== said) {
				log(`tiktok ${name} creator info failed: ${message.split('\n')[0]}`);
				creatorErrors.set(keyOf(account), message);
			}
			if (account.openId) {
				ids.push(account.openId);
				await pb.upsertAccount('tiktok', account.openId, { error: message.slice(0, 1900) }).catch(() => {});
			}
		}
	}
	await pb.pruneAccounts('tiktok', ids).catch(() => {});
}
