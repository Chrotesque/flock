import { pb } from '../pb';
import { getSetting } from '../repo';
import { GONE_KEY, NONE_GONE, readGone, type GonePosts } from '../goneposts';

/**
 * The posts gone from their platforms (goneposts.ts), as the worker writes
 * them, arriving live. Read-only here: only the worker's stats passes decide.
 */
class GonePostsStore {
	posts = $state<GonePosts>(NONE_GONE);
	#loaded = false;

	async load(force = false) {
		if (this.#loaded && !force) return;
		this.#loaded = true;
		this.posts = readGone(await getSetting<unknown>(GONE_KEY, null));
	}

	/** Returns the unsubscribe. */
	subscribe(): () => void {
		const sub = pb.collection('app_settings').subscribe('*', (e) => {
			if (e.record.key === GONE_KEY) this.posts = readGone(e.action === 'delete' ? null : e.record.value);
		});
		sub.catch(() => {});
		return () => void sub.then((unsubscribe) => unsubscribe()).catch(() => {});
	}
}

export const gonePosts = new GonePostsStore();
