import { pb } from '../pb';
import { keepSmall, keptSmall } from '../pagecache';
import { loadProjectTargets, readSetting, subscribeTargets } from '../repo';
import { PLACES_KEY, projectsOf, readPlaces, targetKey, type Places, type ProjectInfo, type ProjectTarget } from '../projectrows';

/**
 * The brands' projects (projectrows.ts): where single posts were put, and —
 * once a page asks — the posts projects are made of, for naming one on the
 * Upload page and in Move to…. Written by repo.ts' `moveToProject`; read live.
 */
class ProjectPlacesStore {
	places = $state<Places>({});
	targets = $state.raw<ProjectTarget[]>([]);
	/** The posts were read, so "no such project" can be believed. */
	ready = $state(false);
	error = $state('');
	#loaded = false;

	async load(force = false) {
		if (this.#loaded && !force) return;
		this.#loaded = true;
		if (!force) this.places = readPlaces(keptSmall(PLACES_KEY));
		const stored = await readSetting(PLACES_KEY).catch((err) => {
			this.#loaded = false;
			throw err;
		});
		this.places = readPlaces(stored);
		keepSmall(PLACES_KEY, stored);
	}

	async loadTargets() {
		try {
			this.targets = await loadProjectTargets();
			this.ready = true;
			this.error = '';
		} catch (err) {
			this.error = err instanceof Error ? err.message : String(err);
		}
	}

	/** Reads both and follows them while a page needs to name projects. Returns the stop. */
	follow(): () => void {
		void this.load().catch(() => {});
		void this.loadTargets();
		let timer: ReturnType<typeof setTimeout> | undefined;
		const stop = subscribeTargets(() => {
			clearTimeout(timer);
			timer = setTimeout(() => void this.loadTargets(), 800);
		});
		const stopPlaces = this.subscribe();
		return () => {
			clearTimeout(timer);
			stop();
			stopPlaces();
		};
	}

	/** Follows the single posts' places. Returns the unsubscribe. */
	subscribe(): () => void {
		const sub = pb.collection('app_settings').subscribe('*', (e) => {
			if (e.record.key === PLACES_KEY) this.places = readPlaces(e.action === 'delete' ? null : e.record.value);
		});
		sub.catch(() => {});
		return () => void sub.then((unsubscribe) => unsubscribe()).catch(() => {});
	}

	of(brand: string): ProjectInfo[] {
		return projectsOf(this.targets, this.places, brand);
	}

	/** Where one of flock's posts was put on its own, if it was. */
	placeOf(targetId: string) {
		return this.places[targetKey(targetId)];
	}
}

export const projectPlaces = new ProjectPlacesStore();
