import { describe, expect, it } from 'vitest';
import { lateTimers, PRIVATE_TIMES, timeShort, timeWords, changeNotes, changeWord, coverProblem, groupNotes, isAutomatic, madeNotes, privacyOffers, pulledVideos, readVideoChange, type VideoChange } from './videochanges';
import { readTitleRequest } from './retitle';

const change = (over: Partial<Record<keyof VideoChange, string>>): VideoChange =>
	readVideoChange({
		id: 'a', platform: 'youtube', video_id: 'v1', kind: 'privacy', value: 'private', before: 'public', title: 'Owls',
		status: 'done', error: '', created: '2026-12-31 10:00:00.000Z', updated: '2026-12-31 10:00:05.000Z', device: 'Main', ...over
	});

describe('pulledVideos', () => {
	it('holds the videos last made private', () => {
		const back = change({ id: 'b', value: 'public', before: 'private', updated: '2026-12-31 11:00:00.000Z' });
		expect(pulledVideos([change({})])).toEqual(new Set(['v1']));
		expect(pulledVideos([back, change({})])).toEqual(new Set());
	});
	it('takes no notice of a waiting, refused or idle change, or a cover', () => {
		expect(pulledVideos([change({ status: 'pending' }), change({ status: 'failed' }), change({ before: 'private' }), change({ kind: 'cover', value: '' })]).size).toBe(0);
	});
});

describe('changeNotes', () => {
	const now = Date.parse('2026-12-31T12:00:00Z');
	const posts = [{ platform: 'youtube', id: 'v1' }];
	it('shows what waits and what was refused, each kind by its newest', () => {
		const notes = changeNotes(posts, [change({ status: 'failed' }), change({ id: 'b', kind: 'cover', status: 'pending' }), change({ id: 'c', video_id: 'v2', status: 'pending' })], now);
		expect(notes.waiting.map((c) => c.id)).toEqual(['b']);
		expect(notes.refused.map((c) => c.id)).toEqual(['a']);
	});
	it('forgets a refusal asked again, or a day old', () => {
		const again = change({ id: 'b', created: '2026-12-31 10:30:00.000Z' });
		expect(changeNotes(posts, [change({ status: 'failed' }), again], now).refused).toEqual([]);
		expect(changeNotes(posts, [change({ status: 'failed', updated: '2026-12-29 10:00:00.000Z' })], now).refused).toEqual([]);
	});
});

describe('the notes in the hourly views', () => {
	const rename = (over: Record<string, string>) =>
		readTitleRequest({ id: 'r', platform: 'youtube', video_id: 'v1', title: 'Owls!', status: 'done', created: '2026-12-31 09:00:00.000Z', updated: '2026-12-31 09:00:05.000Z', device: 'auto-yt', ...over });
	it('tells what was done by hand from what was automatic', () => {
		const notes = madeNotes([rename({}), rename({ id: 'r2', device: 'Main' })], [change({}), change({ id: 'c', kind: 'cover', value: '' })]);
		expect(notes.map((n) => [n.word, n.byHand])).toEqual([['renamed', false], ['renamed', true], ['private', true], ['new cover', true]]);
		expect(groupNotes(notes)).toHaveLength(4);
		expect(groupNotes([...notes, notes[1]]).find((g) => g.word === 'renamed' && g.byHand)?.notes).toHaveLength(2);
	});
	it('leaves out what is not done or changed nothing', () => {
		expect(madeNotes([rename({ status: 'failed' })], [change({ status: 'pending' }), change({ before: 'private' })])).toEqual([]);
	});
	it('knows an extension by its signature', () => {
		expect([isAutomatic('auto-rename'), isAutomatic('auto-yt'), isAutomatic('Main'), isAutomatic(undefined)]).toEqual([true, true, false, false]);
	});
});

it('offers the other visibility, both for an unlisted video', () => {
	expect(privacyOffers('public')).toEqual(['private']);
	expect(privacyOffers('private')).toEqual(['public']);
	expect(privacyOffers('unlisted')).toEqual(['public', 'private']);
});

it('takes a JPEG or PNG up to 10 MB', () => {
	expect(coverProblem({ type: 'image/png', size: 5 })).toBe('');
	expect(coverProblem({ type: 'image/webp', size: 5 })).not.toBe('');
	expect(coverProblem({ type: 'image/jpeg', size: 11 * 1024 * 1024 })).not.toBe('');
});

describe('a deleted Instagram post', () => {
	const gone = { platform: 'instagram', video_id: '178', kind: 'delete', value: '', before: '' };
	it('shows on its row while it waits, and when refused', () => {
		const posts = [{ platform: 'youtube', id: 'v1' }, { platform: 'instagram', id: '178' }];
		const [c] = changeNotes(posts, [change({ ...gone, status: 'pending' })], Date.now()).waiting;
		expect(changeWord(c)).toEqual({ waiting: 'being deleted…', refused: 'not deleted' });
	});
	it('is no note in the hourly views and takes no video private', () => {
		expect(madeNotes([], [change(gone)])).toEqual([]);
		expect(pulledVideos([change(gone)]).size).toBe(0);
	});
});

describe('private for a while', () => {
	const due = '2026-12-31T10:30:05.000Z';
	const at = Date.parse(due);
	const posts = [{ platform: 'youtube', id: 'v1' }];
	const hide = readVideoChange({ ...change({}), minutes: 30 });
	const timer = change({ id: 't', value: 'public', before: '', status: 'pending', due, created: '2026-12-31 10:00:01.000Z' });
	const d = new Date(at);
	const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

	it('says until when, and when that has passed', () => {
		const [c] = changeNotes(posts, [hide, timer], at - 1000).waiting;
		expect(changeWord(c, at - 1000).waiting).toBe(`private until ${time}`);
		expect(changeWord(c, at + 10 * 60_000).waiting).toBe(`still private, due at ${time}`);
		expect(lateTimers([hide, timer], at + 60_000)).toEqual([]);
		expect(lateTimers([hide, timer], at + 10 * 60_000).map((x) => x.id)).toEqual(['t']);
	});
	it('gives way to a change asked for meanwhile', () => {
		const show = change({ id: 's', value: 'public', status: 'pending', created: '2026-12-31 10:10:00.000Z' });
		expect(changeNotes(posts, [hide, timer, show], at).waiting.map((c) => c.id)).toEqual(['s']);
	});
	it('counts on until the timer is done, and notes both', () => {
		const done = change({ ...(timer as unknown as Record<string, string>), status: 'done', before: 'private', updated: '2026-12-31 10:30:08.000Z' });
		expect(pulledVideos([hide, timer]).has('v1')).toBe(true);
		expect(pulledVideos([hide, done]).size).toBe(0);
		expect(madeNotes([], [hide, done]).map((n) => n.words)).toEqual(['Made private for 30 min', 'Made public again, its time was up']);
	});
	it('names the times', () => {
		expect([15, 60, 90, 0].map(timeWords)).toEqual(['15 min', '1 h', '1.5 h', 'No timer']);
		expect(PRIVATE_TIMES.map(timeShort)).toEqual(['15m', '30m', '1h', '1.5h', '2h', '∞']);
	});
});
