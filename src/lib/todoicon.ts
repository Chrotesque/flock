/**
 * The To finish card's states, marks and words: in the sidebar
 * (+layout.svelte) and where Settings → Other explains it, both drawn by
 * TodoCard.svelte.
 */
export type TodoCardState = 'idle' | 'due' | 'failed' | 'open' | 'gold';

/** Tabler's outline icons (MIT), in 24 units; gold is CelebrateMedal's. */
export const TODO_MARKS: Record<Exclude<TodoCardState, 'gold' | 'open'>, string> = {
	idle: 'M5 12l5 5L20 7',
	due: 'M12 4.5v10M12 19v.01',
	failed: 'M12 4.5v10M12 19v.01'
};

/** At the card's right end: where a click leads, the list out over the page or back. */
export const TODO_ARROWS = { open: 'M9 6l6 6l-6 6', close: 'M15 6l-6 6l6 6' };

export interface TodoCounts {
	/** Posts that did not go out. */
	failed: number;
	/** Everything else under Needs attention. */
	attention: number;
	/** Submissions doing far better than usual. */
	best: number;
	/** The videos listed, those with nothing to do right now included. */
	videos: number;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The line under "To finish": what is on the list, the most pressing first. */
export function todoWords(state: TodoCardState, c: TodoCounts): string {
	if (state === 'open') return 'Close the list';
	if (state === 'gold') return c.best > 1 ? `${c.best} new best videos` : 'New best video';
	const parts: string[] = [];
	if (c.failed) parts.push(count(c.failed, 'post failed', 'posts failed'));
	if (c.attention) parts.push(`${c.attention} to check`);
	if (c.videos) parts.push(count(c.videos, 'video', 'videos') + (state === 'idle' ? ' waiting' : ''));
	return parts.join(' · ') || 'All done';
}
