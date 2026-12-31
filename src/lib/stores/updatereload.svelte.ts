import { appUpdate } from './appupdate.svelte';
import { draft } from './draft.svelte';

/**
 * The press on "Update available!", in the sidebar and on a phone's Settings.
 * An upload going up holds it — the reload would cut it off — and an upload
 * being composed is in memory only, so then it takes a second press within
 * three seconds (`armed`).
 */
class UpdateReload {
	armed = $state(false);
	#timer: ReturnType<typeof setTimeout> | null = null;

	press() {
		if (appUpdate.uploading) return;
		if (draft.hasContent && !this.armed) {
			this.armed = true;
			if (this.#timer) clearTimeout(this.#timer);
			this.#timer = setTimeout(() => (this.armed = false), 3000);
			return;
		}
		location.reload();
	}
}

export const updateReload = new UpdateReload();
