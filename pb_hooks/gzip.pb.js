/// <reference path="../pb_data/types.d.ts" />

/**
 * Sends what PocketBase answers compressed: the numbers flock reads are text
 * that shrinks to about a fifth, which is what the time over Tailscale or a
 * phone goes into. Lists and single records of the API only — realtime is a
 * stream whose lines must leave at once, and files are compressed already.
 *
 * Copied into the instance's pb_hooks; PocketBase restarts by itself
 * when a file there changes.
 */
routerUse((e) => {
	const path = e.request.url.path;
	if (e.request.method !== 'GET' || !/^\/api\/collections\/[^/]+\/records/.test(path)) return e.next();
	return $apis.gzip().func(e);
});
