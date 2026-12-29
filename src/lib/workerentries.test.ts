import { describe, expect, it } from 'vitest';
import type { DashTarget } from './dashboard';
import { pastWords, splitText, tookWords, workerEntries, type HistoryItem } from './workerentries';
import type { WorkerBeat } from './workerstatus';

const now = Date.parse('2026-12-29T18:00:30Z');
const clock = (iso: string) => iso.slice(11, 16);
const beat = (doing: WorkerBeat['doing']): WorkerBeat => ({ role: 'nas', beatAt: new Date(now).toISOString(), doing });
const item = (id: string, extra: Partial<HistoryItem> = {}): HistoryItem => ({
	id,
	text: 'Uploading to Instagram, ahead of its slot: "Hello: \\"you\\""',
	job: 'j',
	platform: 'instagram',
	startedAt: '2026-12-29T12:00:00Z',
	endedAt: '2026-12-29T12:00:48Z',
	state: 'done',
	...extra
});
const post = (extra: Partial<DashTarget> = {}) =>
	({ id: 't', job: 'j', platform: 'instagram', status: 'pending', jobTitle: 'THE MOUND', brand: 'b', ...extra }) as DashTarget;

describe('workerEntries', () => {
	it('lists the upload at noon and the release at six apart, newest first', () => {
		const doing = [{ id: '2', text: 'Publishing to Instagram: "Hello"', job: 'j', platform: 'instagram' as const, startedAt: '2026-12-29T18:00:00Z' }];
		const list = workerEntries({ nas: beat(doing) }, { nas: [item('1')] }, [post()], now, clock);
		expect(list.map((e) => [e.state, e.what, e.title, e.brand, e.took])).toEqual([
			['working', 'Publishing to Instagram', 'THE MOUND', 'b', null],
			['done', 'Uploaded to Instagram, ahead of its slot', 'THE MOUND', 'b', 48_000]
		]);
	});

	it('lists a task that just ended once, and nothing older than 48 hours', () => {
		const doing = [{ id: '1', text: 'x' }];
		const old = item('0', { endedAt: '2026-12-27T17:00:00Z' });
		expect(workerEntries({ nas: beat(doing) }, { nas: [item('1'), old] }, [], now, clock).map((e) => e.state)).toEqual(['done']);
	});

	it('shows nothing in hand for a worker that stopped beating', () => {
		const dead = { ...beat([{ id: '1', text: 'x' }]), beatAt: '2026-12-29T17:00:00Z' };
		expect(workerEntries({ nas: dead }, {}, [], now, clock)).toEqual([]);
	});

	it('says a refusal is tried again only while the post still waits', () => {
		const refused = item('1', { state: 'retry', error: 'no', tries: 3 });
		const prep = { state: 'trying', since: '', tries: 3, lastError: '', nextTryAt: '2026-12-29T18:10:00Z' };
		const [waiting] = workerEntries({}, { nas: [refused] }, [post({ prep })], now, clock);
		expect([waiting.state, waiting.words]).toEqual(['retry', 'Refused · 3 tries · next try 18:10 · no']);
		expect(workerEntries({}, { nas: [refused] }, [], now, clock)[0].state).toBe('failed');
		const doing = [{ id: '2', text: refused.text, job: 'j', platform: 'instagram' as const }];
		expect(workerEntries({ nas: beat(doing) }, { nas: [refused] }, [post({ prep })], now, clock).map((e) => e.id)).toEqual(['2']);
	});

	it('names a held release, and a post its platform holds', () => {
		const doing = [{ id: '2', text: 'Publishing to TikTok: "a"', until: '2026-12-29T18:01:00Z' }];
		expect(workerEntries({ nas: beat(doing) }, {}, [], now, clock)[0]).toMatchObject({ state: 'held', words: 'Held for its slot · out at 18:01' });
		const held = item('1', { text: 'Publishing to YouTube: "a"', release: '2026-12-30T08:00:00Z' });
		expect(workerEntries({}, { nas: [held] }, [], now, clock)[0]).toMatchObject({ what: 'Uploaded to YouTube', words: 'Goes out 08:00' });
	});
});

describe('words', () => {
	it('splits a text and puts it in the past', () => {
		expect(splitText('Copying "a: b" to the NAS')).toEqual({ what: 'Copying "a: b" to the NAS', title: '' });
		expect(splitText('Editing on YouTube: "a: "b" c"')).toEqual({ what: 'Editing on YouTube', title: 'a: "b" c' });
		// Cut short by the worker.
		expect(splitText('Editing on YouTube: "abc…')).toEqual({ what: 'Editing on YouTube', title: 'abc…' });
		expect(pastWords('Copying "a" to the NAS')).toBe('Copied "a" to the NAS');
	});
	it('says how long it took', () => {
		expect([200, 48_000, 180_000, 3_900_000].map(tookWords)).toEqual(['1 s', '48 s', '3 min', '1 h 5 min']);
	});
});
