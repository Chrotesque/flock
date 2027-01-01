// Idempotent schema bootstrap for flock's PocketBase instance.
//
//   node scripts/runpb.mjs setup-pb.mjs
//
// Safe to re-run: existing collections are patched to match, never dropped.
// Seed *rows* are not created here - the app seeds platform_settings itself
// from src/lib/platforms.ts so the defaults live in exactly one place.

import { api } from './pb-api.mjs';

const OPEN = ''; // '' = open to anyone; null = superuser only.
// flock is local, single-user and unauthenticated, so every rule is open.
const RULES = {
	listRule: OPEN,
	viewRule: OPEN,
	createRule: OPEN,
	updateRule: OPEN,
	deleteRule: OPEN
};

const stamps = [
	{ type: 'autodate', name: 'created', onCreate: true },
	{ type: 'autodate', name: 'updated', onCreate: true, onUpdate: true }
];

const collections = [
	{
		// A brand is a set of accounts, one per platform, with its own copy of
		// every per-platform setting and its own templates. Declared first:
		// platform_settings and upload_jobs both point at it.
		name: 'brands',
		type: 'base',
		...RULES,
		fields: [
			{ type: 'text', name: 'name', required: true, max: 120 },
			// Lower-cased form, so "Acme" and "acme" collide — the same trick
			// as devices.key, and for the same reason: an index, not a check.
			{ type: 'text', name: 'key', required: true, max: 120 },
			{ type: 'number', name: 'sort_order' },
			// Which account the brand posts as on each platform:
			// { instagram: "<account_id>", youtube: "<account_id>", ... }, ids
			// from `accounts`. A platform left out has none.
			{ type: 'json', name: 'accounts', maxSize: 20000 },
			...stamps
		],
		indexes: ['CREATE UNIQUE INDEX `idx_brands_key` ON `brands` (`key`)']
	},
	{
		// The accounts the worker can post as, as it last read them — the public
		// half only: the platform's own id, handle and name, plus whatever the
		// compose screen needs (`details`: TikTok's audiences, Instagram's daily
		// allowance). Tokens never come here; they live in the worker config.
		// Written only by the worker.
		name: 'accounts',
		type: 'base',
		...RULES,
		fields: [
			{ type: 'text', name: 'platform', required: true, max: 40 },
			{ type: 'text', name: 'account_id', required: true, max: 120 },
			{ type: 'text', name: 'handle', max: 200 },
			{ type: 'text', name: 'name', max: 200 },
			{ type: 'json', name: 'details', maxSize: 50000 },
			{ type: 'text', name: 'error', max: 2000 },
			{ type: 'date', name: 'fetched_at' },
			...stamps
		],
		indexes: [
			'CREATE UNIQUE INDEX `idx_accounts_platform_id` ON `accounts` (`platform`, `account_id`)'
		]
	},
	{
		name: 'platform_settings',
		type: 'base',
		...RULES,
		fields: [
			// Deleting a brand takes its settings with it.
			{
				type: 'relation',
				name: 'brand',
				collection: 'brands',
				maxSelect: 1,
				cascadeDelete: true
			},
			{ type: 'text', name: 'platform', required: true, max: 40 },
			{ type: 'bool', name: 'enabled' },
			{ type: 'number', name: 'sort_order' },
			// Per-platform publish defaults. Deliberately schemaless: the real
			// option sets are unknown until the platform APIs are wired up.
			{ type: 'json', name: 'defaults', maxSize: 200000 },
			// [{ id, find, replace, target, mode, enabled }]
			{ type: 'json', name: 'filters', maxSize: 200000 },
			// { mode, defaultTime, profiles: [{ id, name, useTime, time, useDays, days }] }
			{ type: 'json', name: 'scheduling', maxSize: 200000 },
			...stamps
		],
		indexes: [
			'CREATE UNIQUE INDEX `idx_platform_settings_brand_platform` ON `platform_settings` (`brand`, `platform`)'
		]
	},
	{
		name: 'upload_jobs',
		type: 'base',
		...RULES,
		fields: [
			{ type: 'text', name: 'title', max: 500 },
			{ type: 'text', name: 'description', max: 20000 },
			// The video itself, parked on the NAS so publishing no longer needs
			// this PC to be online.
			{ type: 'file', name: 'video', maxSelect: 1, maxSize: 5368709120 },
			// YouTube's cover (thumbnails.set, which takes up to 50 MB since Sep
			// 2026): a Short's 9:16 cover, a longer video's thumbnail.
			{
				type: 'file',
				name: 'thumbnail',
				maxSelect: 1,
				maxSize: 10485760,
				mimeTypes: ['image/jpeg', 'image/png', 'image/gif', 'image/webp']
			},
			// A custom cover for the Instagram reel, portrait where the thumbnail
			// is landscape. The 8 MB cap is Instagram's own for cover images.
			{
				type: 'file',
				name: 'cover',
				maxSelect: 1,
				maxSize: 8388608,
				mimeTypes: ['image/jpeg', 'image/png']
			},
			// A custom cover for the Facebook reel (POST /{video_id}/thumbnails),
			// the same picture as `cover` unless the two were unlinked. The 10 MB
			// cap is Facebook's own for thumbnails.
			{
				type: 'file',
				name: 'facebook_cover',
				maxSelect: 1,
				maxSize: 10485760,
				mimeTypes: ['image/jpeg', 'image/png']
			},
			// TikTok's cover image, which the worker puts into the video itself
			// (worker/tiktokcover.mjs) — TikTok's API takes only a cover time.
			{
				type: 'file',
				name: 'tiktok_cover',
				maxSelect: 1,
				maxSize: 10485760,
				mimeTypes: ['image/jpeg', 'image/png']
			},
			// Set instead of `video` for a file picked out of the watch folder:
			// the bytes are left on the NAS and only referenced, which is what
			// makes a video larger than the file field's 5 GiB cap possible.
			{ type: 'text', name: 'source_path', max: 1000 },
			// A file picked from a local folder on the worker's machine. The
			// worker first copies it into the NAS watch folder, then points
			// source_path there, clears this and keeps the old path in
			// source_origin. Nothing publishes from the job while this is set.
			{ type: 'bool', name: 'source_local' },
			{ type: 'text', name: 'source_origin', max: 1000 },
			{ type: 'text', name: 'video_name', max: 500 },
			// Where on the NAS this video should end up. Recorded per job rather
			// than read from settings at publish time, so changing the configured
			// destinations later cannot relocate videos already queued.
			{ type: 'text', name: 'destination_label', max: 200 },
			{ type: 'text', name: 'destination_path', max: 1000 },
			// Where the worker's copy landed, spelled as destination_path is
			// (a UNC folder gives a UNC path). Not always destination_path plus
			// the name: a name already taken there gets " (2)". The Dashboard's
			// player asks the worker for this file.
			{ type: 'text', name: 'stored_path', max: 1000 },
			{ type: 'number', name: 'video_size' },
			{ type: 'number', name: 'video_duration' },
			{
				type: 'select',
				name: 'status',
				maxSelect: 1,
				values: ['draft', 'uploading', 'stored', 'publishing', 'done', 'failed']
			},
			{ type: 'text', name: 'error', max: 2000 },
			// The brand the upload was made for. Not cascading: deleting a brand
			// must not delete its history, so the relation empties and the name
			// snapshot below is what the job keeps.
			{ type: 'relation', name: 'brand', collection: 'brands', maxSelect: 1, cascadeDelete: false },
			{ type: 'text', name: 'brand_name', max: 120 },
			// What the video is about — the game, for these channels. Typed on the
			// Details step, shown under the upload's box in the Calendar's Edit mode.
			{ type: 'text', name: 'product', max: 200 },
			// The submission it belongs to: the id of the submission's first upload,
			// '' for none. Uploads sharing it are one row on the Dashboard.
			{ type: 'text', name: 'submission', max: 30 },
			// The format test it is part of (formattest.ts): a `format_tests` id,
			// '' for none. Plain text, like submission, so deleting a test only
			// leaves a dangling id that nothing reads.
			{ type: 'text', name: 'format_test', max: 30 },
			...stamps
		],
		indexes: [
			'CREATE INDEX `idx_upload_jobs_status` ON `upload_jobs` (`status`)',
			'CREATE INDEX `idx_upload_jobs_brand` ON `upload_jobs` (`brand`)'
		]
	},
	{
		name: 'upload_targets',
		type: 'base',
		...RULES,
		fields: [
			{
				type: 'relation',
				name: 'job',
				collection: 'upload_jobs',
				required: true,
				maxSelect: 1,
				cascadeDelete: true
			},
			{ type: 'text', name: 'platform', required: true, max: 40 },
			// The `accounts` id this post goes out as, chosen by its brand. The
			// worker publishes through exactly that account or refuses; empty means
			// the platform's only account (a single-brand install).
			{ type: 'text', name: 'account', max: 120 },
			// Title/description are stored *post-filter*, per platform, so the
			// worker never has to re-run the adaptation rules.
			{ type: 'text', name: 'title', max: 500 },
			{ type: 'text', name: 'description', max: 20000 },
			{ type: 'json', name: 'options', maxSize: 200000 },
			{ type: 'date', name: 'scheduled_at' },
			{
				type: 'select',
				name: 'status',
				maxSelect: 1,
				values: ['pending', 'publishing', 'scheduled', 'published', 'failed', 'cancelled']
			},
			{ type: 'text', name: 'remote_url', max: 1000 },
			{ type: 'text', name: 'error', max: 2000 },
			{ type: 'date', name: 'published_at' },
			// Which worker run claimed the row, and the platform's own handle on
			// the upload once there is one — what a worker taking over asks the
			// platform about before uploading again (worker/orphans.mjs).
			{ type: 'json', name: 'handle', maxSize: 20000 },
			// A move to another brand's account, asked for by the page and carried
			// out by the worker — the only one that changes `account` (moves.mjs).
			{ type: 'json', name: 'move', maxSize: 5000 },
			// A release now or a delete asked for in the Calendar, carried out
			// by the worker when a platform holds the post (requests.mjs).
			{ type: 'json', name: 'request', maxSize: 5000 },
			...stamps
		],
		indexes: [
			'CREATE INDEX `idx_upload_targets_job` ON `upload_targets` (`job`)',
			'CREATE INDEX `idx_upload_targets_due` ON `upload_targets` (`status`, `scheduled_at`)'
		]
	},
	{
		// Scoring asks the SPA cannot make itself: vidIQ has no REST API, only an
		// MCP server, and its key is a credential — so the browser writes the
		// request here and the worker answers it. Kept as rows rather than a
		// single slot so the history of what scored what survives.
		name: 'score_requests',
		type: 'base',
		...RULES,
		fields: [
			{ type: 'text', name: 'kind', required: true, max: 40 },
			{ type: 'text', name: 'text', required: true, max: 500 },
			{ type: 'text', name: 'platform', max: 40 },
			{ type: 'text', name: 'channel', max: 60 },
			{ type: 'text', name: 'format', max: 20 },
			{
				type: 'select',
				name: 'status',
				maxSelect: 1,
				values: ['pending', 'done', 'failed']
			},
			{ type: 'number', name: 'score' },
			// Suggestions come back as a list of scored titles, where a plain score
			// is one number — so the richer answers land here.
			{ type: 'json', name: 'result', maxSize: 200000 },
			{ type: 'text', name: 'context', max: 5000 },
			{ type: 'text', name: 'error', max: 2000 },
			...stamps
		],
		indexes: ['CREATE INDEX `idx_score_requests_status` ON `score_requests` (`status`)']
	},
	{
		// PC worker builds for the workers to update themselves from
		// (worker/exeupdate.mjs): uploaded by pnpm deploy:worker, signed, so a
		// row anyone on the tailnet could add is refused by every worker.
		name: 'worker_builds',
		type: 'base',
		...RULES,
		fields: [
			{ type: 'text', name: 'version', required: true, max: 40 },
			{ type: 'text', name: 'platform', required: true, max: 40 },
			{ type: 'number', name: 'size' },
			{ type: 'text', name: 'sha256', max: 64 },
			{ type: 'text', name: 'signature', max: 200 },
			{ type: 'file', name: 'file', maxSelect: 1, maxSize: 268435456 },
			...stamps
		]
	},
	{
		// Images on the worker's machine the SPA asks for by path — the thumbnail
		// a pasted flock block names. A browser cannot open a path, so it writes
		// the ask here, the worker attaches the file (images only, 8 MB, the
		// largest any platform takes), and the page downloads it and deletes the
		// row. The worker prunes what is left after a day.
		name: 'file_requests',
		type: 'base',
		...RULES,
		fields: [
			{ type: 'text', name: 'path', required: true, max: 1000 },
			{
				type: 'select',
				name: 'status',
				maxSelect: 1,
				values: ['pending', 'done', 'failed']
			},
			{
				type: 'file',
				name: 'file',
				maxSelect: 1,
				maxSize: 8388608,
				mimeTypes: ['image/jpeg', 'image/png', 'image/gif', 'image/webp']
			},
			// The file's own name; PocketBase stores it under a suffixed one.
			{ type: 'text', name: 'name', max: 300 },
			{ type: 'text', name: 'error', max: 2000 },
			...stamps
		],
		indexes: ['CREATE INDEX `idx_file_requests_status` ON `file_requests` (`status`)']
	},
	{
		// Renames of videos that are out already, asked for in the Dashboard's
		// Edit mode: one row per platform, carried out by the worker that
		// publishes (worker/retitle.mjs), since only it holds the tokens. Rows
		// rather than a slot, so what was renamed from what survives, and so
		// the page can show each one waiting, done or refused.
		name: 'title_requests',
		type: 'base',
		...RULES,
		fields: [
			{ type: 'text', name: 'platform', required: true, max: 40 },
			// The platform's own id: YouTube's video id, the Facebook reel's.
			{ type: 'text', name: 'video_id', required: true, max: 120 },
			// The channel or Page it is on ('' for the platform's only one).
			{ type: 'text', name: 'account', max: 120 },
			{ type: 'text', name: 'title', required: true, max: 255 },
			// What the Dashboard showed as its name when it was asked.
			{ type: 'text', name: 'before', max: 2200 },
			{
				type: 'select',
				name: 'status',
				maxSelect: 1,
				values: ['pending', 'done', 'failed']
			},
			{ type: 'text', name: 'error', max: 2000 },
			// The browser that asked (log.ts deviceName), and the flock upload
			// the video came from, when it did — plain text, like activity_log.
			{ type: 'text', name: 'device', max: 120 },
			{ type: 'text', name: 'job', max: 20 },
			...stamps
		],
		indexes: ['CREATE INDEX `idx_title_requests_status` ON `title_requests` (`status`)']
	},
	{
		// Other changes to videos that are on YouTube already, asked for in the
		// Dashboard's row menu (videochanges.ts): private or public, or another
		// cover. One row each, carried out by the worker that publishes
		// (worker/videochanges.mjs), or written done by an extension that made
		// one itself. Rows are kept: the hourly views note them by their time.
		name: 'video_changes',
		type: 'base',
		...RULES,
		fields: [
			{ type: 'text', name: 'platform', required: true, max: 40 },
			{ type: 'text', name: 'video_id', required: true, max: 120 },
			{ type: 'text', name: 'account', max: 120 },
			{ type: 'select', name: 'kind', required: true, maxSelect: 1, values: ['privacy', 'cover', 'delete'] },
			// 'private' or 'public'; '' for a cover or a deletion.
			{ type: 'text', name: 'value', max: 40 },
			// Made private for this many minutes; 0 for good.
			{ type: 'number', name: 'minutes' },
			// On the row that shows such a video again, which the worker writes: when (ISO).
			{ type: 'text', name: 'due', max: 40 },
			// The visibility YouTube had, once it is done.
			{ type: 'text', name: 'before', max: 40 },
			// The new cover, up to 10 MB.
			{ type: 'file', name: 'file', maxSelect: 1, maxSize: 10485760, mimeTypes: ['image/jpeg', 'image/png'] },
			// The video's name when it was asked.
			{ type: 'text', name: 'title', max: 300 },
			{
				type: 'select',
				name: 'status',
				maxSelect: 1,
				values: ['pending', 'done', 'failed']
			},
			{ type: 'text', name: 'error', max: 2000 },
			// Who asked (log.ts deviceName), or an extension's "auto-…".
			{ type: 'text', name: 'device', max: 120 },
			{ type: 'text', name: 'job', max: 20 },
			...stamps
		],
		indexes: [
			'CREATE INDEX `idx_video_changes_status` ON `video_changes` (`status`)',
			'CREATE INDEX `idx_video_changes_video` ON `video_changes` (`video_id`)'
		]
	},
	{
		// Format tests (formattest.ts): videos made differently on purpose,
		// compared with the brand's other videos. A video joins one through
		// upload_jobs.format_test; the test itself is only its name, what was
		// tried, its colour and whether it is still running.
		name: 'format_tests',
		type: 'base',
		...RULES,
		fields: [
			{ type: 'relation', name: 'brand', collection: 'brands', maxSelect: 1, cascadeDelete: true },
			{ type: 'text', name: 'name', required: true, max: 120 },
			{ type: 'text', name: 'description', max: 2000 },
			// One of formattest.ts' FORMAT_COLOURS ids.
			{ type: 'text', name: 'colour', max: 20 },
			{ type: 'select', name: 'status', maxSelect: 1, values: ['active', 'completed'] },
			{ type: 'date', name: 'completed_at' },
			// What was learned: a test is only completed with one.
			{ type: 'text', name: 'conclusion', max: 5000 },
			// The profile that made it, by name, like activity_log.device.
			{ type: 'text', name: 'created_by', max: 120 },
			...stamps
		]
	},
	{
		// TikTok handles named in captions, looked up by the worker that
		// publishes (worker/tiktokhandles.mjs): the page asks by writing a row
		// as pending, the worker answers with the account's name or `missing`.
		// The rows stay, and are what the compose screen suggests after an @
		// (src/lib/tiktokmentions.ts).
		name: 'tiktok_handles',
		type: 'base',
		...RULES,
		fields: [
			// Lower case, without the @: what TikTok links and the index compares.
			{ type: 'text', name: 'handle', required: true, max: 40 },
			{
				type: 'select',
				name: 'status',
				maxSelect: 1,
				values: ['pending', 'found', 'missing', 'failed']
			},
			// The account's own name, as TikTok gives it.
			{ type: 'text', name: 'name', max: 200 },
			{ type: 'date', name: 'checked_at' },
			{ type: 'text', name: 'error', max: 1000 },
			// Named in a caption that went out, or was confirmed to.
			{ type: 'bool', name: 'used' },
			...stamps
		],
		indexes: [
			'CREATE UNIQUE INDEX `idx_tiktok_handles_handle` ON `tiktok_handles` (`handle`)',
			'CREATE INDEX `idx_tiktok_handles_status` ON `tiktok_handles` (`status`)'
		]
	},
	{
		// Project folders: a subfolder of a project folder in Settings that
		// holds a flock JSON file. The worker writes the first half on every
		// change it finds (worker/projects.mjs); the page writes `status`,
		// `draft`, the two images, `done_at` and `jobs` — the upload in
		// progress, kept so it can be picked up again after a restart. Once
		// sent, the worker renames the file and fills `archived_*`.
		name: 'projects',
		type: 'base',
		...RULES,
		fields: [
			// Lower-cased path: what the unique index compares.
			{ type: 'text', name: 'key', required: true, max: 1000 },
			{ type: 'text', name: 'path', required: true, max: 1000 },
			{ type: 'text', name: 'name', max: 300 },
			{ type: 'text', name: 'root', max: 1000 },
			{ type: 'bool', name: 'local' },
			// The JSON file's text as read, parsed by the page.
			{ type: 'text', name: 'manifest', max: 100000 },
			{ type: 'text', name: 'manifest_name', max: 300 },
			{ type: 'text', name: 'manifest_modified', max: 40 },
			{ type: 'json', name: 'videos', maxSize: 200000 },
			{ type: 'bool', name: 'missing' },
			{ type: 'text', name: 'error', max: 2000 },
			{ type: 'select', name: 'status', maxSelect: 1, values: ['started', 'uploaded', 'dismissed'] },
			{ type: 'json', name: 'draft', maxSize: 500000 },
			{
				type: 'file',
				name: 'thumbnail',
				maxSelect: 1,
				maxSize: 8388608,
				mimeTypes: ['image/jpeg', 'image/png', 'image/gif', 'image/webp']
			},
			{
				type: 'file',
				name: 'cover',
				maxSelect: 1,
				maxSize: 8388608,
				mimeTypes: ['image/jpeg', 'image/png', 'image/gif', 'image/webp']
			},
			{ type: 'date', name: 'done_at' },
			{ type: 'json', name: 'jobs', maxSize: 20000 },
			// The worker again: when it renamed the sent project's file, and to
			// what ('' when the file was already gone). The key is detached then.
			{ type: 'date', name: 'archived_at' },
			{ type: 'text', name: 'archived_as', max: 300 },
			{ type: 'json', name: 'staged', maxSize: 200000 },
			...stamps
		],
		indexes: ['CREATE UNIQUE INDEX `idx_projects_key` ON `projects` (`key`)']
	},
	{
		// The newest videos on the channel as the worker last read them, one row
		// per video and keyed by YouTube's id rather than by anything of flock's:
		// most of the channel was never published through here. `data` is the
		// whole videos.list item, and `history` the counters each time they
		// moved, so the screen can draw a curve without a second collection.
		name: 'video_stats',
		type: 'base',
		...RULES,
		fields: [
			{ type: 'text', name: 'video_id', required: true, max: 40 },
			{ type: 'text', name: 'title', max: 500 },
			{ type: 'date', name: 'published_at' },
			{ type: 'text', name: 'privacy', max: 20 },
			{ type: 'number', name: 'duration' },
			{ type: 'number', name: 'views' },
			{ type: 'number', name: 'likes' },
			{ type: 'number', name: 'comments' },
			// When the account itself commented (worker/owncomments.mjs), taken out of the count by the page.
			{ type: 'json', name: 'own_comments', maxSize: 50000 },
			{ type: 'json', name: 'data', maxSize: 500000 },
			// [[iso, views, likes, comments], ...], appended only when one moved.
			{ type: 'json', name: 'history', maxSize: 500000 },
			{ type: 'date', name: 'fetched_at' },
			...stamps
		],
		indexes: ['CREATE UNIQUE INDEX `idx_video_stats_video` ON `video_stats` (`video_id`)']
	},
	{
		// A post's own counts on a platform other than YouTube, one row per post,
		// written only by the worker (igstats.mjs — Instagram's posts and their
		// views; fbstats.mjs — Facebook's reels). Kept apart from video_stats,
		// which is YouTube's item as it is.
		name: 'post_stats',
		type: 'base',
		...RULES,
		fields: [
			{ type: 'text', name: 'platform', required: true, max: 20 },
			{ type: 'text', name: 'post_id', required: true, max: 60 },
			// The account it is on: the platform's own id (Instagram user id, Facebook Page id, TikTok open id).
			{ type: 'text', name: 'account', max: 60 },
			{ type: 'text', name: 'handle', max: 120 },
			{ type: 'text', name: 'permalink', max: 500 },
			{ type: 'text', name: 'caption', max: 2200 },
			{ type: 'date', name: 'published_at' },
			{ type: 'text', name: 'product_type', max: 20 },
			{ type: 'number', name: 'views' },
			{ type: 'number', name: 'reach' },
			{ type: 'number', name: 'likes' },
			{ type: 'number', name: 'comments' },
			// When the account itself commented (worker/owncomments.mjs), taken out of the count by the page.
			{ type: 'json', name: 'own_comments', maxSize: 50000 },
			{ type: 'json', name: 'data', maxSize: 100000 },
			// [[iso, views, likes, comments], ...], appended only when one moved.
			{ type: 'json', name: 'history', maxSize: 500000 },
			{ type: 'date', name: 'fetched_at' },
			...stamps
		],
		indexes: [
			'CREATE UNIQUE INDEX `idx_post_stats_post` ON `post_stats` (`platform`, `post_id`)',
			'CREATE INDEX `idx_post_stats_account` ON `post_stats` (`account`)'
		]
	},
	{
		// The people using flock (users.ts). No logins: a browser is named once
		// and says whose it is, and each user's own settings live in
		// `app_settings` under keys ending in the user's id. Declared before
		// `devices`, whose relation names it.
		name: 'profiles',
		type: 'base',
		...RULES,
		fields: [
			{ type: 'text', name: 'name', required: true, max: 60 },
			// Lower-cased form, so "Sam" and "sam" collide — devices.key's trick.
			{ type: 'text', name: 'key', required: true, max: 60 },
			...stamps
		],
		indexes: ['CREATE UNIQUE INDEX `idx_profiles_key` ON `profiles` (`key`)']
	},
	{
		// Claimed device names. A browser writes one row here when it is named;
		// the unique index on `key` is what actually prevents two machines
		// sharing a name, since a check-then-write would race.
		name: 'devices',
		type: 'base',
		...RULES,
		fields: [
			{ type: 'text', name: 'name', required: true, max: 120 },
			// Lower-cased form, so "Studio PC" and "studio pc" collide.
			{ type: 'text', name: 'key', required: true, max: 120 },
			// Whose browser it is. Not cascading: deleting a user empties it, and
			// the browser is asked again on its next visit — its name stays, as
			// the Log's rows name it.
			{ type: 'relation', name: 'user', collection: 'profiles', maxSelect: 1, cascadeDelete: false },
			...stamps
		],
		indexes: ['CREATE UNIQUE INDEX `idx_devices_key` ON `devices` (`key`)']
	},
	{
		name: 'activity_log',
		type: 'base',
		...RULES,
		fields: [
			{
				type: 'select',
				name: 'category',
				maxSelect: 1,
				values: ['upload', 'calendar', 'settings']
			},
			{ type: 'text', name: 'action', required: true, max: 200 },
			{ type: 'text', name: 'detail', max: 2000 },
			// Browsers cannot read the OS hostname, so this is the name the user
			// gave this browser (stored per-device in localStorage).
			{ type: 'text', name: 'device', max: 120 },
			// The upload_jobs id a row is about, as plain text: a relation would
			// be emptied when the job is deleted, and the log outlives jobs.
			{ type: 'text', name: 'job', max: 20 },
			// On an upload's own row: everything that was confirmed (uploadrecord.ts).
			{ type: 'json', name: 'data', maxSize: 1000000 },
			...stamps
		],
		indexes: [
			'CREATE INDEX `idx_activity_log_created` ON `activity_log` (`created`)',
			'CREATE INDEX `idx_activity_log_category` ON `activity_log` (`category`)',
			'CREATE INDEX `idx_activity_log_job` ON `activity_log` (`job`)'
		]
	},
	{
		// The worker's console, line by line, for the Log screen's Worker tab.
		// Written only by the worker; pruned by it after 14 days, because unlike
		// activity_log this is diagnostics rather than an audit trail.
		name: 'worker_log',
		type: 'base',
		...RULES,
		fields: [
			{ type: 'text', name: 'message', required: true, max: 2000 },
			// One random id per worker start, to tell runs apart.
			{ type: 'text', name: 'run', max: 20 },
			// The upload_jobs id the line was printed for, when it was.
			{ type: 'text', name: 'job', max: 20 },
			...stamps
		],
		indexes: [
			'CREATE INDEX `idx_worker_log_created` ON `worker_log` (`created`)',
			'CREATE INDEX `idx_worker_log_job` ON `worker_log` (`job`)'
		]
	},
	{
		name: 'app_settings',
		type: 'base',
		...RULES,
		fields: [
			{ type: 'text', name: 'key', required: true, max: 100 },
			{ type: 'json', name: 'value', maxSize: 200000 },
			...stamps
		],
		indexes: ['CREATE UNIQUE INDEX `idx_app_settings_key` ON `app_settings` (`key`)']
	}
];

async function existing() {
	const res = await api('/api/collections?perPage=200');
	return new Map(res.items.map((c) => [c.name, c]));
}

async function run() {
	let map = await existing();

	for (const def of collections) {
		// A relation field needs the *id* of its target collection, which only
		// exists once that collection has been created — hence the order of the
		// list above. `collection` names it here and is not sent to PocketBase.
		const fields = def.fields.map((f) => {
			if (f.type !== 'relation') return f;
			const { collection, ...rest } = f;
			const target = map.get(collection);
			if (!target) throw new Error(`${collection} must be declared before ${def.name}`);
			return { ...rest, collectionId: target.id };
		});

		const payload = { ...def, fields };
		const current = map.get(def.name);

		if (!current) {
			const created = await api('/api/collections', {
				method: 'POST',
				body: JSON.stringify(payload)
			});
			map.set(created.name, created);
			console.log(`created  ${def.name}`);
		} else {
			// Preserve field ids so PATCH updates columns instead of dropping and
			// recreating them (which would discard the data in them).
			const byName = new Map(current.fields.map((f) => [f.name, f]));
			payload.fields = fields.map((f) => {
				const prev = byName.get(f.name);
				return prev ? { ...f, id: prev.id } : f;
			});
			const updated = await api(`/api/collections/${current.id}`, {
				method: 'PATCH',
				body: JSON.stringify(payload)
			});
			map.set(updated.name, updated);
			console.log(`updated  ${def.name}`);
		}
	}

	console.log('\nSchema is up to date.');
}

run().catch((err) => {
	console.error(err.message);
	process.exit(1);
});
