declare global {
	namespace App {
		interface PageState {
			/** The upload whose sheet is open in the phone's Calendar: Back closes it (PhoneCalendar.svelte). */
			calendarSheet?: string;
		}
	}
}

export {};
