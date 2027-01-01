// flock's PocketBase, over plain REST.
//
// No credentials, deliberately: every collection has fully open rules because
// the app is local, single-user and unauthenticated. `assertDeviceNamed()` is a
// guard inside the SPA, not a PocketBase rule, so the worker writes freely.
//
// The SDK is not used here — the worker has no bundler and wants a readable
// stream of the video file, which the SDK does not hand back.

import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { resolveFolder } from './paths.mjs';
import { fetchOrExplain } from './net.mjs';
import { mimeFromName, pbDate } from './upload.mjs';
import { currentJob } from './jobscope.mjs';

/**
 * A PocketBase filter matching any of these YouTube video ids, '' for none.
 * Ids are YouTube's own (letters, digits, `-`, `_`); anything else is dropped
 * so nothing read from an API can reach the filter as syntax.
 */
export function videoIdFilter(videoIds) {
	const ids = [...new Set(videoIds.filter((id) => typeof id === 'string' && /^[A-Za-z0-9_-]+$/.test(id)))];
	return ids.map((id) => `video_id="${id}"`).join(' || ');
}

export function makeClient(baseUrl) {
	async function request(path, options = {}) {
		const res = await fetchOrExplain(`${baseUrl}${path}`, {
			...options,
			headers: {
				...(options.body ? { 'Content-Type': 'application/json' } : {}),
				...options.headers
			}
		});
		const text = await res.text();
		if (!res.ok) {
			throw new Error(`${options.method || 'GET'} ${path} -> ${res.status}\n${text}`);
		}
		return text ? JSON.parse(text) : null;
	}

	return {
		baseUrl,

		/** Health probe, so a misconfigured URL fails loudly at startup. */
		async health() {
			return request('/api/health');
		},

		/**
		 * Targets waiting to go out for one platform, oldest slot first.
		 *
		 * Without `dueBy`, everything `pending` is picked up immediately rather
		 * than at its slot: YouTube takes the release time itself via
		 * `publishAt`, so uploading early is what stops a slow transfer from
		 * missing the window. The platforms that cannot schedule server-side
		 * pass `dueBy` — an instant, usually now plus their lead — and get only
		 * the rows whose slot falls on or before it.
		 */
		async pendingTargets(platform, dueBy = null) {
			let clause = `platform="${platform}" && status="pending"`;
			if (dueBy) clause += ` && scheduled_at <= "${pbDate(dueBy)}"`;
			const filter = encodeURIComponent(clause);
			const res = await request(
				`/api/collections/upload_targets/records?perPage=50&sort=scheduled_at&filter=${filter}`
			);
			// A row with a move waiting is the move pass's until it has its new
			// account (moves.mjs), one with a request the request pass's
			// (requests.mjs). Left out here rather than in the filter, so a
			// PocketBase without the fields still publishes.
			return (res.items ?? []).filter((row) => !row.move && !row.request);
		},

		/** Posts with a release or delete from the Calendar waiting (requests.mjs). */
		async requestedTargets() {
			const filter = encodeURIComponent('request != null');
			const res = await request(`/api/collections/upload_targets/records?perPage=50&sort=updated&filter=${filter}`);
			return res.items ?? [];
		},

		async deleteTarget(id) {
			return request(`/api/collections/upload_targets/records/${id}`, { method: 'DELETE' });
		},

		/** Posts with a move to another brand's account waiting (moves.mjs). */
		async movingTargets() {
			const filter = encodeURIComponent('move != null');
			const res = await request(`/api/collections/upload_targets/records?perPage=50&sort=updated&filter=${filter}`);
			return res.items ?? [];
		},

		/**
		 * Posts a platform holds for their time (reschedule.mjs), on the given
		 * platforms, whose time is no earlier than `since`.
		 */
		async scheduledTargets(platforms, since) {
			const which = platforms.map((p) => `platform="${p}"`).join(' || ');
			const filter = encodeURIComponent(`status="scheduled" && (${which}) && scheduled_at >= "${pbDate(since)}"`);
			const res = await request(`/api/collections/upload_targets/records?perPage=200&sort=scheduled_at&filter=${filter}`);
			return res.items ?? [];
		},

		/** The stats row of a YouTube video deleted from its channel. */
		async forgetVideoStats(videoId) {
			const filter = encodeURIComponent(`video_id="${videoId}"`);
			const res = await request(`/api/collections/video_stats/records?perPage=5&fields=id&filter=${filter}`);
			for (const item of res.items ?? []) {
				await request(`/api/collections/video_stats/records/${item.id}`, { method: 'DELETE' });
			}
		},

		/** The stats row of an Instagram or Facebook post deleted from its account. */
		async forgetPostStats(platform, postId) {
			const filter = encodeURIComponent(`platform="${platform}" && post_id="${postId}"`);
			const res = await request(`/api/collections/post_stats/records?perPage=5&fields=id&filter=${filter}`);
			for (const item of res.items ?? []) {
				await request(`/api/collections/post_stats/records/${item.id}`, { method: 'DELETE' });
			}
		},

		/** The stats row of one YouTube video, or null (a rename keeps it current). */
		async videoStatsOf(videoId) {
			const filter = encodeURIComponent(`video_id="${videoId}"`);
			const res = await request(`/api/collections/video_stats/records?perPage=1&filter=${filter}`);
			return res.items?.[0] ?? null;
		},

		/** The stats row of one Instagram or Facebook post, or null. */
		async postStatsOf(platform, postId) {
			const filter = encodeURIComponent(`platform="${platform}" && post_id="${postId}"`);
			const res = await request(`/api/collections/post_stats/records?perPage=1&filter=${filter}`);
			return res.items?.[0] ?? null;
		},

		/** Renames asked for on the Dashboard and not done yet, oldest first (retitle.mjs). */
		async pendingTitleRequests() {
			const filter = encodeURIComponent('status="pending"');
			const res = await request(`/api/collections/title_requests/records?perPage=20&sort=created&filter=${filter}`);
			return res.items ?? [];
		},

		async updateTitleRequest(id, data) {
			return request(`/api/collections/title_requests/records/${id}`, {
				method: 'PATCH',
				body: JSON.stringify(data)
			});
		},

		/** Changes to videos on YouTube asked for on the Dashboard and not done yet, oldest first (videochanges.mjs). */
		async pendingVideoChanges() {
			const filter = encodeURIComponent('status="pending"');
			const res = await request(`/api/collections/video_changes/records?perPage=200&sort=created&filter=${filter}`);
			return res.items ?? [];
		},

		async createVideoChange(data) {
			return request('/api/collections/video_changes/records', { method: 'POST', body: JSON.stringify(data) });
		},

		async deleteVideoChange(id) {
			return request(`/api/collections/video_changes/records/${id}`, { method: 'DELETE' });
		},

		async updateVideoChange(id, data) {
			return request(`/api/collections/video_changes/records/${id}`, {
				method: 'PATCH',
				body: JSON.stringify(data)
			});
		},

		/** The picture a change brings, as bytes. */
		async openChangeCover(row) {
			const res = await fetchOrExplain(`${baseUrl}/api/files/video_changes/${row.id}/${encodeURIComponent(row.file)}`);
			if (!res.ok) throw new Error(`Cannot read the picture (${res.status})`);
			return {
				bytes: Buffer.from(await res.arrayBuffer()),
				mimeType: res.headers.get('content-type') || 'image/jpeg'
			};
		},

		/**
		 * What the warning card looks at (alerts.mjs undelivered): posts that
		 * failed since `since`, and every one still waiting, each with its job's
		 * creation, title and whether it is a local pick not on the NAS yet.
		 */
		async undeliveredCandidates(since) {
			const filter = encodeURIComponent(`(status="failed" && scheduled_at >= "${pbDate(since)}") || status="pending"`);
			const fields = encodeURIComponent(
				'id,job,platform,status,scheduled_at,updated,title,error,handle.prep,expand.job.created,expand.job.title,expand.job.source_local'
			);
			const res = await request(
				`/api/collections/upload_targets/records?perPage=200&expand=job&fields=${fields}&filter=${filter}`
			);
			return res.items ?? [];
		},

		/** Rows left mid-flight by a crash. Only safe to call when nothing is running. */
		async stalePublishing(platform) {
			const filter = encodeURIComponent(`platform="${platform}" && status="publishing"`);
			const res = await request(`/api/collections/upload_targets/records?perPage=50&filter=${filter}`);
			return res.items ?? [];
		},

		/** Scoring asks waiting to be answered, oldest first. */
		async pendingScores() {
			const filter = encodeURIComponent('status="pending"');
			const res = await request(
				`/api/collections/score_requests/records?perPage=20&sort=created&filter=${filter}`
			);
			return res.items ?? [];
		},

		async updateScore(id, data) {
			return request(`/api/collections/score_requests/records/${id}`, {
				method: 'PATCH',
				body: JSON.stringify(data)
			});
		},

		/** The compose screen's asks for an image on this machine, oldest first. */
		/**
		 * Every project row, with the worker's half of its fields only — the
		 * page's draft and images are none of the worker's business.
		 */
		async listProjects() {
			const fields = 'id,key,path,name,root,local,manifest,manifest_name,manifest_modified,videos,missing,error,archived_at';
			const out = [];
			for (let page = 1; ; page++) {
				const res = await request(`/api/collections/projects/records?perPage=500&page=${page}&fields=${fields}`);
				out.push(...(res.items ?? []));
				if (page >= (res.totalPages ?? 1)) return out;
			}
		},

		/** Whether any row of a platform is waiting — one id, for nudging the main loop. */
		async hasPending(platform) {
			const filter = encodeURIComponent(`platform="${platform}" && status="pending"`);
			const res = await request(
				`/api/collections/upload_targets/records?perPage=20&skipTotal=1&fields=id,move,request&filter=${filter}`
			);
			return (res.items ?? []).some((row) => !row.move && !row.request);
		},

		/** Projects sent whose file has not been renamed yet (see archivePass). */
		/** Open local projects, for copying their newest video to the NAS (staging.mjs). */
		async stagingProjects() {
			const filter = encodeURIComponent('local = true && missing = false && archived_at = "" && status != "uploaded" && status != "dismissed"');
			const fields = 'id,name,path,local,missing,archived_at,status,videos,staged';
			const res = await request(`/api/collections/projects/records?perPage=200&filter=${filter}&fields=${fields}`);
			return res.items ?? [];
		},

		/** Local projects touched in the last month, for the copy a confirmed pick may already have. */
		async recentLocalProjects() {
			const since = new Date(Date.now() - 30 * 86_400_000).toISOString().replace('T', ' ');
			const filter = encodeURIComponent(`local = true && updated > "${since}"`);
			const res = await request(`/api/collections/projects/records?perPage=500&sort=-updated&filter=${filter}&fields=id,staged`);
			return res.items ?? [];
		},

		async getProjectStaged(id) {
			return request(`/api/collections/projects/records/${id}?fields=id,staged`);
		},

		/** The PC worker builds published for this kind of machine (exeupdate.mjs). */
		async workerBuilds() {
			const filter = encodeURIComponent('platform = "win32-x64"');
			const res = await request(`/api/collections/worker_builds/records?perPage=20&sort=-created&filter=${filter}`);
			return res.items ?? [];
		},

		async projectsToArchive() {
			const filter = encodeURIComponent('status = "uploaded" && archived_at = ""');
			const fields = 'id,key,path,name,local,manifest_name';
			const res = await request(`/api/collections/projects/records?perPage=50&filter=${filter}&fields=${fields}`);
			return res.items ?? [];
		},

		async createProject(data) {
			return request('/api/collections/projects/records', { method: 'POST', body: JSON.stringify(data) });
		},

		async updateProject(id, data) {
			return request(`/api/collections/projects/records/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
		},

		async pendingFileRequests() {
			const filter = encodeURIComponent('status="pending"');
			const res = await request(
				`/api/collections/file_requests/records?perPage=10&sort=created&filter=${filter}`
			);
			return res.items ?? [];
		},

		async updateFileRequest(id, data) {
			return request(`/api/collections/file_requests/records/${id}`, {
				method: 'PATCH',
				body: JSON.stringify(data)
			});
		},

		/** Answers an ask with the image itself — multipart, which `request` does not do. */
		async answerFileRequest(id, { bytes, name, type }) {
			const form = new FormData();
			form.set('status', 'done');
			form.set('name', name);
			form.set('error', '');
			form.set('file', new Blob([bytes], { type }), name);
			const path = `/api/collections/file_requests/records/${id}`;
			const res = await fetchOrExplain(`${baseUrl}${path}`, { method: 'PATCH', body: form });
			if (!res.ok) throw new Error(`PATCH ${path} -> ${res.status}\n${await res.text()}`);
		},

		/** Deletes asks made before `before`, answered or not; the page deletes its own once it has the image. */
		async pruneFileRequests(before) {
			const filter = encodeURIComponent(`created < "${pbDate(before)}"`);
			const res = await request(
				`/api/collections/file_requests/records?perPage=200&fields=id&skipTotal=1&filter=${filter}`
			);
			for (const item of res.items ?? []) {
				await request(`/api/collections/file_requests/records/${item.id}`, { method: 'DELETE' });
			}
		},

		/** The newest handle the page asked about and TikTok has not answered (tiktokhandles.mjs). */
		async nextTikTokHandle() {
			const filter = encodeURIComponent('status="pending"');
			const res = await request(
				`/api/collections/tiktok_handles/records?perPage=1&skipTotal=1&sort=-updated&filter=${filter}`
			);
			return res.items?.[0] ?? null;
		},

		async listTikTokHandles() {
			const res = await request('/api/collections/tiktok_handles/records?perPage=1000&skipTotal=1&fields=id,handle,used');
			return res.items ?? [];
		},

		async createTikTokHandle(data) {
			return request('/api/collections/tiktok_handles/records', { method: 'POST', body: JSON.stringify(data) });
		},

		async updateTikTokHandle(id, data) {
			return request(`/api/collections/tiktok_handles/records/${id}`, {
				method: 'PATCH',
				body: JSON.stringify(data)
			});
		},

		/** TikTok captions flock knows: the newest posts it sent and those read from TikTok. */
		async tiktokCaptions() {
			const filter = encodeURIComponent('platform="tiktok"');
			const [sent, read] = await Promise.all([
				request(
					`/api/collections/upload_targets/records?perPage=300&skipTotal=1&sort=-created&fields=description&filter=${filter}`
				),
				request(
					`/api/collections/post_stats/records?perPage=300&skipTotal=1&sort=-published_at&fields=data.title&filter=${filter}`
				)
			]);
			return [
				...(sent.items ?? []).map((row) => row.description ?? ''),
				...(read.items ?? []).map((row) => row.data?.title ?? '')
			];
		},

		async getJob(id) {
			return request(`/api/collections/upload_jobs/records/${id}`);
		},

		/**
		 * Jobs with a destination folder that have not been filed into it yet.
		 *
		 * `stored` means "in PocketBase, not yet copied"; `done` means the copy
		 * landed. Nothing in the SPA branches on this field — Analytics only
		 * displays it — so those two values are free to carry that meaning.
		 */
		async pendingCopies() {
			// A local pick waits for its import: until then there is nothing on
			// the NAS to file.
			const filter = encodeURIComponent(
				'destination_path != "" && status = "stored" && source_local = false'
			);
			const res = await request(
				`/api/collections/upload_jobs/records?perPage=50&sort=created&filter=${filter}`
			);
			return res.items ?? [];
		},

		/** Jobs whose video is still in a local folder, waiting to be copied to the NAS. */
		async pendingImports() {
			const filter = encodeURIComponent('source_local = true');
			const res = await request(
				`/api/collections/upload_jobs/records?perPage=50&sort=created&filter=${filter}`
			);
			return res.items ?? [];
		},

		async updateJob(id, data) {
			return request(`/api/collections/upload_jobs/records/${id}`, {
				method: 'PATCH',
				body: JSON.stringify(data)
			});
		},

		async getTarget(id) {
			return request(`/api/collections/upload_targets/records/${id}`);
		},

		/** TikTok posts that went out since `since`, for linking them to their video (ttstats.mjs). */
		async tiktokPostsSince(since) {
			const filter = encodeURIComponent(`platform="tiktok" && status="published" && published_at >= "${pbDate(since)}"`);
			const res = await request(`/api/collections/upload_targets/records?perPage=200&sort=published_at&filter=${filter}`);
			return res.items ?? [];
		},

		async updateTarget(id, data) {
			return request(`/api/collections/upload_targets/records/${id}`, {
				method: 'PATCH',
				body: JSON.stringify(data)
			});
		},

		/**
		 * The stored rows of these videos (the ids one poll read). Asked by id
		 * rather than "the newest N": a capped list once left out rows of a
		 * channel posting less often, whose videos then read as new and failed
		 * the unique index on every pass.
		 */
		async videoStatsFor(videoIds) {
			const filter = videoIdFilter(videoIds);
			if (!filter) return [];
			const res = await request(
				`/api/collections/video_stats/records?perPage=500&filter=${encodeURIComponent(filter)}`
			);
			return res.items ?? [];
		},

		/** Every `video_stats` row released from `since` on: id, time and channel only (gone.mjs). */
		async videoStatsSince(since) {
			const filter = encodeURIComponent(`published_at >= "${String(since).replace('T', ' ')}"`);
			const out = [];
			for (let page = 1; ; page++) {
				const res = await request(
					`/api/collections/video_stats/records?perPage=500&page=${page}&filter=${filter}&fields=video_id,published_at,data.snippet.channelId`
				);
				out.push(...(res.items ?? []));
				if (page >= (res.totalPages ?? 1)) return out;
			}
		},

		/** The video ids flock has a row for on one channel, every page (ytanalytics.mjs). */
		async listChannelVideoIds(channelId) {
			const ids = [];
			for (let page = 1; ; page++) {
				const res = await request(
					`/api/collections/video_stats/records?perPage=500&page=${page}&fields=video_id,data.snippet.channelId`
				);
				for (const row of res.items ?? []) if (row.data?.snippet?.channelId === channelId) ids.push(row.video_id);
				if (page >= (res.totalPages ?? 1)) return ids;
			}
		},

		async createVideoStats(data) {
			return request('/api/collections/video_stats/records', {
				method: 'POST',
				body: JSON.stringify(data)
			});
		},

		async updateVideoStats(id, data) {
			return request(`/api/collections/video_stats/records/${id}`, {
				method: 'PATCH',
				body: JSON.stringify(data)
			});
		},

		/** Every `post_stats` row of a platform (igstats.mjs). */
		async listPostStats(platform) {
			const filter = encodeURIComponent(`platform = '${platform}'`);
			const out = [];
			for (let page = 1; ; page++) {
				const res = await request(`/api/collections/post_stats/records?perPage=500&page=${page}&filter=${filter}`);
				out.push(...(res.items ?? []));
				if (page >= (res.totalPages ?? 1)) return out;
			}
		},

		async createPostStats(data) {
			return request('/api/collections/post_stats/records', {
				method: 'POST',
				body: JSON.stringify(data)
			});
		},

		async updatePostStats(id, data) {
			return request(`/api/collections/post_stats/records/${id}`, {
				method: 'PATCH',
				body: JSON.stringify(data)
			});
		},

		/** The posts with comments, only the fields asked for, newest first (owncomments.mjs). */
		async listCommented(collection, filter, fields) {
			const out = [];
			for (let page = 1; ; page++) {
				const res = await request(
					`/api/collections/${collection}/records?perPage=500&page=${page}&sort=-published_at&filter=${encodeURIComponent(filter)}&fields=${fields}`
				);
				out.push(...(res.items ?? []));
				if (page >= (res.totalPages ?? 1)) return out;
			}
		},

		/** Keeps a look at a post's comments; false when the field is not there (PocketBase drops it silently). */
		async setOwnComments(collection, id, entry) {
			const row = await request(`/api/collections/${collection}/records/${id}?fields=own_comments`, {
				method: 'PATCH',
				body: JSON.stringify({ own_comments: entry })
			});
			return Boolean(row && 'own_comments' in row);
		},

		videoUrl(job) {
			return `${baseUrl}/api/files/upload_jobs/${job.id}/${encodeURIComponent(job.video)}`;
		},

		thumbnailUrl(job) {
			return `${baseUrl}/api/files/upload_jobs/${job.id}/${encodeURIComponent(job.thumbnail)}`;
		},

		/** The chosen thumbnail as bytes. Small enough to hold in memory: YouTube caps it at 2 MB. */
		async openThumbnail(job) {
			const res = await fetchOrExplain(this.thumbnailUrl(job));
			if (!res.ok) throw new Error(`Cannot read the stored thumbnail (${res.status})`);
			return {
				bytes: Buffer.from(await res.arrayBuffer()),
				mimeType: res.headers.get('content-type') || 'image/jpeg'
			};
		},

		coverUrl(job) {
			return `${baseUrl}/api/files/upload_jobs/${job.id}/${encodeURIComponent(job.cover)}`;
		},

		/** The chosen reel cover as bytes, capped at Instagram's 8 MB by the schema. */
		async openCover(job) {
			const res = await fetchOrExplain(this.coverUrl(job));
			if (!res.ok) throw new Error(`Cannot read the stored cover (${res.status})`);
			return {
				bytes: Buffer.from(await res.arrayBuffer()),
				mimeType: res.headers.get('content-type') || 'image/jpeg'
			};
		},

		/** TikTok's cover image as bytes (tiktokcover.mjs), capped at 10 MB by the schema. */
		async openTikTokCover(job) {
			const url = `${baseUrl}/api/files/upload_jobs/${job.id}/${encodeURIComponent(job.tiktok_cover)}`;
			const res = await fetchOrExplain(url);
			if (!res.ok) throw new Error(`Cannot read the stored TikTok cover (${res.status})`);
			return {
				bytes: Buffer.from(await res.arrayBuffer()),
				mimeType: res.headers.get('content-type') || 'image/jpeg'
			};
		},

		/** Facebook's reel cover as bytes, capped at Facebook's 10 MB by the schema. */
		async openFacebookCover(job) {
			const url = `${baseUrl}/api/files/upload_jobs/${job.id}/${encodeURIComponent(job.facebook_cover)}`;
			const res = await fetchOrExplain(url);
			if (!res.ok) throw new Error(`Cannot read the stored Facebook cover (${res.status})`);
			return {
				bytes: Buffer.from(await res.arrayBuffer()),
				mimeType: res.headers.get('content-type') || 'image/jpeg'
			};
		},

		/**
		 * Opens a job's video for reading, whichever route it arrived by.
		 *
		 * Always hands back a Node stream and a byte length: callers pipe it, and
		 * YouTube's resumable upload has to declare the length up front. A job
		 * with `source_path` never went through PocketBase at all — the bytes are
		 * read straight off the NAS, which is what makes a file above the 5 GiB
		 * upload cap publishable.
		 */
		async openVideo(job) {
			if (job.source_path) {
				const path = await resolveFolder(job.source_path);
				let info;
				try {
					info = await stat(path);
				} catch (err) {
					throw new Error(`Referenced video is gone: ${job.source_path} (${err.code || err.message})`);
				}
				if (!info.isFile() || info.size === 0) {
					throw new Error(`Referenced video is not a readable file: ${job.source_path}`);
				}
				// Typed from the name: YouTube accepts a wildcard, but TikTok and
				// Instagram refuse one, and a file on disk reports no type itself.
				return {
					stream: createReadStream(path),
					size: info.size,
					mimeType: mimeFromName(job.video_name || path, 'video/*')
				};
			}

			const res = await fetchOrExplain(this.videoUrl(job));
			if (!res.ok || !res.body) {
				throw new Error(`Cannot read the stored video (${res.status}) at ${this.videoUrl(job)}`);
			}
			const size = Number(res.headers.get('content-length'));
			if (!Number.isFinite(size) || size <= 0) {
				throw new Error('PocketBase did not report a size for the stored video.');
			}
			return {
				stream: Readable.fromWeb(res.body),
				size,
				mimeType: res.headers.get('content-type') || 'video/*'
			};
		},

		/** app_settings is key/value; the worker uses it for the watch index. */
		async getSetting(key) {
			const filter = encodeURIComponent(`key="${key}"`);
			const res = await request(`/api/collections/app_settings/records?perPage=1&filter=${filter}`);
			return res.items?.[0] ?? null;
		},

		async setSetting(key, value) {
			const existing = await this.getSetting(key);
			if (existing) {
				return request(`/api/collections/app_settings/records/${existing.id}`, {
					method: 'PATCH',
					body: JSON.stringify({ value })
				});
			}
			return request('/api/collections/app_settings/records', {
				method: 'POST',
				body: JSON.stringify({ key, value })
			});
		},

		/** The accounts the worker has published for one platform. */
		async listAccounts(platform) {
			const filter = encodeURIComponent(`platform="${platform}"`);
			const res = await request(`/api/collections/accounts/records?perPage=200&filter=${filter}`);
			return res.items ?? [];
		},

		/**
		 * Writes the public half of an account — never a token — keyed by the
		 * platform and the platform's own id for it, which a unique index holds.
		 */
		async upsertAccount(platform, accountId, data) {
			const filter = encodeURIComponent(`platform="${platform}" && account_id="${accountId}"`);
			const res = await request(`/api/collections/accounts/records?perPage=1&filter=${filter}`);
			const existing = res.items?.[0];
			if (existing) {
				return request(`/api/collections/accounts/records/${existing.id}`, {
					method: 'PATCH',
					body: JSON.stringify(data)
				});
			}
			return request('/api/collections/accounts/records', {
				method: 'POST',
				body: JSON.stringify({ platform, account_id: accountId, ...data })
			});
		},

		async deleteAccount(id) {
			return request(`/api/collections/accounts/records/${id}`, { method: 'DELETE' });
		},

		/**
		 * Brings a platform's rows in line with the accounts this worker holds:
		 * a row for an account no longer configured goes, so the screens stop
		 * offering an account nothing can post through.
		 */
		async pruneAccounts(platform, keepIds) {
			for (const row of await this.listAccounts(platform)) {
				if (!keepIds.includes(row.account_id)) await this.deleteAccount(row.id);
			}
		},

		/** One line of the worker's console, for the Log screen — see remotelog.mjs. */
		async appendWorkerLog(row) {
			return request('/api/collections/worker_log/records', {
				method: 'POST',
				body: JSON.stringify(row)
			});
		},

		/** Deletes worker console lines written before `before`, a page at a time. */
		async pruneWorkerLog(before) {
			const filter = encodeURIComponent(`created < "${pbDate(before)}"`);
			for (let round = 0; round < 50; round++) {
				const res = await request(
					`/api/collections/worker_log/records?perPage=200&fields=id&skipTotal=1&filter=${filter}`
				);
				const items = res.items ?? [];
				for (const item of items) {
					await request(`/api/collections/worker_log/records/${item.id}`, { method: 'DELETE' });
				}
				if (items.length < 200) return;
			}
		},

		/**
		 * Fire-and-forget, exactly like the SPA's logAction: a failed log write
		 * must never take down the publish it describes. `device` is the machine
		 * that acted, and for these rows that machine is the worker. Written
		 * while an upload is handled, the row names its job (jobscope.mjs).
		 */
		log(action, detail = '') {
			const job = currentJob();
			request('/api/collections/activity_log/records', {
				method: 'POST',
				body: JSON.stringify({
					category: 'upload',
					action: action.slice(0, 200),
					detail: detail.slice(0, 1900),
					device: 'worker',
					...(job ? { job } : {})
				})
			}).catch(() => {});
		}
	};
}
