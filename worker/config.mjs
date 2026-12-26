// Worker configuration: where flock's PocketBase is, and the credentials each
// platform adapter authenticates with.
//
// Values come from worker/.worker-config.json (gitignored) or the matching
// environment variables, same convention as scripts/.pb-creds.json. The tokens
// are not something to fill in by hand — `pnpm worker:auth` (and its
// `--tiktok` / `--instagram` forms) write them back into the file after the
// consent flow, and the worker itself writes a rotated one back.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isSea } from 'node:sea';
import { ownsPublishing, parseRole } from './roles.mjs';
import { readAlertSettings, readSeen } from './alerts.mjs';
import {
	googleAccounts,
	facebookAccounts,
	facebookReady,
	instagramAccounts,
	instagramReady,
	rotatedTokenPatch,
	tiktokAccounts
} from './accounts.mjs';

/**
 * Where the config file lives. Beside this module when the worker runs from
 * the checkout; beside the program when it runs as the single-file executable
 * `pnpm build:worker` makes, where there is no module directory to speak of;
 * beside the bundle (`flock-worker.cjs`) when that runs under plain Node, as
 * in the NAS container, where a CommonJS bundle has no import.meta; or
 * wherever FLOCK_WORKER_CONFIG points.
 */
function configDir() {
	if (isSea()) return dirname(process.execPath);
	const url = import.meta.url;
	return url ? dirname(fileURLToPath(url)) : dirname(resolve(process.argv[1] ?? '.'));
}

/**
 * The config file in `dir`. A browser that downloads `.worker-config.json`
 * saves it without the leading dot — Chrome, Edge and Firefox all trim it —
 * and an executable fetched that way found no config and stopped. So beside
 * the executable, where a download lands, `worker-config.json` is read when
 * the dotted one is not there. Only there: in the checkout, only the dotted
 * name is gitignored.
 */
export function configFile(dir, { sea = isSea(), exists = existsSync } = {}) {
	const dotted = resolve(dir, '.worker-config.json');
	if (!sea || exists(dotted)) return dotted;
	const downloaded = resolve(dir, 'worker-config.json');
	return exists(downloaded) ? downloaded : dotted;
}

export const CONFIG_PATH = process.env.FLOCK_WORKER_CONFIG
	? resolve(process.env.FLOCK_WORKER_CONFIG)
	: configFile(configDir());

function readFile() {
	if (!existsSync(CONFIG_PATH)) return {};
	try {
		return JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
	} catch (err) {
		throw new Error(`${CONFIG_PATH} is not valid JSON: ${err.message}`);
	}
}

export function loadConfig() {
	const file = readFile();
	const google = file.google ?? {};
	const tiktok = file.tiktok ?? {};
	const instagram = file.instagram ?? {};
	return {
		// Trailing slashes would double up in every request path.
		pocketbaseUrl: (process.env.FLOCK_PB_URL || file.pocketbaseUrl || '').replace(/\/+$/, ''),
		// Which share of the work this worker does — see roles.mjs. `all`, the
		// default, is everything, which is what a setup without a NAS runs.
		role: parseRole(process.env.FLOCK_WORKER_ROLE || file.role),
		// One OAuth client (the Google Cloud project's), and `accounts` — one
		// entry per YouTube channel, each with the refresh token of the grant
		// that uploads to it. `pnpm worker:auth` adds to the list.
		google: {
			clientId: process.env.GOOGLE_CLIENT_ID || google.clientId || '',
			clientSecret: process.env.GOOGLE_CLIENT_SECRET || google.clientSecret || '',
			accounts: googleAccounts(google, process.env)
		},
		// TikTok's Login Kit issues each account a refresh token good for a
		// year that may be rotated on every refresh; the worker writes the new
		// one back onto that account's entry itself. `accounts` is one entry per
		// account; `pnpm worker:auth --tiktok` adds to it.
		tiktok: {
			clientKey: process.env.TIKTOK_CLIENT_KEY || tiktok.clientKey || '',
			clientSecret: process.env.TIKTOK_CLIENT_SECRET || tiktok.clientSecret || '',
			// Must be byte-identical to a redirect URI registered on the app.
			redirectUri: process.env.TIKTOK_REDIRECT_URI || tiktok.redirectUri || '',
			// Whether this worker answers sign-ins started on flock's page
			// (tiktoksignin.mjs): false, true, or "stats" to ask for the
			// Dashboard's reading scopes too — only once the app lists them.
			pageSignin: tiktok.pageSignin ?? false,
			accounts: tiktokAccounts(tiktok, process.env)
		},
		// Instagram through Facebook Login: the Meta app's own id and secret
		// (App settings, Basic), shared by every account, and `accounts` — one
		// entry per Instagram account, with the Facebook Page it is linked to
		// and that Page's token, which does not expire, so there is nothing to
		// renew. The consent flow adds to the list (accounts.mjs). `configId`
		// is the Facebook Login for Business configuration, when the app uses
		// one; without it the consent asks for the scopes directly.
		instagram: {
			appId: process.env.INSTAGRAM_APP_ID || instagram.appId || '',
			appSecret: process.env.INSTAGRAM_APP_SECRET || instagram.appSecret || '',
			configId: process.env.INSTAGRAM_CONFIG_ID || instagram.configId || '',
			redirectUri:
				process.env.INSTAGRAM_REDIRECT_URI || instagram.redirectUri || 'http://localhost:8766/instagram',
			apiVersion: instagram.apiVersion || 'v23.0',
			accounts: instagramAccounts(instagram, process.env)
		},
		// Facebook Pages for reels (facebook.mjs): the same Meta app and Graph
		// version as Instagram, and each Page's token. Until `pnpm worker:auth
		// --facebook` writes a list, the Instagram accounts' Pages are it.
		facebook: {
			apiVersion: file.facebook?.apiVersion || instagram.apiVersion || 'v23.0',
			accounts: facebookAccounts(file.facebook, instagram, process.env)
		},
		pollSeconds: Number(process.env.FLOCK_POLL_SECONDS || file.pollSeconds || 60),
		// The hold-and-fire platforms are checked on their own, tighter tick, so
		// a release lands within seconds of its slot rather than within a poll.
		slotSeconds: Number(process.env.FLOCK_SLOT_SECONDS || file.slotSeconds || 15),
		// How far ahead of its slot an Instagram reel is taken up to be
		// published. The upload itself happens hours before (igprep.mjs), so
		// this is only the hold before the publish call.
		instagramLeadSeconds: Number(
			process.env.FLOCK_INSTAGRAM_LEAD_SECONDS ?? file.instagramLeadSeconds ?? 60
		),
		// Scoring is answered on its own, much faster tick: a person is watching
		// the button spin, where nobody is watching an upload queue.
		scoreSeconds: Number(process.env.FLOCK_SCORE_SECONDS || file.scoreSeconds || 3),
		// The Upload step plays listed videos from a loopback server of the
		// worker's own, on this port; 0 turns it off. `previewUrl` is what the
		// page is told to use instead of http://127.0.0.1:<port> — for when
		// something like Tailscale Serve fronts the port.
		previewPort: Number(process.env.FLOCK_PREVIEW_PORT ?? file.previewPort ?? 8790),
		previewUrl: (process.env.FLOCK_PREVIEW_URL || file.previewUrl || '').replace(/\/+$/, ''),
		// Loopback unless a container needs its mapped port to reach the
		// server: 0.0.0.0 there, with previewUrl naming the address outside.
		previewHost: process.env.FLOCK_PREVIEW_HOST || file.previewHost || '127.0.0.1',
		vidiqKey: process.env.VIDIQ_API_KEY || file.vidiqKey || '',
		// The stats pass. One videos.list covers fifty videos for one unit, so the
		// interval alone sets the daily cost: 30s is 2,880 of the day's 10,000
		// units, which no longer pay for uploads (their own bucket of 100 a day).
		// 0 turns the pass off.
		statsSeconds: Number(process.env.FLOCK_STATS_SECONDS ?? file.statsSeconds ?? 30),
		statsVideos: Number(process.env.FLOCK_STATS_VIDEOS ?? file.statsVideos ?? 50),
		// The day's units, everything flock spends together, at which the
		// automatic reads stop until Google's reset (stats.mjs); a Refresh on
		// the Dashboard still reads up to the ceiling, and what is above it is
		// left for playlist adds, renames and Calendar edits. 0 is no limit.
		statsBudget: Number(process.env.FLOCK_STATS_BUDGET ?? file.statsBudget ?? 8000),
		statsCeiling: Number(process.env.FLOCK_STATS_CEILING ?? file.statsCeiling ?? 9000),
		// ffmpeg, for TikTok's cover image (tiktokcover.mjs); '' looks beside
		// this config, then on the PATH.
		ffmpegPath: process.env.FLOCK_FFMPEG || file.ffmpegPath || '',
		// The Instagram stats pass (igstats.mjs): every account's newest posts with
		// their views. Instagram's insights lag up to 48 hours, so there is no
		// point reading them often. 0 turns the pass off.
		igStatsSeconds: Number(process.env.FLOCK_IG_STATS_SECONDS ?? file.igStatsSeconds ?? 600),
		igStatsPosts: Number(process.env.FLOCK_IG_STATS_POSTS ?? file.igStatsPosts ?? 100),
		// The Facebook stats pass (fbstats.mjs): every Page's newest reels with
		// their views, likes and comments, at Instagram's pace. 0 turns it off.
		fbStatsSeconds: Number(process.env.FLOCK_FB_STATS_SECONDS ?? file.fbStatsSeconds ?? 600),
		fbStatsPosts: Number(process.env.FLOCK_FB_STATS_POSTS ?? file.fbStatsPosts ?? 100),
		// The TikTok stats pass (ttstats.mjs): every account's newest public
		// videos with their counters, and its follower count — only for an
		// account whose grant holds video.list / user.info.stats. 0 turns it off.
		ttStatsSeconds: Number(process.env.FLOCK_TT_STATS_SECONDS ?? file.ttStatsSeconds ?? 600),
		ttStatsPosts: Number(process.env.FLOCK_TT_STATS_POSTS ?? file.ttStatsPosts ?? 100),
		// The warning card of the worker with a tray icon (alerts.mjs): where and
		// how it shows, set in its settings window, and the warnings dismissed on
		// this PC. Per machine, like everything in this file.
		alerts: readAlertSettings(file.alerts),
		alertSeen: readSeen(file.alerts)
	};
}

/**
 * Merges a patch into one section of the file, leaving everything else as it
 * was — including keys the worker does not know about. Used for the tokens
 * the consent flows produce and the ones the worker rotates on its own.
 */
export function saveSection(section, patch) {
	const file = readFile();
	file[section] = { ...(file[section] ?? {}), ...patch };
	writeFileSync(CONFIG_PATH, JSON.stringify(file, null, 2) + '\n');
}

/**
 * Writes the YouTube channel list, and drops the single refresh token the
 * section held before there was a list, so it cannot be read back as a
 * second grant.
 */
export function saveGoogleAccounts(accounts) {
	saveSection('google', { accounts, refreshToken: undefined });
}

/**
 * Writes the Instagram account list, and drops the flat keys one account was
 * kept in before there was a list (and the Instagram Login ones before that),
 * so neither can be read back as a live account.
 */
export function saveInstagramAccounts(accounts) {
	saveSection('instagram', {
		accounts,
		pageId: undefined,
		pageName: undefined,
		pageAccessToken: undefined,
		igUserId: undefined,
		username: undefined,
		accessToken: undefined,
		tokenObtainedAt: undefined,
		tokenExpiresAt: undefined,
		userId: undefined
	});
}

/**
 * Writes the TikTok account list, and drops the flat keys one account was
 * kept in before there was a list, so they cannot be read back as a second
 * account.
 */
export function saveTikTokAccounts(accounts) {
	saveSection('tiktok', { accounts, refreshToken: undefined, openId: undefined, scope: undefined });
}

/** Records a refresh token TikTok rotated, on the entry it belongs to. */
export function saveTikTokToken(account, newToken) {
	const patch = rotatedTokenPatch(readFile().tiktok ?? {}, account, newToken);
	if (patch) saveSection('tiktok', patch);
}

/**
 * The online storage a trial reel goes through (storage.mjs), read from the
 * file each time it is needed, so setting it up needs no restart.
 */
export function loadStorage() {
	const s = readFile().storage ?? {};
	return {
		endpoint: String(s.endpoint ?? '').replace(/\/+$/, ''),
		region: s.region || 'auto',
		bucket: s.bucket || '',
		accessKeyId: s.accessKeyId || '',
		secretAccessKey: s.secretAccessKey || ''
	};
}

/** Whether the YouTube adapter has at least one channel to publish to. */
export function hasYouTube(config) {
	return config.google.accounts.length > 0;
}

/** Whether the TikTok adapter has what it needs to publish. */
export function hasTikTok(config) {
	const t = config.tiktok;
	return Boolean(t.clientKey && t.clientSecret && t.accounts.length > 0);
}

/** Whether the Instagram adapter has at least one account it can publish to. */
export function hasInstagram(config) {
	return config.instagram.accounts.some(instagramReady);
}

export function hasFacebook(config) {
	return config.facebook.accounts.some(facebookReady);
}

/** Writes the Facebook Page list; from then on it is Facebook's own, not the Instagram accounts' Pages. */
export function saveFacebookAccounts(accounts) {
	saveSection('facebook', { accounts });
}

/**
 * `needGoogle` is off for a dry run, which only reads PocketBase — being able
 * to check the queue before any credentials exist is most of the point of it.
 * TikTok and Instagram are never required here: each adapter is simply left
 * out until its credentials exist, and the loop says so.
 */
export function requireConfig({ needToken = true, needGoogle = true } = {}) {
	const config = loadConfig();
	// A PC worker beside a NAS one publishes nothing of its own, so it needs
	// no platform at all — only the PocketBase address.
	if (!ownsPublishing(config.role)) {
		needToken = false;
		needGoogle = false;
	}
	const missing = [];
	if (!config.pocketbaseUrl) missing.push('pocketbaseUrl');
	if (needGoogle && !config.google.clientId) missing.push('google.clientId');
	if (needGoogle && !config.google.clientSecret) missing.push('google.clientSecret');
	if (needToken && !hasYouTube(config)) missing.push('google.accounts');

	if (missing.length > 0) {
		// No file at all is how a copied executable fails: its config stayed
		// behind. A list of keys the default role wants would only mislead.
		if (!existsSync(CONFIG_PATH) && !process.env.FLOCK_PB_URL) {
			throw new Error(
				`No worker configuration: ${CONFIG_PATH} does not exist.\n` +
					'Put the .worker-config.json that belongs to this worker there, ' +
					'or copy .worker-config.example.json and fill it in.'
			);
		}
		const hint = missing.includes('google.accounts')
			? '\n\nTo connect a YouTube channel, run:  pnpm worker:auth'
			: '';
		throw new Error(
			`Missing worker configuration: ${missing.join(', ')}\n` +
				`Expected in ${CONFIG_PATH}\n` +
				`Copy worker/.worker-config.example.json and fill it in.${hint}`
		);
	}
	return config;
}
