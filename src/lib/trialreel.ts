import type { OptionValues, PlatformId } from './types';

/**
 * Instagram's trial reels: shown only to people who do not follow the
 * account, until someone shares the reel with everyone — its owner in the
 * Instagram app, or Instagram itself when it does well within 72 hours.
 *
 * Offered only for a brand whose *Trial reels* switch is on (Settings →
 * Brands; Instagram gives them to some accounts only), ticked per upload on
 * the Details step. The worker posts one through a link (worker/storage.mjs),
 * the only way Instagram keeps it a trial.
 */

/** The switch, among the brand's Instagram defaults; off unless switched on. */
export const TRIALS_SETTING = 'trialReels';
/** Who shares a trial with everyone, among the same defaults. */
export const SHARE_SETTING = 'trialShare';
/** What a post carries: the tick while it is composed, then the strategy as Instagram names it. */
export const TRIAL_OPTION = 'trial';

/** Instagram's `graduation_strategy` (worker/instagram.mjs TRIAL_STRATEGIES), in words. */
export const TRIAL_SHARES: { value: string; label: string; words: string }[] = [
	{ value: 'MANUAL', label: 'You, in the Instagram app', words: 'you share it with everyone in the Instagram app' },
	{ value: 'SS_PERFORMANCE', label: 'Instagram, if it does well', words: 'Instagram shares it with everyone if it does well' }
];

/** Fields a trial has no use for: it is in no feed, and takes no collaborators. */
export const NOT_ON_TRIALS = ['shareToFeed', 'collaborators'];

/**
 * How the worker's note starts when a reel sent as a trial went out as a
 * normal one (worker/instagram.mjs `TRIAL_MISSED`). Keep the two in step.
 */
export const TRIAL_MISSED = 'Not a trial reel:';

export function trialShare(value: unknown): string {
	return TRIAL_SHARES.some((s) => s.value === value) ? String(value) : TRIAL_SHARES[0].value;
}

export function trialWords(value: unknown): string {
	return TRIAL_SHARES.find((s) => s.value === trialShare(value))?.words ?? '';
}

/** Whether an Instagram post's options make it a trial, ticked or already resolved. */
export function isTrial(options: Record<string, unknown> | undefined): boolean {
	return Boolean(options?.[TRIAL_OPTION]);
}

/** The draft's overrides with the tick set or taken off. */
export function withTrial(
	overrides: Partial<Record<PlatformId, OptionValues>>,
	on: boolean
): Partial<Record<PlatformId, OptionValues>> {
	const instagram = { ...(overrides.instagram ?? {}) };
	if (on) instagram[TRIAL_OPTION] = true;
	else delete instagram[TRIAL_OPTION];
	return { ...overrides, instagram };
}

/**
 * Instagram's options as they go out: the brand's two settings never travel
 * with a post, and a trial carries who shares it — the choice it already
 * has when it is being edited, else the brand's — and none of what only a
 * normal reel takes.
 */
export function resolveTrial(options: OptionValues): OptionValues {
	const { [TRIALS_SETTING]: _on, [SHARE_SETTING]: share, [TRIAL_OPTION]: trial, ...rest } = options;
	if (!trial) return rest;
	for (const key of NOT_ON_TRIALS) delete rest[key];
	return { ...rest, [TRIAL_OPTION]: typeof trial === 'string' ? trialShare(trial) : trialShare(share) };
}

/* ---- the online storage (worker/storage.mjs, `app_settings` / `storage_usage`) ---- */

export interface StorageUsage {
	/** The worker has a storage set up. */
	ready: boolean;
	held: number;
	limitBytes: number;
	requests: number;
	limitRequests: number;
	error: string;
}

/** The worker's row, field by field; requests from another month read as 0. */
export function readStorageUsage(raw: unknown, now: number): StorageUsage {
	const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
	const n = (v: unknown) => (typeof v === 'number' && v > 0 ? v : 0);
	return {
		ready: r.ready === true,
		held: n(r.held),
		limitBytes: n(r.limitBytes),
		requests: r.month === new Date(now).toISOString().slice(0, 7) ? n(r.requests) : 0,
		limitRequests: n(r.limitRequests),
		error: typeof r.error === 'string' ? r.error : ''
	};
}

const gb = (bytes: number) => (bytes / 1e9).toFixed(1).replace(/\.0$/, '');

/** "Online storage: 0.1 of 8 GB, 40 of 10,000 requests this month"; '' while none is set up. */
export function storageWords(usage: StorageUsage): string {
	if (!usage.ready) return '';
	if (usage.error) return usage.error;
	const whole = new Intl.NumberFormat('en-US');
	return `Online storage: ${gb(usage.held)} of ${gb(usage.limitBytes)} GB, ${whole.format(usage.requests)} of ${whole.format(usage.limitRequests)} requests this month`;
}
