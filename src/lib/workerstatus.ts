// What the sidebar says about the worker(s), from their heartbeats.
//
// Each running worker writes `app_settings` / `worker_<role>` every 15 s
// (worker/heartbeat.mjs). A setup without a NAS runs one `all` worker and gets
// one dot; a split setup runs a `local` worker on the PC and a `nas` one and
// gets two, PC left, NAS right. Which it is follows from the newest heartbeat
// seen, so switching setups needs no setting. When the NAS worker is down the
// PC one covers its work, and its dot says so in a colour of its own.

export type WorkerRole = 'all' | 'nas' | 'local';

export interface WorkerTask {
	text: string;
	/** For a release the worker is holding until its slot. */
	until?: string;
	/** The upload a publish is for, and the platform (since 0.21.5). */
	job?: string;
	platform?: import('./types').PlatformId;
	/** How far its upload has got, 0–100 (worker/taskscope.mjs). */
	progress?: number;
	/** The try it is on, and the most it makes (0: no fixed most). */
	tries?: { n: number; max: number };
}

export interface WorkerBeat {
	role: WorkerRole;
	run?: string;
	pid?: number;
	host?: string;
	/** The worker's build, since 0.13.4; 'dev' when run from a checkout. */
	version?: string;
	startedAt?: string;
	beatAt: string;
	covering?: boolean;
	waiting?: boolean;
	doing?: WorkerTask[];
	stoppedAt?: string;
}

export type WorkerBeats = Partial<Record<WorkerRole, WorkerBeat | null>>;

/** `unknown`: no heartbeat read yet since the page opened. */
export type DotState = 'up' | 'down' | 'covering' | 'unknown';

export interface WorkerDot {
	role: WorkerRole;
	state: DotState;
	title: string;
}

export interface WorkerView {
	dots: WorkerDot[];
	lines: WorkerTask[];
	/** The tasks in hand of the workers running (To finish's Worker section). */
	tasks: WorkerTask[];
	/** What is said beside them: covering, waiting, idle, not running. */
	notes: string[];
}

/** Mirrors STALE_MS in worker/roles.mjs: three missed beats and it is down. */
export const STALE_MS = 45_000;

const NAMES: Record<WorkerRole, string> = { all: 'Worker', local: 'PC worker', nas: 'NAS worker' };

function time(iso: string | undefined): number {
	const t = iso ? Date.parse(iso) : NaN;
	return Number.isFinite(t) ? t : NaN;
}

export function isAlive(beat: WorkerBeat | null | undefined, now: number): boolean {
	if (!beat || beat.stoppedAt) return false;
	const at = time(beat.beatAt);
	return Number.isFinite(at) && now - at < STALE_MS;
}

/**
 * The machine Settings' folder dialog opens on: the PC worker's (or a lone
 * `all` worker's), whichever browser asked — null with neither running. The
 * name is the machine's own, from its heartbeat, which is not the device
 * name a browser claimed.
 */
export function dialogHost(beats: WorkerBeats, now: number): string | null {
	for (const role of ['local', 'all'] as const) {
		const beat = beats[role];
		if (isAlive(beat, now)) return beat?.host || 'the PC the worker runs on';
	}
	return null;
}

/** "just now", "4 min ago", "3 h ago", "2 d ago". */
export function ago(ms: number): string {
	const minutes = Math.floor(ms / 60_000);
	if (minutes < 1) return 'just now';
	if (minutes < 60) return `${minutes} min ago`;
	const hours = Math.floor(minutes / 60);
	if (hours < 48) return `${hours} h ago`;
	return `${Math.floor(hours / 24)} d ago`;
}

export interface WorkerTile {
	name: string;
	look: 'up' | 'off' | 'down' | 'covering' | 'unknown';
	/** Said instead of the dot: green while it runs, red for a PC that is off, grey until it is read; '' for those. */
	word: string;
}

/**
 * A worker's tile in the sidebar. A PC that is off is an everyday thing
 * (a red dot); only the worker that publishes turns its whole tile red.
 */
export function tileOf(dot: WorkerDot): WorkerTile {
	const name = { all: 'Worker', local: 'PC', nas: 'NAS' }[dot.role];
	if (dot.state === 'covering') return { name, look: 'covering', word: 'Covering' };
	if (dot.state === 'up' || dot.state === 'unknown') return { name, look: dot.state, word: '' };
	return dot.role === 'local' ? { name, look: 'off', word: '' } : { name, look: 'down', word: 'Down' };
}

/** The work in hand as one short line, the upload under way first; '' when there is none. */
export function workWords(tasks: WorkerTask[], now: number): string {
	if (tasks.length === 0) return '';
	const task = tasks.find((t) => t.progress !== undefined) ?? tasks[0];
	let words = task.text;
	if (task.progress !== undefined) words = `${words.replace(/^Publishing to /, 'Uploading to ')} ${Math.round(task.progress)}%`;
	else if (task.until && Date.parse(task.until) > now) {
		words += ` · out at ${new Date(task.until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
	}
	return tasks.length > 1 ? `${words} · ${tasks.length - 1} more` : words;
}

function lastSeen(beat: WorkerBeat): number {
	return Math.max(time(beat.beatAt), time(beat.stoppedAt)) || time(beat.beatAt);
}

function dot(role: WorkerRole, beat: WorkerBeat | null | undefined, now: number): WorkerDot {
	const name = NAMES[role];
	// Which copy runs where: a PC worker is carried over by hand, and an old
	// one still running looks the same as the new one otherwise.
	const build = beat?.version ? ` (${beat.version === 'dev' ? 'dev' : `v${beat.version}`})` : '';
	const on = beat?.host ? ` on ${beat.host}${build}` : build;
	if (!beat) return { role, state: 'down', title: `${name}: never seen` };
	if (!isAlive(beat, now)) {
		return { role, state: 'down', title: `${name}${on}: not running, last seen ${ago(now - lastSeen(beat))}` };
	}
	if (role === 'local' && beat.covering) {
		return { role, state: 'covering', title: `${name}${on}: running, and doing the NAS worker's work too` };
	}
	if (role === 'nas' && beat.waiting) {
		return { role, state: 'up', title: `${name}${on}: running, waiting for the PC worker to hand over` };
	}
	return { role, state: 'up', title: `${name}${on}: running` };
}

/**
 * With `known` false the beats are the last visit's: they say which workers
 * there are, but nothing about how they are now, so none is called down.
 */
export function workerView(beats: WorkerBeats, now: number, known = true): WorkerView {
	const present = (Object.values(beats).filter(Boolean) as WorkerBeat[]).sort(
		(a, b) => lastSeen(b) - lastSeen(a)
	);
	const newest = present[0];
	const split = Boolean(newest && newest.role !== 'all');

	const roles: WorkerRole[] = split ? ['local', 'nas'] : ['all'];
	if (!known) {
		const dots = roles.map((role): WorkerDot => ({ role, state: 'unknown', title: `${NAMES[role]}: not read yet` }));
		return { dots, lines: [], tasks: [], notes: [] };
	}
	const dots = roles.map((role) => dot(role, beats[role], now));

	const alive = roles.map((role) => beats[role]).filter((b): b is WorkerBeat => isAlive(b, now));
	if (alive.length === 0) {
		const text = newest ? `Not running · last seen ${ago(now - lastSeen(newest))}` : 'Not running';
		return { dots, lines: [{ text }], tasks: [], notes: [text] };
	}

	const lines: WorkerTask[] = [];
	const local = beats.local;
	const nas = beats.nas;
	if (split && isAlive(local, now) && local?.covering) lines.push({ text: 'PC covering for the NAS' });
	if (split && isAlive(nas, now) && nas?.waiting) lines.push({ text: 'NAS waiting for the PC to hand over' });
	const notes = lines.map((line) => line.text);
	const tasks = alive.flatMap((beat) => beat.doing ?? []);
	lines.push(...tasks);
	if (lines.length === 0) lines.push({ text: 'Idle' });
	if (tasks.length === 0) notes.push('Idle');
	return { dots, lines, tasks, notes };
}
