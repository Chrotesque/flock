import assert from 'node:assert/strict';
import { test } from 'node:test';
import { noteRead, readRuns } from './readruns.mjs';

const at = (min) => new Date(Date.UTC(2026, 11, 29, 8, min)).toISOString();

test('a read within three intervals carries the run on, a later one opens a new one', () => {
	const one = noteRead([], at(0), 600);
	assert.deepEqual(one, [{ from: at(0), to: at(0) }]);
	const on = noteRead(one, at(30), 600);
	assert.deepEqual(on, [{ from: at(0), to: at(30) }]);
	assert.deepEqual(noteRead(on, at(61), 600), [{ from: at(0), to: at(30) }, { from: at(61), to: at(61) }]);
	assert.deepEqual(one, [{ from: at(0), to: at(0) }], 'the runs given are left alone');
});

test('at most 100 runs are kept, the newest', () => {
	let runs = [];
	for (let i = 0; i < 120; i++) runs = noteRead(runs, at(i * 60), 600);
	assert.equal(runs.length, 100);
	assert.equal(runs.at(-1).to, at(119 * 60));
});

test('stored runs are taken up once, and a failed read is tried again', async () => {
	let calls = 0;
	const pb = {
		async getSetting() {
			if (++calls === 1) throw new Error('down');
			return { value: { accounts: { a: { runs: [{ from: at(0), to: at(5) }] }, b: {} } } };
		}
	};
	const runs = readRuns('instagram_stats_status', 'accounts');
	await assert.rejects(runs.load(pb));
	await runs.load(pb);
	await runs.load(pb);
	assert.equal(calls, 2);
	assert.deepEqual(runs.note('a', at(15), 600), [{ from: at(0), to: at(15) }]);
	assert.deepEqual(runs.of('b'), []);
});
