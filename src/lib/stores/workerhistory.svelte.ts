import { pb } from '../pb';
import { keepSmall, keptSmall } from '../pagecache';
import type { Histories, HistoryItem } from '../workerentries';
import type { WorkerRole } from '../workerstatus';

const KEYS: Record<string, WorkerRole> = { worker_history_all: 'all', worker_history_nas: 'nas', worker_history_local: 'local' };

function itemsOf(value: unknown): HistoryItem[] {
	const items = (value as { items?: unknown } | null)?.items;
	return Array.isArray(items) ? items.filter((item) => item && typeof item.id === 'string' && typeof item.text === 'string') : [];
}

/**
 * What the workers did in the last 48 hours, live while the Worker page is
 * open; the last visit's list until the first read.
 */
class WorkerHistoryStore {
	items = $state.raw<Histories>({});
	known = $state(false);
	error = $state('');

	follow(): () => void {
		if (!this.known) this.items = keptSmall<Histories>('worker-history') ?? {};
		let open = true;
		const read = async () => {
			try {
				const res = await pb.collection('app_settings').getFullList({
					filter: Object.keys(KEYS)
						.map((key) => `key="${key}"`)
						.join(' || ')
				});
				if (!open) return;
				this.items = Object.fromEntries(res.map((row) => [KEYS[row.key], itemsOf(row.value)]));
				this.known = true;
				this.error = '';
				keepSmall('worker-history', this.items);
			} catch (err) {
				if (open) this.error = err instanceof Error ? err.message : String(err);
			}
		};
		void read();
		const sub = pb.collection('app_settings').subscribe('*', (e) => {
			const role = KEYS[e.record.key];
			if (role) this.items = { ...this.items, [role]: e.action === 'delete' ? [] : itemsOf(e.record.value) };
		});
		sub.catch(() => {});
		// Realtime can drop a write while a tab sleeps.
		const timer = setInterval(() => void read(), 60_000);
		window.addEventListener('focus', read);
		return () => {
			open = false;
			clearInterval(timer);
			window.removeEventListener('focus', read);
			void sub.then((stop) => stop()).catch(() => {});
		};
	}
}

export const workerHistory = new WorkerHistoryStore();
