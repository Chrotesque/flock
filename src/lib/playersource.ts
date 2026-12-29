import { loadPlayerJob, loadStoredPlayer, playerJobFileUrl } from './repo';
import { previewCheckUrl, previewVideoUrl } from './preview';
import { NOT_FLOCK, NO_DESTINATION, NO_PLAYER, blockedAddress, copyOf, mixedContent, notAnswering, storedProblem, type Reason } from './storedcopy';

/** Where an upload's video plays from, or why it does not. */
export type PlayerSource =
	| { kind: 'ready'; src: string; from: 'nas' | 'flock'; path: string; size: number; note: string }
	/** `elsewhere`: flock never had it, or its upload is gone, so only the platform can show it. */
	| { kind: 'blocked'; reason: Reason; elsewhere: boolean };

/**
 * An upload's copy on the NAS, streamed by the publishing worker, or when
 * that cannot play, the file PocketBase still holds for a browser upload
 * (storedcopy.ts). `id` '' is a video that went out some other way.
 */
export async function playerSource(id: string, signal: AbortSignal): Promise<PlayerSource> {
	if (!id) return { kind: 'blocked', reason: NOT_FLOCK, elsewhere: true };
	let row;
	try {
		row = await loadPlayerJob(id);
	} catch {
		return { kind: 'blocked', reason: { title: 'Can’t play right now', text: 'Its upload could not be read.' }, elsewhere: false };
	}
	if (!row) return { kind: 'blocked', reason: storedProblem('no-job'), elsewhere: true };

	const copy = copyOf(row);
	let reason: Reason = copy.state === 'none' ? NO_DESTINATION : storedProblem('not-stored');
	if (copy.state === 'stored') {
		const answer = await askWorker(id, signal);
		if ('src' in answer) {
			return { kind: 'ready', src: answer.src, from: 'nas', path: copy.path, size: answer.size || row.video_size, note: '' };
		}
		reason = answer.reason;
	}
	// A browser upload's own file, which needs no worker.
	if (row.video) {
		return { kind: 'ready', src: playerJobFileUrl(row), from: 'flock', path: '', size: row.video_size, note: `${reason.title}: ${reason.text}` };
	}
	return { kind: 'blocked', reason, elsewhere: false };
}

async function askWorker(id: string, signal: AbortSignal): Promise<{ src: string; size: number } | { reason: Reason }> {
	const server = await loadStoredPlayer().catch(() => null);
	if (!server) return { reason: NO_PLAYER };
	if (mixedContent(location.protocol, server.url)) return { reason: blockedAddress(server.url) };
	try {
		const res = await fetch(previewCheckUrl(server.url, 'stored', id), {
			cache: 'no-store',
			signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)])
		});
		const answer: { ok?: boolean; error?: string; size?: number } = await res.json();
		if (answer.ok) return { src: previewVideoUrl(server.url, 'stored', id), size: Number(answer.size) || 0 };
		return { reason: storedProblem(answer.error) };
	} catch {
		return { reason: notAnswering(server.url) };
	}
}
