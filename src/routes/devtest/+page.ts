import { redirect } from '@sveltejs/kit';
import { base } from '$app/paths';

// DevTest became Extensions (0.26.0); an old link or bookmark opens that.
export const prerender = false;

export function load({ url }) {
	redirect(307, `${base}/extensions${url.search}`);
}
