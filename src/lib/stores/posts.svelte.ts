import { uploadFilter } from '../brandfilters';
import type { Look } from '../newest';
import { markOptions } from '../postmarks';
import type { UploadTarget } from '../types';
import { brands } from './brands.svelte';
import { NewestFirst } from './newest.svelte';

/** A post of the schedule with what its pages read of its upload. */
export type PostRow = Pick<
	UploadTarget,
	| 'id' | 'job' | 'platform' | 'title' | 'description' | 'status' | 'scheduled_at' | 'published_at' | 'created' | 'handle' | 'request'
	| 'remote_url' | 'brand' | 'brand_name' | 'product' | 'submission' | 'options' | 'error' | 'format_test'
> & { job_title: string; job_created: string };

type Job = { title?: string; created?: string; brand?: string; brand_name?: string; product?: string; submission?: string; format_test?: string };

function toPost(raw: Record<string, unknown>): PostRow {
	const row = raw as unknown as UploadTarget & { expand?: { job?: Job } };
	const job = row.expand?.job ?? {};
	return {
		id: row.id,
		job: row.job,
		platform: row.platform,
		title: row.title ?? '',
		description: row.description ?? '',
		status: row.status,
		scheduled_at: row.scheduled_at,
		published_at: row.published_at ?? '',
		created: row.created ?? '',
		handle: row.handle ?? null,
		request: row.request ?? null,
		remote_url: row.remote_url ?? '',
		options: markOptions(row.options) as UploadTarget['options'],
		error: row.error ?? '',
		brand: job.brand ?? '',
		brand_name: job.brand_name ?? '',
		product: job.product ?? '',
		submission: job.submission ?? '',
		format_test: job.format_test ?? '',
		job_title: job.title ?? '',
		job_created: job.created ?? ''
	};
}

/**
 * Every post ever scheduled, for the Calendar and whatever plans around it:
 * read newest first and kept between visits by stores/newest.svelte.ts, the
 * days a page opens on ahead of everything else. What changes a post must
 * wait for `current`: what is held from the last visit may have moved since.
 */
class Posts {
	#source = new NewestFirst('posts');
	#rows = this.#source.stream<PostRow>({
		name: 'posts',
		collection: 'upload_targets',
		fields:
			'id,updated,created,job,platform,title,description,status,scheduled_at,published_at,handle,request,remote_url,options,error,' +
			'expand.job.title,expand.job.created,expand.job.brand,expand.job.brand_name,expand.job.product,expand.job.submission,expand.job.format_test',
		expand: 'job',
		sort: 'scheduled_at',
		filter: (brand) => uploadFilter(brand, brands.multiple),
		belongs: (row, brand) => !brands.multiple || row.brand === brand,
		changed: (since) => `updated >= '${since}' || job.updated >= '${since}'`,
		changes: ['upload_targets', 'upload_jobs'],
		map: toPost
	});

	get list(): PostRow[] {
		return this.#rows.list;
	}
	get loading(): boolean {
		return this.#source.loading;
	}
	get error(): string {
		return this.#source.error;
	}

	/** Every brand, and the uploads of brands deleted since. */
	get everyBrand(): string[] {
		const ids = brands.ordered.map((b) => b.id);
		return brands.multiple ? [...ids, ''] : ids;
	}

	/** The brands a page shows, `[]` when it leaves, and the days it opens on. */
	want(page: string, ids: string[], days?: [number, number]): Promise<void> {
		return this.#source.want(page, ids, { window: days });
	}
	refresh(): Promise<void> {
		return this.#source.refresh();
	}
	/** Posts were made, changed or deleted. */
	changed(): Promise<void> {
		return this.#source.changed('posts');
	}
	/** Whether the last visit's are all there, to look at until they are read. */
	held(ids: string[]): Promise<boolean> {
		return this.#source.held(ids);
	}
	covered = (ids: string[], from: number, to: number): boolean => this.#source.covered(ids, from, to);
	whole = (ids: string[]): boolean => this.#source.whole(ids);
	current = (ids: string[]): boolean => this.#source.current(ids);
	look = (brand: string, at: number, now: number): Look => this.#source.look(brand, at, now);
	outdated = (ids: string[], now: number): boolean => this.#source.outdated(ids, now);
	readAt = (ids: string[]): number => this.#source.readAt(ids);
	keep = (): void => this.#source.keep();
}

export const posts = new Posts();
