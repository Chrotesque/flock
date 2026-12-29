#!/usr/bin/env node
// One-time consent for each platform, run as:
//
//   pnpm worker:auth                    Google, for a YouTube channel — each run
//                                       adds the channel picked in Google's
//                                       account chooser
//   pnpm worker:auth --tiktok           TikTok's Login Kit — each run adds the
//                                       account signed in at TikTok
//   pnpm worker:auth --tiktok --with-stats
//                                       the same, asking for video.list and
//                                       user.info.stats too (the Dashboard's
//                                       TikTok numbers) — only once the app's
//                                       TikTok registration lists them
//   pnpm worker:auth --instagram --token
//                                       Instagram, from a user token made in
//                                       the Graph API Explorer and pasted at
//                                       the prompt (or given after --token)
//   pnpm worker:auth --instagram        Instagram through the Facebook Login
//                                       for Business consent instead
//   pnpm worker:auth --facebook --token Facebook Pages for reels, the same two
//                                       ways (any Page, Instagram or not); until
//                                       it is run, Instagram's Pages are used
//   pnpm worker:auth --storage          the online storage (Cloudflare R2 or
//                                       any S3-compatible one) Instagram
//                                       fetches trial reels from; asks for the
//                                       keys and tests them before saving
//
// Each prints a consent URL, collects the code the platform redirects back
// with, and writes the resulting token into worker/.worker-config.json.
//
// For Instagram the Explorer is the usual route: Facebook Login for Business
// asks for Advanced Access on public_profile, which Meta ties to Business
// Verification, while the Explorer works for anyone with a role on the app
// and ends in the same Page token.
//
// Google's out-of-band flow is long gone, so a Desktop-app client with a
// localhost redirect is the supported route there — that client type does
// not need the port registering in the console, so a listener on any free
// port does. TikTok and Instagram both require the redirect URI to be
// registered on the app in advance and may refuse a localhost one, so for
// those the configured URI decides: a loopback address is listened on, and
// anything else is handled by pasting the address of the page the browser
// lands on — the code is in its query string whether or not the page loads.

import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import {
	loadConfig,
	requireConfig,
	saveGoogleAccounts,
	saveTikTokAccounts,
	saveInstagramAccounts,
	saveFacebookAccounts,
	saveSection,
	loadStorage,
	CONFIG_PATH
} from './config.mjs';
import { mergeAccounts, parseChoice } from './accounts.mjs';
import { TIKTOK_STATS_SCOPES, creatorInfo, hasScope, privacyLabel, tiktokScopes } from './tiktok.mjs';
import {
	DELETE_PERMISSION,
	INSTAGRAM_PERMISSIONS,
	INSTAGRAM_SCOPES,
	accountInfo,
	checkGrant,
	grantedPermissions,
	listPages
} from './instagram.mjs';
import { FACEBOOK_PERMISSIONS, FACEBOOK_SCOPES, checkFacebookGrant } from './facebook.mjs';
import { fetchOrExplain } from './net.mjs';
import { accessToken } from './google.mjs';
import { testStorage } from './storage.mjs';
import { TIKTOK_AUTH, TIKTOK_TOKEN } from './tiktoksignin.mjs';

const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';
const FACEBOOK_GRAPH = 'https://graph.facebook.com';

/**
 * Google: upload plus read-only by default, deliberately.
 *
 * `youtube.upload` is exactly what videos.insert needs and nothing more — it
 * cannot edit or delete anything on the channel. `youtube.readonly` is the
 * scope Google documents for reading the channel and its counters, and it can
 * change nothing; an upload-only grant has read them fine in practice, but that
 * is not the documented behaviour, so it is asked for. Adding a video to a
 * playlist needs `youtube`, which the consent screen describes as "see, edit,
 * and permanently delete your YouTube videos, ratings, comments and
 * captions". There is no narrower playlist scope, so that convenience is not
 * worth handing a publishing tool delete rights by default.
 *
 * Pass --with-playlists to opt into the broader grant.
 *
 * `yt-analytics.readonly` reads the channel's YouTube Analytics — how many
 * subscribers each video brought, and the channel's per day — for the
 * Dashboard's followers (worker/ytanalytics.mjs); read-only, it changes
 * nothing.
 */
const GOOGLE_DEFAULT = [
	'https://www.googleapis.com/auth/youtube.upload',
	'https://www.googleapis.com/auth/youtube.readonly',
	'https://www.googleapis.com/auth/yt-analytics.readonly'
];
const GOOGLE_WITH_PLAYLISTS = [...GOOGLE_DEFAULT, 'https://www.googleapis.com/auth/youtube'];

const argv = process.argv.slice(2);
const has = (flag) => argv.includes(flag);
const valueOf = (flag) => {
	const at = argv.indexOf(flag);
	return at >= 0 ? (argv[at + 1] ?? '') : '';
};

function reply(res, status, title, body) {
	res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
	res.end(
		'<!doctype html><meta charset="utf-8"><title>flock</title>' +
			'<body style="font:15px system-ui;padding:3rem;max-width:34rem;margin:auto">' +
			`<h1 style="font-size:1.2rem">${title}</h1><p>${body}</p></body>`
	);
}

/** { port, path } for http://localhost[:port]/path or 127.0.0.1, else null. */
function parseLoopback(uri) {
	if (!uri) return null;
	try {
		const url = new URL(uri);
		if (url.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(url.hostname)) return null;
		return { port: Number(url.port) || 80, path: url.pathname || '/' };
	} catch {
		return null;
	}
}

/**
 * Listens on a loopback address and resolves with the code the redirect
 * carries. Port 0 lets the OS pick one; `onReady` gets the port actually
 * bound, so the URL printed can name it.
 */
function listenForCode({ port, path, state, onReady }) {
	return new Promise((resolve, reject) => {
		const server = createServer((req, res) => {
			const url = new URL(req.url, 'http://localhost');
			if (url.pathname !== path) {
				reply(res, 404, 'Not here', 'Nothing at this path.');
				return;
			}

			const error = url.searchParams.get('error');
			if (error) {
				const why = url.searchParams.get('error_description') ?? '';
				reply(res, 400, 'Authorisation refused', `The platform said: ${error} ${why}`);
				server.close();
				reject(new Error(`Authorisation refused: ${error} ${why}`.trim()));
				return;
			}
			if (url.searchParams.get('state') !== state) {
				reply(res, 400, 'State mismatch', 'That did not come from this run. Start again.');
				server.close();
				reject(new Error('State mismatch — nothing was saved.'));
				return;
			}

			reply(res, 200, 'flock is authorised', 'Close this tab and go back to the terminal.');
			server.close();
			resolve(url.searchParams.get('code'));
		});

		server.on('error', reject);
		server.listen(port, '127.0.0.1', () => onReady(server.address().port));
	});
}

/**
 * Asks for the address of the page the browser landed on and pulls the code
 * out of it. A bare code pasted on its own is accepted too.
 */
async function askForCode(state) {
	const rl = createInterface({ input: stdin, output: stdout });
	try {
		for (;;) {
			const answer = (
				await rl.question('\nPaste the full address of the page you landed on (or just the code): ')
			).trim();
			if (!answer) continue;

			let code = answer;
			let got = null;
			try {
				const url = new URL(answer);
				const error = url.searchParams.get('error');
				if (error) {
					throw new Error(
						`Authorisation refused: ${error} ${url.searchParams.get('error_description') ?? ''}`.trim()
					);
				}
				code = url.searchParams.get('code') ?? '';
				got = url.searchParams.get('state');
			} catch (err) {
				if (String(err.message).startsWith('Authorisation refused')) throw err;
				// Not an address: treat the whole answer as the code.
			}

			if (!code) {
				console.log('There is no code in that. Try again.');
				continue;
			}
			if (got !== null && got !== state) throw new Error('State mismatch — nothing was saved.');
			return code;
		}
	} finally {
		rl.close();
	}
}

/**
 * Runs one consent: prints the URL, then collects the code however the
 * redirect URI allows. With no redirect URI configured (Google), a listener
 * on a free port stands in, and its address is what the token exchange must
 * repeat byte for byte.
 */
async function obtainCode({ buildUrl, redirectUri, state, intro }) {
	const loopback = parseLoopback(redirectUri);
	if (!redirectUri || loopback) {
		let resolvedUri = redirectUri;
		const code = await listenForCode({
			port: loopback?.port ?? 0,
			path: loopback?.path ?? '/',
			state,
			onReady: (port) => {
				if (!redirectUri) resolvedUri = `http://localhost:${port}`;
				console.log(intro);
				console.log('\nOpen this in a browser signed in to the account:\n');
				console.log(buildUrl(resolvedUri) + '\n');
				console.log('Waiting for the redirect...');
			}
		});
		return { code, redirectUri: resolvedUri };
	}

	console.log(intro);
	console.log('\nOpen this in a browser signed in to the account:\n');
	console.log(buildUrl(redirectUri) + '\n');
	console.log(`It will send the browser to ${redirectUri}. That page need not load —`);
	console.log('the code is in the address bar either way.');
	const code = await askForCode(state);
	return { code, redirectUri };
}

async function google(config) {
	const withPlaylists = has('--with-playlists');
	const scopes = withPlaylists ? GOOGLE_WITH_PLAYLISTS : GOOGLE_DEFAULT;
	const state = randomBytes(16).toString('hex');

	const flow = await obtainCode({
		redirectUri: '',
		state,
		intro: withPlaylists
			? '\nRequesting upload + read-only + Analytics + full account access (needed for "Add to playlist").'
			: '\nRequesting upload, read-only and Analytics access. Re-run with --with-playlists if you\n' +
				'want the "Add to playlist" option to work; it needs far broader permission.',
		buildUrl: (redirectUri) => {
			const auth = new URL(GOOGLE_AUTH);
			auth.searchParams.set('client_id', config.google.clientId);
			auth.searchParams.set('redirect_uri', redirectUri);
			auth.searchParams.set('response_type', 'code');
			auth.searchParams.set('scope', scopes.join(' '));
			// offline + consent together are what guarantee a refresh token comes
			// back at all. Without prompt=consent a repeat authorisation returns
			// none, leaving the worker an access token that dies within the hour.
			auth.searchParams.set('access_type', 'offline');
			auth.searchParams.set('prompt', 'consent');
			auth.searchParams.set('state', state);
			return auth.toString();
		}
	});

	const res = await fetch(GOOGLE_TOKEN, {
		method: 'POST',
		headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({
			code: flow.code,
			client_id: config.google.clientId,
			client_secret: config.google.clientSecret,
			redirect_uri: flow.redirectUri,
			grant_type: 'authorization_code'
		})
	});

	const text = await res.text();
	if (!res.ok) throw new Error(`Token exchange failed (${res.status}): ${text}`);

	const body = JSON.parse(text);
	if (!body.refresh_token) {
		throw new Error(
			'Google returned no refresh token.\n' +
				'That happens when this client was already authorised. Revoke flock at\n' +
				'https://myaccount.google.com/permissions and run this again.'
		);
	}

	// Whose channel this grant uploads to — the one picked in Google's chooser.
	const channel = await channelOf(body.access_token);
	const added = {
		channelId: channel.id,
		title: channel.title,
		handle: channel.handle,
		refreshToken: body.refresh_token,
		scope: body.scope ?? scopes.join(' ')
	};

	// A grant from before the list does not say whose it is; ask, so the list
	// written below names every channel and a repeat of the same channel
	// replaces its old grant instead of sitting beside it.
	const existing = [];
	for (const account of config.google.accounts) {
		if (account.channelId) {
			existing.push(account);
			continue;
		}
		try {
			const token = await accessToken({ ...config.google, refreshToken: account.refreshToken });
			const known = await channelOf(token);
			existing.push({ ...account, channelId: known.id, title: known.title, handle: known.handle });
		} catch (err) {
			console.log(
				`\nAn earlier Google grant could not be read (${String(err.message).split('\n')[0]}).\n` +
					'It is kept as it is; if it stays unreadable, connect its channel again.'
			);
			existing.push(account);
		}
	}

	const accounts = mergeAccounts(existing, [added], (account) => account.channelId);
	saveGoogleAccounts(accounts);

	const named = accounts.filter((account) => account.channelId);
	console.log(
		`\nSaved to ${CONFIG_PATH} — ${named.length} YouTube channel${named.length === 1 ? '' : 's'} connected:`
	);
	for (const account of named) {
		const mark = account.channelId === added.channelId ? '  (this one)' : '';
		console.log(`  ${account.title}${account.handle ? ` (${account.handle})` : ''}${mark}`);
	}
	console.log(
		'\nChoose which brand uploads to which channel in Settings → Brands once the worker\n' +
			'has run (it lists the channels there). Check it with:  pnpm worker:youtube\n'
	);
}

/** The channel an access token uploads to. */
async function channelOf(token) {
	const res = await fetchOrExplain('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', {
		headers: { Authorization: `Bearer ${token}` }
	});
	const text = await res.text();
	if (!res.ok) throw new Error(`Could not read the channel (${res.status}): ${text.slice(0, 300)}`);
	const item = JSON.parse(text)?.items?.[0];
	if (!item) {
		throw new Error(
			'That Google account has no YouTube channel. Run this again and pick the channel itself\n' +
				'(or its brand account) when Google asks which account to use.'
		);
	}
	return {
		id: String(item.id),
		title: item.snippet?.title ?? '',
		handle: item.snippet?.customUrl ?? ''
	};
}

async function tiktok(config) {
	const t = config.tiktok;
	const missing = ['clientKey', 'clientSecret', 'redirectUri'].filter((key) => !t[key]);
	if (missing.length > 0) {
		throw new Error(
			`Missing tiktok.${missing.join(', tiktok.')} in ${CONFIG_PATH}.\n` +
				'The client key and secret are on the app at developers.tiktok.com; the redirect URI\n' +
				'must be one registered there under Login Kit, character for character.'
		);
	}

	// The Dashboard's numbers are opt-in: an app whose registration does not
	// list these scopes cannot grant them, so asking by default could fail
	// every sign-in.
	const withStats = has('--with-stats');
	const scopes = tiktokScopes(withStats);
	const state = randomBytes(16).toString('hex');
	// PKCE, which TikTok requires of desktop apps and accepts from web ones.
	// Their challenge is the SHA-256 of the verifier as hex, not base64url.
	const pkce = !has('--no-pkce');
	const verifier = randomBytes(48).toString('base64url');
	const challenge = createHash('sha256').update(verifier).digest('hex');

	const flow = await obtainCode({
		redirectUri: t.redirectUri,
		state,
		intro:
			`\nRequesting TikTok scopes: ${scopes.join(', ')}` +
			(withStats
				? "\n(video.list and user.info.stats read the account's public videos with their counters and its\n" +
					'follower count, for the Dashboard. The app on developers.tiktok.com must list them.)'
				: "\nAdd --with-stats to have the Dashboard read the account's TikTok videos and followers too."),
		buildUrl: (redirectUri) => {
			const auth = new URL(TIKTOK_AUTH);
			auth.searchParams.set('client_key', t.clientKey);
			auth.searchParams.set('scope', scopes.join(','));
			auth.searchParams.set('response_type', 'code');
			auth.searchParams.set('redirect_uri', redirectUri);
			auth.searchParams.set('state', state);
			if (pkce) {
				auth.searchParams.set('code_challenge', challenge);
				auth.searchParams.set('code_challenge_method', 'S256');
			}
			return auth.toString();
		}
	});

	const res = await fetchOrExplain(TIKTOK_TOKEN, {
		method: 'POST',
		headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({
			client_key: t.clientKey,
			client_secret: t.clientSecret,
			code: flow.code,
			grant_type: 'authorization_code',
			redirect_uri: flow.redirectUri,
			...(pkce ? { code_verifier: verifier } : {})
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
		throw new Error(
			`TikTok token exchange failed (${body.error || res.status}): ${body.error_description || text}` +
				(pkce ? '\n\nIf TikTok objects to the code_verifier or code_challenge, re-run with --no-pkce.' : '')
		);
	}
	if (!body.refresh_token) throw new Error('TikTok returned no refresh token.');

	if (!body.open_id) throw new Error('TikTok returned no open id for the account.');

	// The account just signed in, named by its open id, added to the list —
	// or replacing its own older entry when it was connected before.
	const added = {
		openId: body.open_id,
		username: '',
		nickname: '',
		refreshToken: body.refresh_token,
		scope: body.scope ?? ''
	};
	if (!hasScope(body.scope, 'video.publish')) {
		console.log('\nWARNING: video.publish was not granted — posting will fail until it is.');
	}
	const missingStats = TIKTOK_STATS_SCOPES.filter((name) => !hasScope(body.scope, name));
	if (withStats && missingStats.length > 0) {
		console.log(
			`\nWARNING: TikTok did not grant ${missingStats.join(' and ')}, so the Dashboard reads no TikTok ` +
				`${missingStats.includes('video.list') ? 'videos' : 'followers'} for this account.\n` +
				'The app on developers.tiktok.com has to list them first.'
		);
	} else if (missingStats.length === 0) {
		console.log("\nThe Dashboard will read this account's public videos, their counters and its follower count.");
	}
	try {
		const creator = await creatorInfo(config, added);
		added.username = creator.username;
		added.nickname = creator.nickname;
		const audiences = creator.privacyOptions.map(privacyLabel).join(', ') || 'none reported';
		console.log(
			`\nSigned in as ${creator.nickname} (@${creator.username}); audiences offered: ${audiences}` +
				(creator.maxDurationSeconds ? `; videos up to ${creator.maxDurationSeconds}s` : '')
		);
	} catch (err) {
		console.log(`\nSigned in, but reading the creator failed: ${err.message}`);
	}

	const accounts = mergeAccounts(config.tiktok.accounts, [added], (account) => account.openId);
	saveTikTokAccounts(accounts);
	console.log(
		`\nSaved to ${CONFIG_PATH} — ${accounts.length} TikTok account${accounts.length === 1 ? '' : 's'} connected:`
	);
	for (const account of accounts) {
		const who = account.username ? `@${account.username}` : `open id ${account.openId}`;
		console.log(`  ${who}${account.openId === added.openId ? '  (this one)' : ''}`);
	}
	console.log(
		'\nTo add another account, sign out of TikTok in that browser (or switch accounts) and run\n' +
			'this again. Choose which brand posts as which account in Settings → Brands once the\n' +
			'worker has run. Check them with:  pnpm worker:tiktok\n'
	);
}

/** One Graph call during the consent, with its error spelled out. */
async function graphGet(url, what) {
	const res = await fetchOrExplain(url);
	const text = await res.text();
	let body = {};
	try {
		body = JSON.parse(text);
	} catch {
		// Reported below as the raw text.
	}
	if (!res.ok || body.error) {
		throw new Error(`${what} failed (${res.status}): ${body.error?.message || text.slice(0, 300)}`);
	}
	return body;
}

/** A user token good for sixty days, from a short-lived one. Needs the app secret. */
async function longLivedUserToken(ig, short) {
	const url = new URL(`${FACEBOOK_GRAPH}/${ig.apiVersion}/oauth/access_token`);
	url.searchParams.set('grant_type', 'fb_exchange_token');
	url.searchParams.set('client_id', ig.appId);
	url.searchParams.set('client_secret', ig.appSecret);
	url.searchParams.set('fb_exchange_token', short);
	const body = await graphGet(url, 'Long-lived token exchange');
	return body.access_token;
}

/**
 * Walks through making a user token in the Graph API Explorer and asks for it.
 * Asked for rather than taken from the command line, so the token stays out
 * of the shell's history.
 */
async function askForExplorerToken(permissions = INSTAGRAM_PERMISSIONS, what = 'the Page and the Instagram account') {
	const listed = permissions === INSTAGRAM_PERMISSIONS ? [...permissions, DELETE_PERMISSION] : permissions;
	const width = Math.max(...listed.map((p) => p.name.length));
	console.log('\nMake a user token in the Graph API Explorer:\n');
	console.log('  1. Open https://developers.facebook.com/tools/explorer');
	console.log('  2. On the right, set "Meta App" to your app and choose "User Token".');
	console.log('  3. Under "Permissions", add each of these:\n');
	for (const p of listed) {
		console.log(`       ${p.name.padEnd(width)}  ${p.use}${p.required ? '' : ' (optional)'}`);
	}
	console.log(`\n  4. Click "Generate Access Token" and allow ${what}.`);
	console.log('  5. Copy the token from the "Access Token" field and paste it here.');
	if (permissions === INSTAGRAM_PERMISSIONS) {
		console.log('\n  If instagram_content_publish is not in the list, the app lacks the Instagram');
		console.log('  product set up for Facebook login.');
	}

	const rl = createInterface({ input: stdin, output: stdout });
	try {
		for (;;) {
			const answer = (await rl.question('\nToken: ')).trim();
			if (answer) return answer;
		}
	} finally {
		rl.close();
	}
}

/**
 * Stops before anything is saved when the token lacks a permission flock
 * cannot post without, and says what an optional one's absence will cost.
 * A failed check is reported and passed: Instagram's own answers later name
 * any missing permission too.
 */
async function checkInstagramGrant(ig, userToken, fromExplorer, check = checkGrant) {
	let grant;
	try {
		grant = check(await grantedPermissions(ig.apiVersion, userToken));
	} catch (err) {
		console.log(`Could not read which permissions were granted: ${err.message}`);
		return;
	}
	for (const p of grant.optional) console.log(`Not granted: ${p.name} — ${p.without}.`);
	if (grant.missing.length > 0) {
		throw new Error(
			`The token lacks ${grant.missing.map((p) => p.name).join(', ')}, which flock cannot post without. ` +
				'Nothing was saved.\n' +
				(fromExplorer
					? 'Generate a new token in the Graph API Explorer with them added, and run this again.'
					: 'Run this again and leave them ticked on the consent screen.')
		);
	}
}

/**
 * Picks the Pages whose Instagram accounts flock may post to, asking when
 * there is a choice: one answer can take several ("1,2") or all of them. The
 * ones already connected are marked, since running this again is also how a
 * token is refreshed.
 */
async function choosePages(ig, pages) {
	const linked = pages.filter((page) => page.igUserId);
	if (linked.length === 0) {
		const names = pages.map((p) => `"${p.name}"`).join(', ') || 'none';
		throw new Error(
			`None of the Pages granted has an Instagram account linked (Pages: ${names}).\n` +
				'Link the Instagram account to a Facebook Page (Instagram app: Settings, Accounts Center,\n' +
				'or the Page\'s settings, Linked accounts), make sure that Page was ticked on the consent\n' +
				'screen, and run this again.'
		);
	}
	if (linked.length === 1) return linked;

	const known = new Set(ig.accounts.map((a) => a.igUserId));
	console.log('\nThese Pages have an Instagram account:');
	linked.forEach((p, i) =>
		console.log(`  ${i + 1}. ${p.name}  ->  @${p.username}${known.has(p.igUserId) ? '   (connected)' : ''}`)
	);
	const rl = createInterface({ input: stdin, output: stdout });
	try {
		for (;;) {
			const picked = parseChoice(
				await rl.question('Which should flock post to? Numbers separated by commas, or "all": '),
				linked.length
			);
			if (picked) return picked.map((i) => linked[i]);
		}
	} finally {
		rl.close();
	}
}

/**
 * Instagram through Facebook Login. A user token — made in the Graph API
 * Explorer with `--token`, or from the Facebook Login for Business consent
 * without it — is swapped for a sixty-day one; the Page tokens taken from
 * that do not expire, and they are the only tokens kept, one per account
 * chosen. Accounts are added to the list (or refreshed), never dropped: one
 * Facebook login can connect several Instagram accounts at once.
 */
/**
 * A sixty-day user token for the Meta app, from the Graph API Explorer with
 * `--token` or from the Facebook Login consent without it: what the Instagram
 * and the Facebook setups both start from. `scopes` and `permissions` are
 * what each asks for.
 */
async function metaUserToken(ig, { fromExplorer, given, scopes, permissions, what }) {
	const missing = ['appId', 'appSecret'].filter((key) => !ig[key]);
	if (missing.length > 0) {
		throw new Error(
			`Missing instagram.${missing.join(', instagram.')} in ${CONFIG_PATH}.\n` +
				"These are the Meta app's own App ID and App secret (App settings, Basic)."
		);
	}

	if (fromExplorer) {
		// A value after --token is taken as it is; the next flag is not a token.
		const pasted = given && !given.startsWith('--') ? given : await askForExplorerToken(permissions, what);
		return longLivedUserToken(ig, pasted);
	}
	const state = randomBytes(16).toString('hex');
	const flow = await obtainCode({
		redirectUri: ig.redirectUri,
		state,
		intro: ig.configId
			? `\nRequesting the permissions in Facebook Login configuration ${ig.configId}`
			: `\nRequesting: ${scopes.join(', ')}`,
		buildUrl: (redirectUri) => {
			const auth = new URL(`https://www.facebook.com/${ig.apiVersion}/dialog/oauth`);
			auth.searchParams.set('client_id', ig.appId);
			auth.searchParams.set('redirect_uri', redirectUri);
			auth.searchParams.set('state', state);
			auth.searchParams.set('response_type', 'code');
			if (ig.configId) auth.searchParams.set('config_id', ig.configId);
			else auth.searchParams.set('scope', scopes.join(','));
			return auth.toString();
		}
	});

	const exchange = new URL(`${FACEBOOK_GRAPH}/${ig.apiVersion}/oauth/access_token`);
	exchange.searchParams.set('client_id', ig.appId);
	exchange.searchParams.set('client_secret', ig.appSecret);
	exchange.searchParams.set('redirect_uri', flow.redirectUri);
	exchange.searchParams.set('code', flow.code);
	const short = (await graphGet(exchange, 'Code exchange')).access_token;
	return longLivedUserToken(ig, short);
}

async function instagram(config) {
	const ig = config.instagram;
	const fromExplorer = has('--token');
	const userToken = await metaUserToken(ig, {
		fromExplorer,
		given: valueOf('--token'),
		scopes: INSTAGRAM_SCOPES,
		permissions: INSTAGRAM_PERMISSIONS,
		what: 'the Page and the Instagram account'
	});

	await checkInstagramGrant(ig, userToken, fromExplorer);
	const pages = await choosePages(ig, await listPages(ig.apiVersion, userToken));
	const tokenless = pages.filter((page) => !page.accessToken);
	if (tokenless.length > 0) {
		throw new Error(
			`Facebook returned no token for ${tokenless.map((p) => `"${p.name}"`).join(', ')}; ` +
				'does this Facebook account manage those Pages? Nothing was saved.'
		);
	}

	const chosen = pages.map((page) => ({
		igUserId: page.igUserId,
		username: page.username,
		pageId: page.id,
		pageName: page.name,
		pageAccessToken: page.accessToken
	}));
	const accounts = mergeAccounts(ig.accounts, chosen, (a) => a.igUserId);
	saveInstagramAccounts(accounts);
	console.log(
		`\nSaved to ${CONFIG_PATH} — ${accounts.length} Instagram account` +
			`${accounts.length === 1 ? '' : 's'} connected (Page tokens do not expire):`
	);

	for (const account of accounts) {
		const fresh = chosen.some((c) => c.igUserId === account.igUserId);
		try {
			const info = await accountInfo({ ...account, apiVersion: ig.apiVersion });
			console.log(
				`  @${info.username} through the Page "${account.pageName}"` +
					(info.quotaTotal ? ` — ${info.quotaUsed} of ${info.quotaTotal} posts used in 24 hours` : '') +
					(fresh ? '' : '   (kept from before)')
			);
		} catch (err) {
			console.log(`  @${account.username}: saved, but reading the account failed: ${err.message.split('\n')[0]}`);
		}
	}
	console.log(
		'\nChoose which brand posts as which account in Settings → Brands once the worker has\n' +
			'run (it lists the accounts there). Check the queue with:  pnpm worker:dry\n'
	);
}

/**
 * Picks the Pages reels may go to, any Page the token can act for, asking
 * when there is a choice; the ones already connected are marked, since
 * running this again is also how a token is refreshed.
 */
async function chooseFacebookPages(known, pages) {
	if (pages.length === 0) {
		throw new Error(
			'The token can act for no Facebook Page. Make sure the Pages were ticked when the token was made, and run this again.'
		);
	}
	if (pages.length === 1) return pages;
	const connected = new Set(known.map((p) => p.pageId));
	console.log('\nThese Pages can be posted to:');
	pages.forEach((p, i) => console.log(`  ${i + 1}. ${p.name}${connected.has(p.id) ? '   (connected)' : ''}`));
	const rl = createInterface({ input: stdin, output: stdout });
	try {
		for (;;) {
			const picked = parseChoice(
				await rl.question('Which should flock post reels to? Numbers separated by commas, or "all": '),
				pages.length
			);
			if (picked) return picked.map((i) => pages[i]);
		}
	} finally {
		rl.close();
	}
}

/**
 * Facebook Pages for reels: the same Meta app and user token as Instagram,
 * then any Page, with or without an Instagram account. The Page tokens are
 * the only tokens kept; Pages are added or refreshed, never dropped, and the
 * first run keeps the Instagram accounts' Pages flock was already posting to.
 */
async function facebook(config) {
	const ig = config.instagram;
	const fromExplorer = has('--token');
	const userToken = await metaUserToken(ig, {
		fromExplorer,
		given: valueOf('--token'),
		scopes: FACEBOOK_SCOPES,
		permissions: FACEBOOK_PERMISSIONS,
		what: 'the Pages reels should go to'
	});
	await checkInstagramGrant(ig, userToken, fromExplorer, checkFacebookGrant);

	const pages = await chooseFacebookPages(config.facebook.accounts, await listPages(ig.apiVersion, userToken));
	const tokenless = pages.filter((page) => !page.accessToken);
	if (tokenless.length > 0) {
		throw new Error(
			`Facebook returned no token for ${tokenless.map((p) => `"${p.name}"`).join(', ')}; ` +
				'does this Facebook account manage those Pages? Nothing was saved.'
		);
	}
	const chosen = pages.map((page) => ({ pageId: page.id, pageName: page.name, pageAccessToken: page.accessToken }));
	const accounts = mergeAccounts(config.facebook.accounts, chosen, (a) => a.pageId);
	saveFacebookAccounts(accounts);
	console.log(
		`\nSaved to ${CONFIG_PATH}: ${accounts.length} Facebook Page${accounts.length === 1 ? '' : 's'} for reels ` +
			'(Page tokens do not expire):'
	);
	for (const page of accounts) {
		console.log(`  ${page.pageName}${chosen.some((c) => c.pageId === page.pageId) ? '' : '   (kept from before)'}`);
	}
	console.log('\nChoose which brand posts to which Page in Settings, Brands once the worker has run.\n');
}

/**
 * The online storage: asks for its address, bucket and keys, tries them out
 * (storage.mjs `testStorage`) and saves them only when everything worked. An
 * empty answer keeps what is saved. The keys are asked for rather than taken
 * from the command line, so they stay out of the shell's history.
 */
async function storage() {
	const saved = loadStorage();
	console.log('\nThe online storage Instagram fetches trial reels from: a private bucket and a key');
	console.log('that may read and write objects in that bucket only. Enter keeps what is in brackets.\n');
	const rl = createInterface({ input: stdin, output: stdout });
	const next = { ...saved };
	try {
		const ask = async (key, label, shown) => {
			for (;;) {
				const answer = (await rl.question(`${label}${saved[key] ? ` [${shown}]` : ''}: `)).trim();
				if (answer) next[key] = answer;
				if (next[key]) return;
			}
		};
		await ask('endpoint', 'Endpoint (https://....r2.cloudflarestorage.com)', saved.endpoint);
		await ask('bucket', 'Bucket name', saved.bucket);
		await ask('accessKeyId', 'Access Key ID', 'saved');
		await ask('secretAccessKey', 'Secret Access Key', 'saved');
	} finally {
		rl.close();
	}
	// Cloudflare shows the address with the bucket behind it in some places.
	let endpoint;
	try {
		endpoint = new URL(next.endpoint);
	} catch {
		throw new Error(`"${next.endpoint}" is not an address. Nothing was saved.`);
	}
	if (endpoint.protocol !== 'https:') throw new Error('The endpoint has to start with https://. Nothing was saved.');
	next.endpoint = endpoint.origin;
	console.log('\nTesting: put a small file up, fetch it through a link, list it, delete it ...');
	try {
		await testStorage(next);
	} catch (err) {
		throw new Error(`${err.message}. Nothing was saved.`);
	}
	saveSection('storage', next);
	console.log(`\nIt works. Saved to ${CONFIG_PATH}\nThe worker reads it by itself; no restart needed.\n`);
}

async function run() {
	if (has('--storage')) return storage();
	if (has('--tiktok')) return tiktok(loadConfig());
	if (has('--facebook')) return facebook(loadConfig());
	if (has('--instagram')) return instagram(loadConfig());
	return google(requireConfig({ needToken: false }));
}

// exitCode rather than process.exit(): on Windows, Node 24 aborts with a libuv
// assertion when exit() lands while fetch's sockets are still closing.
run().catch((err) => {
	console.error(`\n${err instanceof Error ? err.message : err}\n`);
	process.exitCode = 1;
});
