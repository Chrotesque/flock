// Which of a post's comments are the posting account's own, so flock can
// count only other people's (src/lib/owncomments.ts takes them out).
//
// The platforms' comment counts include the account's own replies. YouTube
// and Instagram also say who wrote a comment — Instagram only of the account
// itself, which is all that is asked here; Facebook needs a permission flock
// does not ask for, and TikTok gives an app like this nothing but the count.
//
// A post's comments are read only when its count moved (or has never been
// looked into), newest posts first and a few a minute. What is kept, in the
// row's `own_comments`, is when each own comment was written — never a text
// or anyone else's name:
//   { for: the count it was read at, at, listed, tries, times: [iso, ...] }

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { CONFIG_PATH } from './config.mjs';
import { instagramReady } from './accounts.mjs';
import { explain, graph, GraphError } from './instagram.mjs';
import { fetchOrExplain } from './net.mjs';
import { charge, statsMayRead, unitsToday } from './quota.mjs';
import { youtubeAccount, youtubeToken } from './youtube.mjs';

const YOUTUBE = 'https://www.googleapis.com/youtube/v3';
const TIMEOUT_MS = 15_000;
/** Posts looked into per pass: the first catch-up is spread out. */
const PER_PASS = { youtube: 10, instagram: 20 };
const MAX_PAGES = 5;
const MAX_REPLY_THREADS = 20;
/** A count can be ahead of the list: asked again after these, then left. */
const RETRY_MS = [5 * 60_000, 3_600_000, 6 * 3_600_000];
/** YouTube's counters flicker (5, 4, 5): a lower count is looked into only after this. */
const LOWER_MS = 30 * 60_000;
/** An account that refused is left alone this long. */
const REST_MS = 3_600_000;

/**
 * Reading comments needs the youtube.force-ssl scope, which flock's channel
 * grants do not hold; an API key of the same Cloud project reads public
 * videos' comments instead. It sits in this file beside the worker's config.
 */
export const API_KEY_FILE = 'youtube-api.key';

function apiKey() {
	try {
		return readFileSync(join(dirname(CONFIG_PATH), API_KEY_FILE), 'utf8').trim();
	} catch {
		return '';
	}
}

const time = (value) => Date.parse(String(value ?? '').replace(' ', 'T'));

/** Whether a row's comments are to be read: never read, its count moved, or the list was short of the count. */
export function needsLook(row, now = Date.now()) {
	const count = Number(row.comments);
	if (!(count > 0)) return false;
	const own = row.own_comments;
	if (!own || typeof own !== 'object' || !Array.isArray(own.times)) return true;
	const since = now - (time(own.at) || 0);
	if (count > own.for) return true;
	if (count < own.for) return since > LOWER_MS;
	const wait = RETRY_MS[own.tries ?? 0];
	return own.listed < count && wait !== undefined && since > wait;
}

/**
 * What is kept of a look. `comments` are all that were listed ({ at, author }).
 * The row's count is as of `fetched_at`: an own comment written later is not
 * in it yet, and is found when the count moves.
 */
export function ownEntry(row, comments, ownId, now = Date.now()) {
	const count = Number(row.comments);
	const known = time(row.fetched_at);
	const before = row.own_comments;
	const again = before && typeof before === 'object' && before.for === count;
	return {
		for: count,
		at: new Date(now).toISOString(),
		listed: comments.length,
		tries: again ? (before.tries ?? 0) + 1 : 0,
		times: comments
			.filter((c) => c.author === ownId && Number.isFinite(time(c.at)) && !(time(c.at) > known))
			.map((c) => new Date(time(c.at)).toISOString())
			.sort()
	};
}

class CommentsError extends Error {
	constructor(message, post) {
		super(message);
		/** The post's own doing (comments off, gone), not the account's. */
		this.post = post;
	}
}

/**
 * A video's comments, replies included, each { at, author }, newest threads
 * first. One unit per 100 threads, one more for a thread whose replies
 * YouTube did not send in full.
 */
export async function youtubeComments(config, channelId, videoId) {
	const key = apiKey();
	const headers = key ? {} : { Authorization: `Bearer ${await youtubeToken(config, await youtubeAccount(config, channelId))}` };
	const call = async (path) => {
		const url = `${YOUTUBE}${path}${key ? `&key=${encodeURIComponent(key)}` : ''}`;
		const res = await fetchOrExplain(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
		charge('stats', 1);
		if (res.ok) return res.json();
		const reason = (await res.json().catch(() => null))?.error?.errors?.[0]?.reason ?? '';
		throw new CommentsError(
			`YouTube ${path.split('?')[0]} -> ${res.status}${reason ? ` ${reason}` : ''}${key ? '' : ` (no ${API_KEY_FILE} beside the config)`}`,
			reason === 'commentsDisabled' || reason === 'videoNotFound'
		);
	};
	const comments = new Map();
	const add = (c) => {
		if (c?.id && c.snippet) comments.set(c.id, { at: c.snippet.publishedAt ?? '', author: c.snippet.authorChannelId?.value ?? '' });
	};
	const paged = async (path, each) => {
		let token = '';
		for (let page = 0; page < MAX_PAGES; page++) {
			const res = await call(`${path}${token ? `&pageToken=${encodeURIComponent(token)}` : ''}`);
			for (const item of res.items ?? []) each(item);
			token = res.nextPageToken ?? '';
			if (!token) return;
		}
	};
	const short = [];
	await paged(
		`/commentThreads?part=snippet,replies&videoId=${encodeURIComponent(videoId)}&maxResults=100&order=time&textFormat=plainText`,
		(thread) => {
			add(thread.snippet?.topLevelComment);
			const inline = thread.replies?.comments ?? [];
			for (const reply of inline) add(reply);
			if ((thread.snippet?.totalReplyCount ?? 0) > inline.length) short.push(thread.id);
		}
	);
	for (const id of short.slice(0, MAX_REPLY_THREADS)) {
		await paged(`/comments?part=snippet&parentId=${encodeURIComponent(id)}&maxResults=100&textFormat=plainText`, add);
	}
	return [...comments.values()];
}

/** A post's comments, replies included, each { at, author }: Instagram names the author only of the account's own. */
export async function instagramComments(config, igUserId, mediaId) {
	const entry = config.instagram.accounts.find((a) => String(a.igUserId) === String(igUserId) && instagramReady(a));
	if (!entry) throw new CommentsError('this Instagram account is not connected', false);
	const ig = { ...entry, apiVersion: config.instagram.apiVersion };
	const out = [];
	const add = (c) => out.push({ at: c.timestamp ?? '', author: String(c.user?.id ?? '') });
	let after = '';
	try {
		for (let page = 0; page < MAX_PAGES; page++) {
			const res = await graph(ig, `/${mediaId}/comments`, {
				params: { fields: 'id,timestamp,user,replies.limit(50){id,timestamp,user}', limit: '50', after }
			});
			for (const comment of res.data ?? []) {
				add(comment);
				for (const reply of comment.replies?.data ?? []) add(reply);
			}
			after = res.paging?.next ? (res.paging.cursors?.after ?? '') : '';
			if (!after) break;
		}
	} catch (err) {
		// 100: the post is gone, or not to be read.
		throw new CommentsError(explain(err).message, err instanceof GraphError && err.code === 100);
	}
	return out;
}

const SOURCES = {
	youtube: {
		// Background work, so it stops with the automatic reads.
		ready: (config) =>
			config.google.accounts.length > 0 &&
			statsMayRead({ units: unitsToday(), budget: config.statsBudget, ceiling: config.statsCeiling }) === 'read',
		collection: 'video_stats',
		filter: "comments > 0 && privacy = 'public'",
		fields: 'id,video_id,comments,fetched_at,own_comments,data.snippet.channelId',
		post: (row) => ({ id: row.video_id, account: row.data?.snippet?.channelId ?? '' }),
		read: youtubeComments
	},
	instagram: {
		ready: (config) => config.instagram.accounts.some(instagramReady),
		collection: 'post_stats',
		filter: "comments > 0 && platform = 'instagram'",
		fields: 'id,post_id,account,comments,fetched_at,own_comments',
		post: (row) => ({ id: row.post_id, account: row.account }),
		read: instagramComments
	}
};

let off = false;
const resting = new Map();
const said = new Map();

/** One look at every post whose comments are due. Returns how many were read, by platform. */
export async function ownCommentsPass({ pb, config, log, sources = SOURCES }) {
	const done = {};
	for (const [platform, source] of Object.entries(sources)) {
		if (off || !source.ready(config)) continue;
		const rows = (await pb.listCommented(source.collection, source.filter, source.fields)).filter((row) => needsLook(row));
		let left = PER_PASS[platform];
		for (const row of rows) {
			const post = source.post(row);
			const key = `${platform}:${post.account}`;
			if (!post.id || !post.account || (resting.get(key) ?? 0) > Date.now()) continue;
			if (left-- <= 0 || !source.ready(config)) break;
			let comments;
			try {
				comments = await source.read(config, post.account, post.id);
				if (said.has(key)) log(`own comments (${platform}): read again`);
				said.delete(key);
			} catch (err) {
				if (!err.post) {
					const why = String(err?.message ?? err).split('\n')[0];
					if (said.get(key) !== why) log(`own comments (${platform}) not read, so they still count: ${why}`);
					said.set(key, why);
					resting.set(key, Date.now() + REST_MS);
					continue;
				}
				// Comments off or the post gone: what was known stays.
				const times = row.own_comments?.times;
				comments = (Array.isArray(times) ? times : []).map((at) => ({ at, author: post.account }));
			}
			const saved = await pb.setOwnComments(source.collection, row.id, ownEntry(row, comments, post.account));
			if (!saved) {
				off = true;
				log('own_comments is missing — run pnpm setup-pb, then restart; your own comments count until then');
				break;
			}
			done[platform] = (done[platform] ?? 0) + 1;
		}
	}
	return done;
}
