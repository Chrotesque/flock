import { pb } from '../pb';
import { setSetting } from '../repo';
import { keepSmall, keptSmall } from '../pagecache';
import { deviceName, logAction } from '../log';
import { commentOf, commentsByPost, readComments, withComment, type VideoComment } from '../videocomments';

const KEY = 'video_comments';

/** The stored comments. Throws when they cannot be read, so a write never replaces them with less. */
async function readStored(): Promise<VideoComment[]> {
	const page = await pb.collection('app_settings').getList(1, 1, { filter: `key="${KEY}"` });
	return readComments(page.items[0]?.value);
}

/** The Dashboard's comments (videocomments.ts), shared by every profile and live. */
class VideoComments {
	list = $state.raw<VideoComment[]>([]);
	#byPost = $derived(commentsByPost(this.list));

	async load() {
		if (this.list.length === 0) this.list = readComments(keptSmall(KEY));
		const stored = await readStored();
		this.list = stored;
		keepSmall(KEY, { comments: stored });
	}

	of(keys: string[]): VideoComment | null {
		return commentOf(this.#byPost, keys);
	}

	/** Writes a video's comment, or takes it off with empty text; merged with the stored ones first. Throws when it was not saved. */
	async set(keys: string[], text: string, title: string) {
		const stored = await readStored();
		const before = commentOf(commentsByPost(stored), keys);
		const next = withComment(stored, keys, text, deviceName(), new Date().toISOString());
		await setSetting(KEY, { comments: next });
		this.list = next;
		const after = commentOf(commentsByPost(next), keys);
		if (after) logAction('upload', before ? 'Changed a comment' : 'Commented on a video', `${title}: “${after.text}”`);
		else if (before) logAction('upload', 'Deleted a comment', `${title}: “${before.text}”`);
	}

	/** Changes made in another browser, live. Returns the unsubscribe. */
	subscribe(): () => void {
		const sub = pb.collection('app_settings').subscribe('*', (e) => {
			if (e.record.key === KEY) this.list = e.action === 'delete' ? [] : readComments(e.record.value);
		});
		sub.catch(() => {});
		return () => void sub.then((unsubscribe) => unsubscribe()).catch(() => {});
	}
}

export const videoComments = new VideoComments();
