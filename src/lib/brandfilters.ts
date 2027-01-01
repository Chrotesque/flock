/**
 * Which rows of PocketBase are a brand's, as a filter for reading only those
 * (stores/newest.svelte.ts) and as a test of one already held: by the
 * accounts it posts as, and for uploads by the job's brand. With a single
 * brand everything is its own, whatever account it is on.
 */
import { onTikTokAccount } from './tiktokaccount';

/** An account the brand posts as; null for a platform it has none on. */
export type AccountOn = { account_id: string; handle?: string } | null;

export interface BrandAccounts {
	youtube: AccountOn;
	instagram: AccountOn;
	facebook: AccountOn;
	tiktok: AccountOn;
}

const quoted = (text: string) => `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

export function videoFilter(a: BrandAccounts, multiple: boolean): string | null {
	if (!multiple) return '';
	return a.youtube ? `data.snippet.channelId = ${quoted(a.youtube.account_id)}` : null;
}

export function ownVideo(row: { channelId: string }, a: BrandAccounts, multiple: boolean): boolean {
	return !multiple || row.channelId === a.youtube?.account_id;
}

/** Instagram's reels among its posts, and every Facebook and TikTok post read. */
export function reelFilter(a: BrandAccounts, multiple: boolean): string | null {
	const reels = "(platform = 'instagram' && product_type = 'REELS')";
	if (!multiple) return `${reels} || platform = 'facebook' || platform = 'tiktok'`;
	const parts: string[] = [];
	if (a.instagram) parts.push(`(platform = 'instagram' && product_type = 'REELS' && account = ${quoted(a.instagram.account_id)})`);
	if (a.facebook) parts.push(`(platform = 'facebook' && account = ${quoted(a.facebook.account_id)})`);
	if (a.tiktok) {
		// Read under another app key an account goes by another id, but by the same handle (tiktokaccount.ts).
		const handle = (a.tiktok.handle ?? '').trim().replace(/^@/, '');
		const named = handle ? ` || handle ~ ${quoted(handle)}` : '';
		parts.push(`(platform = 'tiktok' && (account = ${quoted(a.tiktok.account_id)}${named}))`);
	}
	return parts.length ? parts.join(' || ') : null;
}

export function ownReel(row: { platform: string; account: string; handle?: string }, a: BrandAccounts, multiple: boolean): boolean {
	if (!multiple) return true;
	if (row.platform === 'tiktok') return Boolean(a.tiktok && onTikTokAccount(row, a.tiktok));
	const account = row.platform === 'facebook' ? a.facebook : row.platform === 'instagram' ? a.instagram : null;
	return Boolean(account) && row.account === account!.account_id;
}

/** A brand's uploads; those of a deleted one are found under ''. */
export function uploadFilter(brand: string, multiple: boolean): string {
	return multiple ? `job.brand = ${quoted(brand)}` : '';
}
