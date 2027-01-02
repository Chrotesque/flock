declare global {
	namespace App {
		interface PageState {
			/** The upload whose sheet is open in the phone's Calendar: Back closes it (PhoneCalendar.svelte). */
			calendarSheet?: string;
			/** A row's menu is open on a phone in Stats: Back closes it (Dashboard.svelte). */
			rowMenu?: boolean;
		}
	}
}

export {};
