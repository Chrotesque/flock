import test from 'node:test';
import assert from 'node:assert/strict';
import { addEntry, entryOf, interruptedEntries, prune, settleEntry } from './taskhistory.mjs';
import { inTask, taskOutcome } from './taskscope.mjs';
import { makeHeartbeat } from './heartbeat.mjs';

const now = Date.parse('2026-12-29T12:00:00Z');
const task = (id, extra = {}) => ({ id, text: 'Uploading to Instagram: "x"', job: 'j', platform: 'instagram', startedAt: '2026-12-29T11:59:00.000Z', ...extra });

test('two tasks of one upload are two entries, newest first', () => {
	const up = entryOf(task('1'), {}, now - 3_600_000);
	const out = entryOf(task('2', { text: 'Publishing to Instagram: "x"' }), {}, now);
	assert.deepEqual(addEntry([up], out, now).map((i) => i.id), ['2', '1']);
});

test('another try takes the place of a refused one', () => {
	let items = addEntry([], entryOf(task('1'), { state: 'retry', error: 'no\nstack' }, now), now);
	assert.equal(items[0].error, 'no');
	items = addEntry(items, entryOf(task('2'), {}, now + 1), now + 1);
	assert.deepEqual(items.map((i) => [i.id, i.state, i.tries]), [['2', 'done', 2]]);
});

test('a failed post keeps its entry; a failed copy tried each minute has one', () => {
	const failed = entryOf(task('1'), { state: 'failed' }, now);
	assert.equal(addEntry([failed], entryOf(task('2'), {}, now), now).length, 2);
	const copy = (id, at) => entryOf({ id, text: 'Copying "a" to the NAS', startedAt: '' }, { state: 'failed' }, at);
	assert.equal(addEntry([copy('1', now)], copy('2', now + 60_000), now + 60_000).length, 1);
	assert.equal(addEntry([copy('1', now)], copy('2', now + 3_600_000), now + 3_600_000).length, 2);
});

test('entries go after 48 hours', () => {
	const old = entryOf(task('1'), {}, now - 49 * 3_600_000);
	const kept = entryOf(task('2'), {}, now - 47 * 3_600_000);
	assert.deepEqual(prune([kept, old], now), [kept]);
});

test('a platform answering later settles an open entry only', () => {
	const open = entryOf(task('1'), { state: 'checking', error: 'lost' }, now);
	const [settled] = settleEntry([open], { job: 'j', platform: 'instagram' }, { state: 'done' });
	assert.equal(settled.state, 'done');
	assert.equal(settled.error, undefined);
	const done = [entryOf(task('1'), {}, now)];
	assert.equal(settleEntry(done, { job: 'j', platform: 'instagram' }, { state: 'failed' }), done);
});

test('what a run left in hand is interrupted', () => {
	const beat = { run: 'a', beatAt: '2026-12-29T11:00:00.000Z', doing: [task('a-1'), task('a-2', { passing: true }), { text: 'old worker' }] };
	assert.deepEqual(interruptedEntries(beat, 'b').map((i) => [i.id, i.state, i.endedAt]), [['a-1', 'interrupted', beat.beatAt]]);
	assert.deepEqual(interruptedEntries(beat, 'a'), []);
});

test('the heartbeat records what its tasks came to', async () => {
	const rows = new Map([
		['worker_nas', { run: 'old', beatAt: new Date().toISOString(), doing: [task('old-1', { startedAt: new Date().toISOString() })] }]
	]);
	const pb = {
		getSetting: async (key) => (rows.has(key) ? { value: rows.get(key) } : null),
		setSetting: async (key, value) => void rows.set(key, structuredClone(value))
	};
	const hb = makeHeartbeat({ pb, role: 'nas', run: 'new', log: () => {} });
	await hb.start();
	await hb.track('Copying "a" to the NAS', async () => {});
	await hb.track('Publishing to TikTok: "b"', async () => taskOutcome({ state: 'failed', error: 'no' }), { job: 'j2', platform: 'tiktok' });
	await assert.rejects(hb.track('Deleting from YouTube: "c"', async () => { throw new Error('refused'); }));
	await hb.track('Folder dialog open for Settings', async () => {}, { passing: true });
	await hb.outcome('j', 'instagram', { state: 'done' });
	await hb.stop();
	assert.deepEqual(
		rows.get('worker_history_nas').items.map((i) => [i.text.split(':')[0], i.state, i.error]),
		[
			['Deleting from YouTube', 'failed', 'refused'],
			['Publishing to TikTok', 'failed', 'no'],
			['Copying "a" to the NAS', 'done', undefined],
			['Uploading to Instagram', 'done', undefined]
		]
	);
});

test('an outcome outside a task is nothing', () => {
	assert.equal(taskOutcome({ state: 'done' }), false);
	const t = {};
	inTask(t, () => {}, () => assert.equal(taskOutcome({ state: 'done' }), true));
});
