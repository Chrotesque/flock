import type { OptionValues, PlatformId } from './types';

/**
 * Instagram's "Paid partnership" label: ticked per upload on the Details
 * step while composing Instagram, written as `paidPartnership` on the post's
 * options and sent as `is_paid_partnership` (worker/instagram.mjs). Instagram
 * shows it only on a reel it fetches from a link, so the box is offered once
 * the worker has an online storage (worker/storage.mjs). Without the tick
 * To finish reminds of the label (videotodo.ts). Instagram's alone:
 * Facebook's reels API takes no such field.
 */
export const PAID_PARTNERSHIP_OPTION = 'paidPartnership';

/**
 * How the worker's note starts when Instagram refused the label and the reel
 * went out without it (worker/instagram.mjs `LABEL_MISSING`). Keep the two in
 * step.
 */
export const LABEL_MISSING = 'Paid partnership label refused';

export function hasPaidLabel(options: Record<string, unknown> | null | undefined): boolean {
	return options?.[PAID_PARTNERSHIP_OPTION] === true;
}

/** The draft's overrides with the label ticked or not. */
export function withPaidLabel(
	overrides: Partial<Record<PlatformId, OptionValues>>,
	on: boolean
): Partial<Record<PlatformId, OptionValues>> {
	const instagram = { ...(overrides.instagram ?? {}) };
	if (on) instagram[PAID_PARTNERSHIP_OPTION] = true;
	else delete instagram[PAID_PARTNERSHIP_OPTION];
	return { ...overrides, instagram };
}
