// Temporary online storage for videos Instagram has to fetch from a link.
//
// Instagram applies some of a reel's settings — trial reels, the Paid
// partnership label — only to a video it fetches itself from a public
// address (`video_url`). On the direct upload flock otherwise uses it takes
// them without an error and posts a normal reel (tested 26 Dec 2026). flock's
// own files are on no public address, so such a video goes into a private
// bucket for the minutes Instagram needs, behind a signed link that runs
// out, and is deleted as soon as Instagram has processed it.
//
// Any S3-compatible storage does; the user's is Cloudflare R2. Everything is
// done with signed addresses (AWS Signature V4 in the query), so one signing
// function covers it and there is no SDK to depend on.
//
// The bucket's owner pays past a free allowance, so nothing goes up without
// asking first (`refusal`): how much the bucket holds, read from the storage
// itself, and how many requests flock has made this month, counted in
// PocketBase. Storage is billed on the month's average, so a bucket never
// above the limit has no average above it either. When either cannot be
// read, nothing is uploaded.

import { createHash, createHmac, randomBytes } from 'node:crypto';
import { extname } from 'node:path';
import { loadStorage } from './config.mjs';
import { fetchOrExplain } from './net.mjs';
import { streamRequest } from './upload.mjs';

/** The most the bucket may hold with the new video in it: 8 of R2's free 10 GB. */
export const LIMIT_BYTES = 8e9;
/** Requests in a calendar month (UTC); R2's allowance is a million. */
export const LIMIT_REQUESTS = 10_000;
/** The largest video put up: Instagram takes no larger reel. */
export const LIMIT_FILE = 300e6;
/** How long Instagram's link works. */
export const LINK_SECONDS = 2 * 3600;
/** A video still in the bucket after this long was left behind. */
export const LEFTOVER_MS = 24 * 3_600_000;
/** How often the bucket is looked at when nothing goes up. */
export const SWEEP_MS = 6 * 3_600_000;
/** Everything flock puts up is under this, and nothing else is ever deleted. */
export const PREFIX = 'flock/';
/** The `app_settings` row with the count and what the Dashboard shows. */
export const USAGE_KEY = 'storage_usage';

// A listing holds up to 1,000 files; a bucket needing more than this many is
// not one flock filled.
const MAX_PAGES = 5;

const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const hmac = (key, text) => createHmac('sha256', key).update(text).digest();
// encodeURIComponent leaves !'()* alone; the signature wants them encoded.
const encode = (text) =>
	encodeURIComponent(text).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** Whether the storage has everything it needs. */
export function storageReady(storage) {
	return Boolean(storage?.endpoint && storage.bucket && storage.accessKeyId && storage.secretAccessKey);
}

/**
 * A signed address for one request on the bucket (`key` '' for the bucket
 * itself, to list it). It works for `seconds` and for this method only.
 */
export function signedUrl(storage, { method = 'GET', key = '', query = {}, seconds = 300, now = new Date() }) {
	const endpoint = new URL(storage.endpoint);
	const region = storage.region || 'auto';
	const stamp = now.toISOString().replace(/[-:]|\.\d{3}/g, '');
	const day = stamp.slice(0, 8);
	const scope = `${day}/${region}/s3/aws4_request`;
	const path = `/${[storage.bucket, ...key.split('/')].filter(Boolean).map(encode).join('/')}`;
	const params = {
		...query,
		'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
		'X-Amz-Credential': `${storage.accessKeyId}/${scope}`,
		'X-Amz-Date': stamp,
		'X-Amz-Expires': String(seconds),
		'X-Amz-SignedHeaders': 'host'
	};
	const search = Object.keys(params)
		.sort()
		.map((k) => `${encode(k)}=${encode(String(params[k]))}`)
		.join('&');
	const canonical = [method, path, search, `host:${endpoint.host}`, '', 'host', 'UNSIGNED-PAYLOAD'].join('\n');
	const toSign = ['AWS4-HMAC-SHA256', stamp, scope, sha256(canonical)].join('\n');
	const signing = ['s3', 'aws4_request'].reduce(hmac, hmac(hmac(`AWS4${storage.secretAccessKey}`, day), region));
	const signature = createHmac('sha256', signing).update(toSign).digest('hex');
	return `${endpoint.origin}${path}?${search}&X-Amz-Signature=${signature}`;
}

const unescape = (text) =>
	text.replace(/&(lt|gt|quot|apos|#39|amp);/g, (_, n) => ({ lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", amp: '&' })[n]);

/** The files in a ListObjectsV2 answer, and where the next page starts ('' at the end). */
export function readListing(xml) {
	const text = (from, tag) => unescape(new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(from)?.[1] ?? '');
	const files = [...xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)].map(([, body]) => ({
		key: text(body, 'Key'),
		size: Number(text(body, 'Size')) || 0,
		at: Date.parse(text(body, 'LastModified'))
	}));
	const more = text(xml, 'IsTruncated') === 'true';
	return { files, next: more ? text(xml, 'NextContinuationToken') : '' };
}

/** The storage's refusal, in its own words. Never the address: it is signed. */
function refused(what, status, body) {
	const said = /<Message>([^<]*)<\/Message>/.exec(body)?.[1] ?? /<Code>([^<]*)<\/Code>/.exec(body)?.[1] ?? '';
	return new Error(`Online storage: ${what} was refused (${status}${said ? `: ${unescape(said)}` : ''})`);
}

async function ask(storage, what, options) {
	const res = await fetchOrExplain(signedUrl(storage, options), {
		method: options.method ?? 'GET',
		signal: AbortSignal.timeout(30_000)
	});
	const body = await res.text();
	// A file already gone is as good as deleted.
	if (!res.ok && !(options.method === 'DELETE' && res.status === 404)) throw refused(what, res.status, body);
	return body;
}

/** The month a request counts towards, as the storage bills it (UTC). */
export function monthOf(now) {
	return new Date(now).toISOString().slice(0, 7);
}

/** The count so far: the stored row, or a fresh one in a new month. */
export function usageNow(stored, now) {
	const month = monthOf(now);
	const same = stored && typeof stored === 'object' && stored.month === month;
	return { month, requests: same ? Math.max(0, Number(stored.requests) || 0) : 0 };
}

const gb = (bytes) => `${(bytes / 1e9).toFixed(1)} GB`;

/** Why a video of `size` must not go up now, or ''. */
export function refusal({ held, size, requests }) {
	if (!(size > 0)) return 'Online storage: the video has no known size, so it was not uploaded.';
	if (size > LIMIT_FILE) return `Online storage: the video is ${Math.round(size / 1e6)} MB; at most ${LIMIT_FILE / 1e6} MB goes up.`;
	if (requests >= LIMIT_REQUESTS) {
		return `Online storage: flock's own limit of ${LIMIT_REQUESTS.toLocaleString('en-US')} requests a month is reached. It starts again next month.`;
	}
	if (held + size > LIMIT_BYTES) {
		return `Online storage: it holds ${gb(held)} and this video would take it past flock's own limit of ${gb(LIMIT_BYTES)}.`;
	}
	return '';
}

// One video at a time through the check and the upload, so two cannot both
// be let in on the same free space, nor two counts overwrite each other.
let queue = Promise.resolve();
function inTurn(task) {
	const run = queue.then(task, task);
	queue = run.catch(() => {});
	return run;
}

/** Counts requests before they are made; a count that cannot be kept stops them. */
async function count(pb, n, patch = {}) {
	let stored;
	try {
		stored = (await pb.getSetting(USAGE_KEY))?.value;
		const usage = usageNow(stored, Date.now());
		const next = {
			...(stored && typeof stored === 'object' ? stored : {}),
			...usage,
			requests: usage.requests + n,
			limitRequests: LIMIT_REQUESTS,
			limitBytes: LIMIT_BYTES,
			...patch
		};
		await pb.setSetting(USAGE_KEY, next);
		return next;
	} catch (err) {
		throw Object.assign(new Error(`Online storage: the month's use could not be read or kept (${err.message.split('\n')[0]}), so nothing was uploaded`), {
			retry: true
		});
	}
}

/**
 * What the bucket holds, with videos left behind deleted. Counts its own
 * requests and writes what it found for the Dashboard.
 */
async function look(pb, storage) {
	const files = [];
	let next = '';
	for (let page = 0; ; page++) {
		if (page >= MAX_PAGES) throw new Error(`Online storage: the bucket holds more than ${files.length} files, which flock did not put there`);
		const usage = await count(pb, 1);
		if (usage.requests > LIMIT_REQUESTS) throw new Error(refusal({ held: 0, size: 1, requests: usage.requests }));
		const xml = await ask(storage, 'listing the bucket', {
			query: { 'list-type': '2', ...(next ? { 'continuation-token': next } : {}) }
		});
		const listing = readListing(xml);
		files.push(...listing.files);
		next = listing.next;
		if (!next) break;
	}
	const kept = [];
	for (const file of files) {
		if (file.key.startsWith(PREFIX) && Date.now() - file.at > LEFTOVER_MS) {
			await ask(storage, 'deleting a file left behind', { method: 'DELETE', key: file.key });
		} else kept.push(file);
	}
	const held = kept.reduce((n, f) => n + f.size, 0);
	const usage = await count(pb, 0, { ready: true, held, files: kept.length, checkedAt: new Date().toISOString(), error: '' });
	return { held, requests: usage.requests };
}

/**
 * Puts a video up and resolves with `{ url, remove }`: a link Instagram can
 * fetch it from, and the call that deletes it again. `video` is what
 * `pb.openVideo` gives ({ stream, size }). Nothing goes up past flock's own
 * limits, or when they cannot be checked.
 */
export function hostVideo(pb, video, { name = '', log = () => {}, storage = loadStorage() } = {}) {
	return inTurn(async () => {
		try {
			if (!storageReady(storage)) {
				throw new Error('Online storage is not set up, and Instagram takes this only from a link. Run:  pnpm worker:auth --storage');
			}
			let seen;
			try {
				seen = await look(pb, storage);
			} catch (err) {
				// The limits could not be checked; a later try may.
				if (!/own limit/.test(err.message)) err.retry = true;
				throw err;
			}
			const why = refusal({ ...seen, size: video.size });
			if (why) throw new Error(why);
			const key = `${PREFIX}${randomBytes(16).toString('hex')}${extname(name).toLowerCase() === '.mov' ? '.mov' : '.mp4'}`;
			const remove = () => ask(storage, 'deleting the video', { method: 'DELETE', key });
			await count(pb, 1);
			log(`putting the video online for Instagram to fetch (${Math.round(video.size / 1e6)} MB, for ${LINK_SECONDS / 3600} hours at most)`);
			try {
				const res = await streamRequest({
					url: signedUrl(storage, { method: 'PUT', key, seconds: 3600 }),
					method: 'PUT',
					headers: { 'Content-Type': key.endsWith('.mov') ? 'video/quicktime' : 'video/mp4' },
					body: video.stream,
					size: video.size
				});
				if (res.status < 200 || res.status >= 300) throw refused('the upload', res.status, res.text);
			} catch (err) {
				// It may have arrived whole all the same.
				await remove().catch(() => {});
				err.retry = true;
				throw err;
			}
			return { url: signedUrl(storage, { key, seconds: LINK_SECONDS }), remove };
		} catch (err) {
			video.stream.destroy();
			throw err;
		}
	});
}

let sweptAt = 0;
let sweepSaid = '';

/**
 * Looks at the bucket every few hours: deletes what was left behind and
 * keeps the Dashboard's line current. Without a storage it does nothing but
 * say so once in the row, when there is one.
 */
export async function storagePass(pb, log) {
	if (Date.now() - sweptAt < SWEEP_MS) return;
	const storage = loadStorage();
	if (!storageReady(storage)) return;
	sweptAt = Date.now();
	try {
		await inTurn(() => look(pb, storage));
		if (sweepSaid) log('online storage: recovered');
		sweepSaid = '';
	} catch (err) {
		const message = err.message.split('\n')[0];
		if (message !== sweepSaid) log(message);
		sweepSaid = message;
		await count(pb, 0, { ready: true, error: message.slice(0, 500) }).catch(() => {});
	}
}

/**
 * The setup's test: a few bytes put up, fetched through a link as Instagram
 * would, found in the listing and deleted. Throws with what went wrong.
 */
export async function testStorage(storage) {
	const key = `${PREFIX}test-${randomBytes(8).toString('hex')}.txt`;
	const body = `flock ${randomBytes(8).toString('hex')}`;
	const put = await fetchOrExplain(signedUrl(storage, { method: 'PUT', key }), { method: 'PUT', body });
	if (!put.ok) throw refused('putting a file up', put.status, await put.text());
	try {
		const got = await fetchOrExplain(signedUrl(storage, { key }));
		const text = await got.text();
		if (!got.ok) throw refused('fetching it through a link', got.status, text);
		if (text !== body) throw new Error('Online storage: the file came back different from what was put up');
		const plain = await fetchOrExplain(`${new URL(storage.endpoint).origin}/${storage.bucket}/${key}`);
		await plain.text();
		if (plain.ok) throw new Error('Online storage: the bucket can be read without a signed link. Make it private first');
		const listing = readListing(await ask(storage, 'listing the bucket', { query: { 'list-type': '2' } }));
		if (!listing.files.some((f) => f.key === key)) throw new Error('Online storage: the listing does not show the file just put up');
		return { files: listing.files.length - 1 };
	} finally {
		await ask(storage, 'deleting the test file', { method: 'DELETE', key });
	}
}
