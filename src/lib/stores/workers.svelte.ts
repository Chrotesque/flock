import { loadWorkerBeats, subscribeWorkerBeats } from '../repo';
import { keepSmall, keptSmall } from '../pagecache';
import { workerView, type WorkerBeats, type WorkerView } from '../workerstatus';

/**
 * The workers' heartbeats, live, for the sidebar.
 *
 * Realtime brings each beat in as it is written; the clock ticks on its own
 * so a worker that stops beating turns red without any write to say so. Until
 * the first read the last visit's beats say which workers there are, and
 * nothing about them.
 */
class WorkersStore {
	beats = $state<WorkerBeats>({});
	now = $state(Date.now());
	/** The beats were read since the page opened. */
	known = $state(false);
	view: WorkerView = $derived(workerView(this.beats, this.now, this.known));

	#started = false;
	/** The beats realtime brought, newer than any read under way. */
	#live: WorkerBeats = {};
	#reading = false;

	start(): void {
		if (this.#started) return;
		this.#started = true;
		this.beats = keptSmall<WorkerBeats>('workers') ?? {};
		void this.#read();
		subscribeWorkerBeats((role, beat) => {
			this.#live = { ...this.#live, [role]: beat };
			this.beats = { ...this.beats, [role]: beat };
			this.now = Date.now();
		});
		setInterval(() => {
			this.now = Date.now();
			if (!this.known) void this.#read();
		}, 5000);
	}

	/** Tried again with the clock until it works. */
	async #read() {
		if (this.#reading) return;
		this.#reading = true;
		try {
			const beats = await loadWorkerBeats();
			keepSmall('workers', beats);
			this.beats = { ...beats, ...this.#live };
			this.now = Date.now();
			this.known = true;
		} catch {
			// Not reached: the tiles stay grey.
		} finally {
			this.#reading = false;
		}
	}
}

export const workers = new WorkersStore();
