import { redirect } from '@sveltejs/kit';
import { base } from '$app/paths';

// Opening flock without a route lands on the Dashboard.
export const prerender = false;

export function load() {
	redirect(307, `${base}/dashboard`);
}
