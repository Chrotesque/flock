import { pb } from '../pb';
import { keepSmall, keptSmall } from '../pagecache';
import { readSetting } from '../repo';
import { GONE_KEY, NONE_GONE, readGone, withReplacedGone, type GonePosts } from '../goneposts';
import { NONE_REPLACED, REPLACED_KEY, readReplaced, type ReplacedPosts } from '../replacepost';

/**
 * The posts gone from their platforms (goneposts.ts), as the worker writes
 * them, arriving live, and the reels replaced on the Dashboard (replacepost.ts).
 * Read-only here.
 */
class GonePostsStore {
	#gone = $state<GonePosts>(NONE_GONE);
	#replaced = $state<ReplacedPosts>(NONE_REPLACED);
	posts = $derived(withReplacedGone(this.#gone, this.#replaced));
	#loaded = false;

	async load(force = false) {
		if (this.#loaded && !force) return;
		this.#loaded = true;
		if (!force) {
			this.#gone = readGone(keptSmall(GONE_KEY));
			this.#replaced = readReplaced(keptSmall(REPLACED_KEY));
		}
		const [stored, replaced] = await Promise.all([readSetting(GONE_KEY), readSetting(REPLACED_KEY)]).catch((err) => {
			this.#loaded = false;
			throw err;
		});
		this.#gone = readGone(stored);
		keepSmall(GONE_KEY, stored);
		this.#replaced = readReplaced(replaced);
		keepSmall(REPLACED_KEY, replaced);
	}

	/** Returns the unsubscribe. */
	subscribe(): () => void {
		const sub = pb.collection('app_settings').subscribe('*', (e) => {
			if (e.record.key === GONE_KEY) this.#gone = readGone(e.action === 'delete' ? null : e.record.value);
			if (e.record.key === REPLACED_KEY) this.#replaced = readReplaced(e.action === 'delete' ? null : e.record.value);
		});
		sub.catch(() => {});
		return () => void sub.then((unsubscribe) => unsubscribe()).catch(() => {});
	}
}

export const gonePosts = new GonePostsStore();
