import type { PlatformId } from './types';

/** One post offered in Move to… (MoveDialog). */
export interface MovablePost {
	/** Unique in the dialog. */
	key: string;
	platform: PlatformId;
	/** The platform's own id, for a post no upload made. */
	id: string;
	/** Its `upload_targets` id and upload; '' for one posted by hand. */
	target: string;
	job: string;
	title: string;
	at: number;
}
