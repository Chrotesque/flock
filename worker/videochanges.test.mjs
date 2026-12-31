import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changeWords, privacyStats, readVideoChange } from './videochanges.mjs';

const ask = { platform: 'youtube', video_id: 'abc', account: 'UC1', kind: 'privacy', value: 'private' };

test('a change is read as the page wrote it', () => {
	assert.deepEqual(readVideoChange(ask), { platform: 'youtube', kind: 'privacy', videoId: 'abc', account: 'UC1', value: 'private', file: '' });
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
