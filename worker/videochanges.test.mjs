import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changesNow, changeWords, privacyStats, readVideoChange, showAgainIn, timerRefusal, timerRow, timersOf } from './videochanges.mjs';

const ask = { platform: 'youtube', video_id: 'abc', account: 'UC1', kind: 'privacy', value: 'private' };

test('a change is read as the page wrote it', () => {
	assert.deepEqual(readVideoChange(ask), { platform: 'youtube', kind: 'privacy', videoId: 'abc', account: 'UC1', value: 'private', file: '', minutes: 0 });
	assert.equal(readVideoChange({ ...ask, kind: 'cover', value: '', file: 'c.png' }).file, 'c.png');
});

test('one that cannot be done says why', () => {
	assert.match(readVideoChange({ ...ask, platform: 'instagram' }).error, /Instagram/);
	assert.match(readVideoChange({ ...ask, value: 'unlisted' }).error, /unlisted/);
	assert.match(readVideoChange({ ...ask, kind: 'cover' }).error, /no picture/);
	assert.match(readVideoChange({ ...ask, kind: 'tags' }).error, /tags/);
	assert.match(readVideoChange({ ...ask, video_id: '' }).error, /no video/);
	assert.ok(readVideoChange(null).error);
});

test('only an Instagram post can be deleted, and only with its account named', () => {
	const gone = { platform: 'instagram', video_id: '178', account: 'IG1', kind: 'delete' };
	assert.equal(readVideoChange(gone).kind, 'delete');
	assert.match(readVideoChange({ ...gone, account: '' }).error, /no account/);
	assert.match(readVideoChange({ ...gone, platform: 'youtube' }).error, /YouTube/);
	assert.equal(changeWords({ kind: 'delete' }).done, 'Deleted');
});

test('the words follow the kind', () => {
	assert.equal(changeWords({ kind: 'privacy', value: 'public' }).done, 'Made public');
	assert.equal(changeWords({ kind: 'cover' }).not, 'Cover not replaced');
});

test('the stats row takes the visibility and keeps the rest', () => {
	assert.deepEqual(privacyStats({ data: { snippet: { title: 'x' }, status: { privacyStatus: 'public', license: 'youtube' } } }, 'private'), {
		privacy: 'private',
		data: { snippet: { title: 'x' }, status: { privacyStatus: 'private', license: 'youtube' } }
	});
	assert.equal(privacyStats({ data: null }, 'public').data.status.privacyStatus, 'public');
});

test('only a hide has a timer, a day at most', () => {
	assert.equal(readVideoChange({ ...ask, minutes: 30 }).minutes, 30);
	assert.equal(readVideoChange({ ...ask, minutes: 99999 }).minutes, 1440);
	assert.equal(readVideoChange({ ...ask, minutes: -5 }).minutes, 0);
	assert.equal(readVideoChange({ ...ask, value: 'public', minutes: 30 }).minutes, 0);
});

test('a timer waits for its time, and after a failure for its next try', () => {
	const now = Date.parse('2027-01-01T12:00:00Z');
	const due = { id: 'd', ...timerRow({ ...ask, title: 'Owls', device: 'Main', job: 'j' }, now) };
	const early = { ...due, id: 'e', video_id: 'x', due: new Date(now + 1000).toISOString() };
	const rows = [{ ...ask, id: 'a', status: 'pending', due: '' }, due, early];
	assert.deepEqual(changesNow(rows, now).map((r) => r.id), ['a', 'd']);
	assert.deepEqual(changesNow(rows, now, new Map([['d', { at: now + 60_000 }]])).map((r) => r.id), ['a']);
	assert.deepEqual(timersOf(rows, 'abc').map((r) => r.id), ['d']);
	assert.equal(due.value, 'public');
	assert.equal(readVideoChange(due).error, undefined);
});

test('no timed hide without the units to show it again', () => {
	assert.equal(timerRefusal(9898, 0), '');
	assert.match(timerRefusal(9899, 0), /quota/);
	assert.match(timerRefusal(9890, 1), /quota/);
});

test('failed tries get further apart', () => {
	assert.deepEqual([1, 2, 3, 5, 20].map(showAgainIn), [60_000, 120_000, 240_000, 900_000, 900_000]);
});
