import { MediaQuery } from 'svelte/reactivity';

/**
 * A phone's width, where flock is the Dashboard (called Stats there), the
 * Calendar, any extension's page made for one and a Settings page of its own
 * (PhoneSettings.svelte), with a bar of them along the bottom (PhoneBar.svelte,
 * filled in +layout.svelte). The Dashboard is trimmed to its list there
 * (Dashboard.svelte, DashFilter.svelte) and the Calendar is a list of days
 * (PhoneCalendar.svelte, calendar/+page.svelte). Their `@media (max-width: 640px)`
 * rules, and the one in app.css, cannot read this value: keep them one number.
 */
export const PHONE_MAX = 640;

export const phone = new MediaQuery(`max-width: ${PHONE_MAX}px`, false);

/** A button of the bar. */
export interface PhoneTab {
	label: string;
	/** Where it leads; without one it is greyed out. */
	href?: string;
	active?: boolean;
	/** An SVG path stroked in a 24×24 box, or `logo` a filled one. */
	icon?: string;
	logo?: { viewBox: string; path: string };
	/** A pink dot on it, and what it says to a screen reader. */
	dot?: string;
	/** With several brands it opens a small menu of them first, with the way to `href` in it (PhoneMenu.svelte). */
	brands?: boolean;
}

/** Counts taps on the button of the page already open: the page goes back to its start. */
class TappedAgain {
	times = $state(0);
}
export const tappedAgain = new TappedAgain();
