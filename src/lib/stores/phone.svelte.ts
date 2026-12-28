import { MediaQuery } from 'svelte/reactivity';

/**
 * A phone's width, where flock is the Dashboard, the Calendar and any extension's
 * page made for one: a bar with the logo and a menu of them (+layout.svelte), the Dashboard trimmed to its list
 * (Dashboard.svelte, DashFilter.svelte) and the Calendar a list of days
 * (PhoneCalendar.svelte, calendar/+page.svelte). Their `@media (max-width: 640px)`
 * rules cannot read this value: keep them one number.
 */
export const PHONE_MAX = 640;

export const phone = new MediaQuery(`max-width: ${PHONE_MAX}px`, false);
