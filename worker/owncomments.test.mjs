import { test } from 'node:test';
import assert from 'node:assert/strict';
import { needsLook, ownCommentsPass, ownEntry } from './owncomments.mjs';

const NOW = Date.parse('2027-01-01T12:00:00Z');
const ago = (ms) => new Date(NOW - ms).toISOString();
const MIN = 60_000;
const looked = (over) => ({ for: 4, at: ago(MIN), listed: 4, tries: 0, times: [], ...over });

test('a post is looked into once, and again when its count moved', () => {
	assert.equal(needsLook({ comments: 0 }, NOW), false);
	assert.equal(needsLook({ comments: 4, own_comments: null }, NOW), true);
	assert.equal(needsLook({ comments: 4, own_comments: looked() }, NOW), false);
	assert.equal(needsLook({ comments: 5, own_comments: looked() }, NOW), true);
});

test('a lower count, which may be a flicker, waits half an hour', () => {
	assert.equal(needsLook({ comments: 3, own_comments: looked() }, NOW), false);
	assert.equal(needsLook({ comments: 3, own_comments: looked({ at: ago(31 * MIN) }) }, NOW), true);
});

test('a list shorter than the count is asked for again three times, then left', () => {
	const short = (tries, minutes) => ({ comments: 4, own_comments: looked({ listed: 3, tries, at: ago(minutes * MIN) }) });
	assert.equal(needsLook(short(0, 4), NOW), false);
	assert.equal(needsLook(short(0, 6), NOW), true);
	assert.equal(needsLook(short(1, 6), NOW), false);
	assert.equal(needsLook(short(2, 361), NOW), true);
	assert.equal(needsLook(short(3, 10_000), NOW), false);
});

test("only the account's own are kept, as times, and only those the count can hold", () => {
	const row = { comments: 4, fetched_at: '2027-01-01 11:00:00.000Z', own_comments: null };
	const entry = ownEntry(
		row,
		[
			{ at: '2027-01-01T10:30:00Z', author: 'me' },
			{ at: '2027-01-01T09:00:00Z', author: 'me' },
			{ at: '2027-01-01T10:00:00Z', author: 'fan' },
			{ at: '2027-01-01T11:30:00Z', author: 'me' },
			{ at: '', author: 'me' }
		],
		'me',
		NOW
	);
	assert.deepEqual(entry, {
		for: 4,
		at: new Date(NOW).toISOString(),
		listed: 5,
		tries: 0,
		times: ['2027-01-01T09:00:00.000Z', '2027-01-01T10:30:00.000Z']
	});
	assert.equal(ownEntry({ ...row, own_comments: entry }, [], 'me', NOW).tries, 1);
});

function setup(rows, read, keeps = true) {
	const saved = [];
	return {
		saved,
		args: {
			pb: {
				listCommented: async () => rows,
				setOwnComments: async (_c, id, entry) => (saved.push([id, entry.times.length]), keeps)
			},
			config: {},
			log: () => {},
			sources: {
				instagram: { ready: () => true, collection: 'post_stats', post: (r) => ({ id: r.id, account: r.account }), read }
			}
		}
	};
}
const fetched_at = '2027-01-01 11:00:00.000Z';

test('a post that is gone keeps what was known; an account that refuses is left alone, the others go on', async () => {
	const rows = [
		{ id: 'gone', account: 'a', comments: 3, fetched_at, own_comments: looked({ for: 2, times: ['2026-12-30T10:00:00.000Z'] }) },
		{ id: 'no1', account: 'b', comments: 1, fetched_at },
		{ id: 'no2', account: 'b', comments: 1, fetched_at },
		{ id: 'fine', account: 'c', comments: 1, fetched_at }
	];
	const asked = [];
	const { saved, args } = setup(rows, async (_config, account, id) => {
		asked.push(id);
		if (id === 'gone') throw Object.assign(new Error('gone'), { post: true });
		if (account === 'b') throw new Error('refused');
		return [{ at: '2026-12-31T10:00:00Z', author: 'c' }];
	});
	assert.deepEqual(await ownCommentsPass(args), { instagram: 2 });
	assert.deepEqual(asked, ['gone', 'no1', 'fine']);
	assert.deepEqual(saved, [['gone', 1], ['fine', 1]]);
});

test('without the field in PocketBase it stops rather than reading the same posts forever', async () => {
	const rows = [1, 2].map((n) => ({ id: `p${n}`, account: 'z', comments: 1, fetched_at }));
	const { saved, args } = setup(rows, async () => [], false);
	await ownCommentsPass(args);
	await ownCommentsPass(args);
	assert.equal(saved.length, 1);
});
