import { pb } from '../pb';
import { readSetting, setSetting } from '../repo';
import { currentUserId, logAction } from '../log';
import { userSettingKey } from '../users';
import { EXTENSIONS_KEY, readOff, withSwitch } from '../extensionswitch';

const RETRY_MS = 5000;

/**
 * One list of switches (extensionswitch.ts), live and remembered by this
 * browser. Until it is known everything counts as off, so an extension
 * switched off never runs for a moment first.
 */
class Switches {
	off = $state<string[] | null>(null);

	/** The setting's key now, '' while there is none (no profile yet). */
	#key: () => string;
	#cacheKey: string;
	/** What the Log says after the extension's name. */
	#words: (on: boolean) => string;

	constructor(key: () => string, cacheKey: string, words: (on: boolean) => string) {
		this.#key = key;
		this.#cacheKey = cacheKey;
		this.#words = words;
		this.off = this.#cached();
	}

	isOn(id: string): boolean {
		return this.off !== null && !this.off.includes(id);
	}

	/** Remembered with its key, so another profile's switches are never taken for this one's. */
	#cached(): string[] | null {
		try {
			const stored = JSON.parse(localStorage.getItem(this.#cacheKey) ?? 'null');
			return stored?.key && stored.key === this.#key() ? readOff(stored) : null;
		} catch {
			return null;
		}
	}

	#set(off: string[]) {
		this.off = off;
		try {
			localStorage.setItem(this.#cacheKey, JSON.stringify({ key: this.#key(), off }));
		} catch {
			// a private window: read again on the next load
		}
	}

	async #read(key: string): Promise<string[]> {
		return readOff(await readSetting(key));
	}

	#timer: ReturnType<typeof setTimeout> | null = null;

	/** Reads them, again until it works; an answer for a key no longer in use is dropped. */
	async load(): Promise<void> {
		this.stop();
		const key = this.#key();
		if (!key) return;
		try {
			const off = await this.#read(key);
			if (key === this.#key()) this.#set(off);
		} catch {
			if (key === this.#key()) this.#timer = setTimeout(() => void this.load(), RETRY_MS);
		}
	}

	stop() {
		if (this.#timer) clearTimeout(this.#timer);
		this.#timer = null;
	}

	/** The key names another row now: what this browser remembers of it, then the row. */
	reset() {
		this.off = this.#cached();
		void this.load();
	}

	/** A row of `app_settings` changed. */
	follow(key: string, value: unknown) {
		if (key && key === this.#key()) this.#set(readOff(value));
	}

	/** One write at a time: each reads what the one before it stored. */
	#writing: Promise<string> = Promise.resolve('');

	/** Switches one, keeping another browser's switch of another one; answers why it was not saved, '' when it was. */
	setOn(id: string, title: string, on: boolean): Promise<string> {
		const key = this.#key();
		if (!key) return Promise.resolve('Pick a profile first.');
		this.#set(withSwitch(this.off ?? [], id, on));
		this.#writing = this.#writing.then(async () => {
			try {
				await setSetting(key, { off: withSwitch(await this.#read(key), id, on) });
				logAction('settings', `Extension: ${title} ${this.#words(on)}`);
				return '';
			} catch (err) {
				if (key === this.#key()) this.#set(withSwitch(this.off ?? [], id, !on));
				return err instanceof Error ? err.message : String(err);
			}
		});
		return this.#writing;
	}
}

/**
 * The extensions' two switches: whether this browser's profile shows one, and
 * whether its background work (the worker's half) runs, for everyone.
 */
class ExtensionSwitches {
	/** TEMPORARY, for the sidebar's Jestr switch: not shown in this tab until it is loaded again. Nothing is saved. */
	aside = $state<string[]>([]);

	shown = new Switches(
		() => (currentUserId() ? userSettingKey('extensions', currentUserId()) : ''),
		'flock.extensions.shown',
		(on) => (on ? 'shown' : 'hidden')
	);
	background = new Switches(
		() => EXTENSIONS_KEY,
		'flock.extensions.background',
		(on) => `switched ${on ? 'on' : 'off'} in the background, for everyone`
	);

	/** Reads both and follows them; returns how to stop. */
	start(): () => void {
		void this.shown.load();
		void this.background.load();
		const sub = pb.collection('app_settings').subscribe('*', (e) => {
			const value = e.action === 'delete' ? null : e.record.value;
			this.shown.follow(String(e.record.key), value);
			this.background.follow(String(e.record.key), value);
		});
		sub.catch(() => {});
		return () => {
			this.shown.stop();
			this.background.stop();
			void sub.then((unsubscribe) => unsubscribe()).catch(() => {});
		};
	}

	/** This browser is on another profile now, or its settings were replaced. */
	profileChanged() {
		this.shown.reset();
	}
}

export const extensionSwitches = new ExtensionSwitches();
