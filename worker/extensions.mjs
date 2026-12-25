// Extensions: the worker's side of them (src/lib/extensions.ts is the
// page's, EXTENSIONS.md the guide). Every `.mjs` file in
// `src/extensions/worker/` — a gitignored folder, so whoever builds flock
// keeps their own — whose default export is `{ name, start(context) }` is
// started with a long-running worker, and named after its file: that name is
// the page half's too. *Runs in the background* in Settings → Extensions
// switches it, for everyone; what a profile shows is another switch. With the folder empty or absent this does nothing at all. Run from
// the checkout, the folder is read at the start (extensions-found.mjs); the
// bundle has the files built in instead (scripts/bundle-worker.mjs).

import { foundExtensions } from './extensions-found.mjs';

/** The background switches: `app_settings` / `extensions` = { off: [ids] } (src/lib/extensionswitch.ts). */
export const EXTENSIONS_KEY = 'extensions';

/** How often the switches are read again. */
const SWITCH_MS = 15_000;

/** Whether a module's default export is an extension. */
export function isExtension(value) {
	return Boolean(value && typeof value.name === 'string' && typeof value.start === 'function');
}

/** The ids switched off, from the row as stored; anything malformed reads as none. */
export function switchedOff(value) {
	return Array.isArray(value?.off) ? value.off.filter((id) => typeof id === 'string' && id) : [];
}

/**
 * The switches as this worker last read them. Until the first read works
 * nothing counts as on; after that a failed read keeps what holds.
 */
export function switches(pb) {
	let off = null;
	return {
		isOn: (id) => off !== null && !off.includes(id),
		async read() {
			try {
				off = switchedOff((await pb.getSetting(EXTENSIONS_KEY))?.value);
			} catch {
				// PocketBase away: asked again
			}
		}
	};
}

/**
 * Starts each extension with what it may use: the PocketBase client, the
 * config and the folder it lives in (for files of its own beside it), the
 * log, and `active()` — whether it is to work right now: it is switched on
 * and this worker does the publishing work, so a covering PC and the NAS
 * never both act. The two halves of that are `enabled()` and `publishing()`,
 * for one that has something to finish or tidy up after being switched off.
 * A failing start is said in the log and costs nothing else.
 */
export async function startExtensions(context, log) {
	let extensions = [];
	try {
		extensions = (await foundExtensions()).filter(({ extension }) => isExtension(extension));
	} catch (err) {
		log(`extensions could not be loaded: ${err.message.split('\n')[0]}`);
		return;
	}
	if (extensions.length === 0) return;
	const held = switches(context.pb);
	await held.read();
	setInterval(() => void held.read(), SWITCH_MS);
	const publishing = context.active;
	for (const { id, extension } of extensions) {
		const enabled = () => held.isOn(id);
		try {
			await extension.start({
				...context,
				enabled,
				publishing,
				active: () => enabled() && publishing(),
				log: (line) => log(`${extension.name}: ${line}`)
			});
			log(`extension started: ${extension.name}${enabled() ? '' : ' (switched off)'}`);
		} catch (err) {
			log(`extension ${extension.name} did not start: ${err.message.split('\n')[0]}`);
		}
	}
}
