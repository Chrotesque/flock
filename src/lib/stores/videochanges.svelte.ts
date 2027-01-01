import { listRecentChanges, requestCover, requestInstagramDelete, requestPrivacy, subscribeVideoChanges, type ChangeAsk } from '../repo';
import { REFUSED_SHOWN_MS } from '../retitle';
import { pulledVideos, type Privacy, type VideoChange } from '../videochanges';

/**
 * The changes to posts that are out (videochanges.ts) of the last day or so,
 * and every one of a video's visibility: which videos were taken private is
 * read from those. Live while the Dashboard is open, as the worker answers.
 */
class VideoChanges {
	rows = $state<VideoChange[]>([]);
	/** The YouTube videos last made private from flock. */
	pulled = $derived(pulledVideos(this.rows));

	async load() {
		const rows = await listRecentChanges(new Date(Date.now() - REFUSED_SHOWN_MS - 60 * 60_000));
		if (rows) this.rows = rows;
	}

	/** Throws when it could not be asked; the row is in at once. */
	async setPrivacy(ask: ChangeAsk, privacy: Privacy, minutes = 0): Promise<VideoChange> {
		return this.#put(await requestPrivacy(ask, privacy, minutes), 'create');
	}

	async setCover(ask: ChangeAsk, file: File): Promise<VideoChange> {
		return this.#put(await requestCover(ask, file), 'create');
	}

	async deleteInstagram(ask: ChangeAsk): Promise<VideoChange> {
		return this.#put(await requestInstagramDelete(ask), 'create');
	}

	subscribe(): () => void {
		return subscribeVideoChanges((row, action) => this.#put(row, action));
	}

	#put(row: VideoChange, action: string): VideoChange {
		const rest = this.rows.filter((r) => r.id !== row.id);
		this.rows = action === 'delete' ? rest : [...rest, row];
		return row;
	}
}

export const videoChanges = new VideoChanges();
