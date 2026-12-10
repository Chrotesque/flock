import { describe, expect, it } from 'vitest';
import { submissionChoices, type SubmissionPost } from './submissions';

const NOW = Date.parse('2026-12-10T22:00:00Z');
const post = (extra: Partial<SubmissionPost>): SubmissionPost => ({
	job: 'j1',
	platform: 'youtube',
	scheduled_at: '2026-12-10T21:00:00Z',
	status: 'published',
	brand: 'b1',
	title: 'A title',
	product: '',
	submission: '',
	...extra
});

describe('submissionChoices', () => {
	it('makes one choice per submission, newest first', () => {
		const choices = submissionChoices(
			[
				post({ job: 'j1', platform: 'youtube', product: 'potatoes' }),
				post({ job: 'j1', platform: 'tiktok', product: 'potatoes' }),
				post({ job: 'j2', platform: 'tiktok', submission: 'j1', scheduled_at: '2026-12-10T21:50:00Z' }),
				post({ job: 'j3', scheduled_at: '2026-12-09T10:00:00Z', title: 'Older' })
			],
			'b1',
			NOW
		);
		expect(choices.map((c) => c.job)).toEqual(['j1', 'j3']);
		expect(choices[0]).toMatchObject({ label: 'potatoes', uploads: 2, platforms: ['youtube', 'tiktok'] });
	});

	it("leaves out other brands, cancelled posts and anything over a month old", () => {
		const choices = submissionChoices(
			[
				post({ job: 'a', brand: 'b2' }),
				post({ job: 'b', status: 'cancelled' }),
				post({ job: 'c', scheduled_at: '2026-10-01T10:00:00Z' })
			],
			'b1',
			NOW
		);
		expect(choices).toEqual([]);
	});
});
