import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GONE_MISSES, droppedOut, markGone, readGone, readVerdict, stepGone } from './gone.mjs';

const at = (h) => new Date(Date.UTC(2026, 11, 10, h)).toISOString();

test('a stored post as new as the oldest listed and not listed has dropped out', () => {
	const rows = [
		{ id: 'a', at: at(20) },
		{ id: 'b', at: at(21) },
		{ id: 'old', at: at(1) }
	];
	const listed = [
		{ id: 'a', at: at(20) },
		{ id: 'c', at: at(10) }
	];
	assert.deepEqual(droppedOut(rows, listed).map((r) => r.id), ['b']);
});

test('an empty read proves nothing', () => {
	assert.deepEqual(droppedOut([{ id: 'a', at: at(20) }], []), []);
});

test('gone only after two misses in a row; listed again forgets it', () => {
	let state = readGone(null);
	let step = stepGone(state, 'tiktok', { missing: [{ id: 'x', url: 'u', account: 'acc' }] }, at(1));
	assert.equal(step.state.tiktok.x.misses, 1);
	assert.equal(step.state.tiktok.x.goneAt, undefined);
	assert.deepEqual(step.newlyGone, []);
	step = stepGone(step.state, 'tiktok', { missing: [{ id: 'x' }] }, at(2));
	assert.equal(step.state.tiktok.x.misses, GONE_MISSES);
	assert.equal(step.state.tiktok.x.goneAt, at(2));
	assert.equal(step.state.tiktok.x.url, 'u');
	assert.deepEqual(step.newlyGone, ['x']);
	step = stepGone(step.state, 'tiktok', { missing: [{ id: 'x' }] }, at(3));
	assert.equal(step.state.tiktok.x.goneAt, at(2), 'the first gone time is kept');
	assert.deepEqual(step.newlyGone, []);
	step = stepGone(step.state, 'tiktok', { seen: ['x', 'y'] }, at(4));
	assert.equal(step.state.tiktok.x, undefined);
	assert.equal(step.changed, true);
	state = readGone(step.state);
	assert.deepEqual(state.tiktok, {});
});

test('nothing to change says so', () => {
	const step = stepGone(readGone(null), 'instagram', { seen: ['a'] }, at(1));
	assert.equal(step.changed, false);
});

test("a pass's verdict covers only the account's rows", () => {
	const stored = [
		{ post_id: 'p1', published_at: at(20), permalink: 'l1', account: 'me' },
		{ post_id: 'p2', published_at: at(21), permalink: 'l2', account: 'other' }
	];
	const read = [{ post_id: 'p3', published_at: at(19) }];
	const verdict = readVerdict(stored, read, (r) => r.account === 'me');
	assert.deepEqual(verdict.missing, [{ id: 'p1', url: 'l1', account: 'me' }]);
	assert.deepEqual(verdict.seen, ['p3']);
});

test('a post flock deleted itself is gone at once and the others stay as they were', async () => {
	let row = { value: { instagram: { b: { url: 'u', account: 'A', misses: 1, since: 's' } } } };
	const pb = { getSetting: async () => row, setSetting: async (_, value) => (row = { value }) };
	await markGone(pb, 'instagram', { id: 'a', url: 'https://x/a', account: 'A' }, () => {});
	assert.ok(row.value.instagram.a.goneAt);
	assert.equal(row.value.instagram.a.url, 'https://x/a');
	assert.equal(row.value.instagram.b.goneAt, undefined);
});
