import { getSetting } from '../repo';
import { readStorageUsage, type StorageUsage } from '../trialreel';

/** What the worker's online storage holds and has been asked this month (worker/storage.mjs), as last read. */
class StorageUsageStore {
	value = $state<StorageUsage | null>(null);

	async load() {
		try {
			this.value = readStorageUsage(await getSetting<unknown>('storage_usage', null), Date.now());
		} catch {
			// Kept as it was; null says nothing either way.
		}
	}

	/** Why a reel Instagram has to fetch — a trial, one with the Paid partnership label — cannot go out as things stand, or ''. */
	get missing(): string {
		if (!this.value) return '';
		if (!this.value.ready) return 'The worker has no online storage set up, so this reel will fail: run pnpm worker:auth --storage.';
		return this.value.error ? `The online storage has a problem: ${this.value.error}` : '';
	}
}

export const storageUsage = new StorageUsageStore();
