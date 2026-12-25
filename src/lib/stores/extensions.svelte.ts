import { pb } from '../pb';
import { setSetting } from '../repo';
import { logAction } from '../log';
import { EXTENSIONS_KEY, readOff, withSwitch } from '../extensionswitch';

/** The last known switches, so a page load does not start one that is off. */
const CACHE_KEY = 'flock.extensions.off';
const RETRY_MS = 5000;

function cached(): string[] | null {
	try {
		const stored = localStorage.getItem(CACHE_KEY);
		return stored ? readOff({ off: JSON.parse(stored) }) : null;
	} catch {
		return null;
	}
}

/**
 * The extensions' on/off switches (extensionswitch.ts), live. Until they are
 * known — read, or remembered by this browser — every extension counts as
 * off, so one switched off never runs for a moment first.
 */
class ExtensionSwitches {
	off = $state<string[] | null>(cached());
	/** Why the last switch was not saved; '' when it was. */
	error = $state('');

	isOn(id: string): boolean {
		return this.off !== null && !this.off.includes(id);
	}

	#set(off: string[]) {
		this.off = off;
		try {
			localStorage.setItem(CACHE_KEY, JSON.stringify(off));
		} catch {
			// a private window: read again on the next load
		}
	}

	async #read(): Promise<string[]> {
		const rows = await pb.collection('app_settings').getList(1, 1, { filter: `key="${EXTENSIONS_KEY}"` });
		return readOff(rows.items[0]?.value);
	}

	/** Reads the switches, again until it works, and follows them; returns how to stop. */
	start(): () => void {
		let stopped = false;
		let timer: ReturnType<typeof setTimeout> | null = null;
		const load = async () => {
			try {
				const off = await this.#read();
				if (!stopped) this.#set(off);
			} catch {
				if (!stopped) timer = setTimeout(load, RETRY_MS);
			}
		};
		void load();
		const sub = pb.collection('app_settings').subscribe('*', (e) => {
			if (e.record.key === EXTENSIONS_KEY) this.#set(e.action === 'delete' ? [] : readOff(e.record.value));
		});
		sub.catch(() => {});
		return () => {
			stopped = true;
			if (timer) clearTimeout(timer);
			void sub.then((unsubscribe) => unsubscribe()).catch(() => {});
		};
	}

	/** One write at a time: each reads what the one before it stored. */
	#writing: Promise<void> = Promise.resolve();

	/** Switches one for everyone; another browser's switch of another one is kept. */
	setOn(id: string, title: string, on: boolean): Promise<void> {
		this.#set(withSwitch(this.off ?? [], id, on));
		this.#writing = this.#writing.then(() => this.#save(id, title, on));
		return this.#writing;
	}

	async #save(id: string, title: string, on: boolean): Promise<void> {
		try {
			const off = withSwitch(await this.#read(), id, on);
			await setSetting(EXTENSIONS_KEY, { off });
			this.error = '';
			logAction('settings', `Extension: ${title} switched ${on ? 'on' : 'off'}`);
		} catch (err) {
			this.#set(withSwitch(this.off ?? [], id, !on));
			this.error = err instanceof Error ? err.message : String(err);
		}
	}
}

export const extensionSwitches = new ExtensionSwitches();
