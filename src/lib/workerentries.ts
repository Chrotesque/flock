/**
 * The Worker page's list (the user's design, 29 Dec 2026): an entry per task
 * — a reel uploaded at noon and published at six are two — newest first, for
 * 48 hours. What is in hand comes from the heartbeats' `doing`, what ended
 * from each worker's `worker_history_<role>` row (worker/taskhistory.mjs).
 */
import type { DashTarget } from './dashboard';
import type { PlatformId } from './types';
import type { WorkerBeats, WorkerRole, WorkerTask } from './workerstatus';
import { isAlive } from './workerstatus';

/** Mirrors KEEP_MS in worker/taskhistory.mjs. */
export const KEEP_MS = 48 * 3_600_000;

/** How a task ended; worker/taskhistory.mjs says what each means. */
export type EndState = 'done' | 'failed' | 'retry' | 'checking' | 'interrupted' | 'stopped';

export interface HistoryItem {
	id: string;
	text: string;
	job?: string;
	platform?: PlatformId;
	startedAt?: string;
	endedAt: string;
	state: EndState;
	error?: string;
	note?: string;
	/** When the platform puts it out, for a post it holds. */
	release?: string;
	/** Tries this entry stands for, from the second on. */
	tries?: number;
}

export type Histories = Partial<Record<WorkerRole, HistoryItem[]>>;

export interface WorkerEntry {
	id: string;
	role: WorkerRole;
	state: EndState | 'working' | 'held';
	/** What it did or does: "Uploaded to Instagram, ahead of its slot". */
	what: string;
	/** The video it is about; '' when `what` says it all. */
	title: string;
	job?: string;
	/** The brand's id, when the post is still known. */
	brand: string;
	platform?: PlatformId;
	/** 0–100, while bytes go up. */
	progress?: number;
	/** The line beside it. */
	words: string;
	/** Started, in ms: the order, and the time shown. */
	at: number;
	/** How long it took; null while it runs. */
	took: number | null;
}

const PAST: Record<string, string> = {
	Publishing: 'Published',
	Uploading: 'Uploaded',
	Copying: 'Copied',
	Filing: 'Filed',
	Deleting: 'Deleted',
	Moving: 'Moved',
	Releasing: 'Released',
	Editing: 'Edited',
	Renaming: 'Renamed'
};

/** `Publishing to TikTok: "Hello"` as what and title; a text without a title is all `what`. */
export function splitText(text: string): { what: string; title: string } {
	const match = /^([^":]+): "([\s\S]*?)"?$/.exec(text);
	return match ? { what: match[1], title: match[2] } : { what: text, title: '' };
}

/** "Uploading to …" as "Uploaded to …"; a post its platform still holds was uploaded, not published. */
export function pastWords(what: string, held = false): string {
	const first = what.split(' ', 1)[0];
	const past = held && first === 'Publishing' ? 'Uploaded' : PAST[first];
	return past ? past + what.slice(first.length) : what;
}

/** "48 s", "3 min", "1 h 5 min". */
export function tookWords(ms: number): string {
	const seconds = Math.max(1, Math.round(ms / 1000));
	if (seconds < 90) return `${seconds} s`;
	const minutes = Math.round(seconds / 60);
	return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
}

const ms = (iso: string | undefined) => Date.parse(iso ?? '');

function runningWords(task: WorkerTask, held: boolean, clock: (iso: string) => string): string {
	if (held) return `Held for its slot · out at ${clock(task.until!)}`;
	const words = [task.progress === undefined ? 'Working' : task.progress >= 100 ? '100% · processing' : `${Math.round(task.progress)}%`];
	if (task.tries && task.tries.n > 1) words.push(`try ${task.tries.n}${task.tries.max ? ` of ${task.tries.max}` : ''}`);
	return words.join(' · ');
}

function endedWords(item: HistoryItem, post: DashTarget | undefined, now: number, clock: (iso: string) => string): string {
	const tried = item.tries && item.tries > 1 ? `${item.tries} tries` : '';
	switch (item.state) {
		case 'done': {
			const due = ms(item.release);
			const out = Number.isFinite(due) ? `${due > now ? 'Goes out' : 'Went out'} ${clock(item.release!)}` : 'Done';
			return [out, tried, item.note].filter(Boolean).join(' · ');
		}
		case 'retry': {
			const next = post?.prep?.nextTryAt;
			const when = next && ms(next) > now ? `next try ${clock(next)}` : 'trying again soon';
			return [`Refused${tried ? ` · ${tried}` : ''}`, when, item.error].filter(Boolean).join(' · ');
		}
		case 'checking':
			return ['Asking the platform whether it went out', item.error].filter(Boolean).join(' · ');
		case 'interrupted':
			return 'Interrupted: the worker stopped in the middle';
		case 'stopped':
			return item.note || 'Stopped';
		default:
			return ['Failed', tried, item.error].filter(Boolean).join(' · ');
	}
}

/** Every task of the last 48 hours, the newest on top. */
export function workerEntries(
	beats: WorkerBeats,
	histories: Histories,
	targets: DashTarget[],
	now: number,
	clock: (iso: string) => string
): WorkerEntry[] {
	const entries: WorkerEntry[] = [];
	const postOf = (item: { job?: string; platform?: PlatformId }) =>
		item.job ? (targets.find((t) => t.job === item.job && t.platform === item.platform) ?? targets.find((t) => t.job === item.job)) : undefined;

	for (const role of ['nas', 'local', 'all'] as const) {
		const history = histories[role] ?? [];
		const ended = new Set(history.map((item) => item.id));
		const beat = beats[role];
		const running = isAlive(beat, now) ? (beat?.doing ?? []).filter((task) => !task.id || !ended.has(task.id)) : [];

		running.forEach((task, i) => {
			const { what, title } = splitText(task.text);
			const post = postOf(task);
			const held = ms(task.until) > now && task.progress === undefined && !task.tries;
			entries.push({
				id: task.id ?? `${role}:${i}:${task.text}`,
				role,
				state: held ? 'held' : 'working',
				what,
				title: (title && post?.jobTitle) || title,
				...(task.job ? { job: task.job } : {}),
				brand: post?.brand ?? '',
				...(task.platform ? { platform: task.platform } : {}),
				...(task.progress === undefined ? {} : { progress: task.progress }),
				words: runningWords(task, held, clock),
				// A worker from before 0.29.0 does not say when it began.
				at: ms(task.startedAt) || now,
				took: null
			});
		});

		for (const item of history) {
			const end = ms(item.endedAt);
			if (!(now - end < KEEP_MS)) continue;
			const post = postOf(item);
			let state = item.state;
			if (state === 'retry') {
				// The next try is under way: its own entry stands for both.
				if (running.some((task) => task.job === item.job && task.platform === item.platform && task.text === item.text)) continue;
				// Nothing tries it any more (deleted, or given up meanwhile).
				if (item.platform && !(post?.platform === item.platform && post.status === 'pending')) state = 'failed';
			}
			const { what, title } = splitText(item.text);
			const start = ms(item.startedAt) || end;
			entries.push({
				id: item.id,
				role,
				state,
				what: state === 'done' ? pastWords(what, Boolean(item.release)) : what,
				title: (title && post?.jobTitle) || title,
				...(item.job ? { job: item.job } : {}),
				brand: post?.brand ?? '',
				...(item.platform ? { platform: item.platform } : {}),
				words: endedWords({ ...item, state }, post, now, clock),
				at: start,
				took: end - start
			});
		}
	}
	return entries.sort((a, b) => b.at - a.at);
}
