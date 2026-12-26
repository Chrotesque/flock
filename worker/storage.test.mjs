import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import {
	LIMIT_BYTES,
	LIMIT_FILE,
	LIMIT_REQUESTS,
	USAGE_KEY,
	hostVideo,
	readListing,
	refusal,
	signedUrl,
	storageReady,
	usageNow
} from './storage.mjs';

// AWS's published example of a signed GET ("Authenticating Requests: Using
// Query Parameters"), whose address names the bucket in its host.
test('signs an address as AWS documents it', () => {
	const url = signedUrl(
		{
			endpoint: 'https://examplebucket.s3.amazonaws.com',
			region: 'us-east-1',
			bucket: '',
			accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
			secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY'
		},
		{ key: 'test.txt', seconds: 86400, now: new Date('2013-05-24T00:00:00Z') }
	);
	assert.match(url, /^https:\/\/examplebucket\.s3\.amazonaws\.com\/test\.txt\?/);
	assert.match(url, /X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404$/);
});

const STORAGE = { endpoint: 'https://acc.r2.cloudflarestorage.com', region: 'auto', bucket: 'reels', accessKeyId: 'id', secretAccessKey: 'secret' };

test('puts the bucket in the path and never the secret in the address', () => {
	const url = signedUrl(STORAGE, { key: 'flock/a b.mp4' });
	assert.match(url, /^https:\/\/acc\.r2\.cloudflarestorage\.com\/reels\/flock\/a%20b\.mp4\?/);
	assert.ok(!url.includes('secret'));
});

test('is ready only with everything filled in', () => {
	assert.equal(storageReady(STORAGE), true);
	assert.equal(storageReady({ ...STORAGE, bucket: '' }), false);
	assert.equal(storageReady(undefined), false);
});

test('reads a listing', () => {
	const xml =
		'<ListBucketResult><IsTruncated>true</IsTruncated><NextContinuationToken>a&amp;b</NextContinuationToken>' +
		'<Contents><Key>flock/1.mp4</Key><LastModified>2026-12-26T10:00:00.000Z</LastModified><Size>5</Size></Contents>' +
		'<Contents><Key>x</Key><LastModified>2026-12-26T11:00:00.000Z</LastModified><Size>7</Size></Contents></ListBucketResult>';
	const { files, next } = readListing(xml);
	assert.deepEqual(files.map((f) => [f.key, f.size]), [['flock/1.mp4', 5], ['x', 7]]);
	assert.equal(files[0].at, Date.parse('2026-12-26T10:00:00Z'));
	assert.equal(next, 'a&b');
	assert.deepEqual(readListing('<ListBucketResult><IsTruncated>false</IsTruncated></ListBucketResult>'), { files: [], next: '' });
});

test('refuses past its own limits', () => {
	const ok = { held: 0, size: 50e6, requests: 10 };
	assert.equal(refusal(ok), '');
	assert.equal(refusal({ ...ok, held: LIMIT_BYTES - 50e6 }), '');
	assert.match(refusal({ ...ok, held: LIMIT_BYTES - 50e6 + 1 }), /own limit of 8\.0 GB/);
	assert.match(refusal({ ...ok, requests: LIMIT_REQUESTS }), /own limit of 10,000 requests/);
	assert.match(refusal({ ...ok, size: LIMIT_FILE + 1 }), /at most 300 MB/);
	assert.match(refusal({ ...ok, size: NaN }), /no known size/);
});

test('counts by UTC month', () => {
	const now = Date.parse('2027-01-01T00:30:00Z');
	assert.deepEqual(usageNow({ month: '2026-12', requests: 900 }, now), { month: '2027-01', requests: 0 });
	assert.deepEqual(usageNow({ month: '2027-01', requests: 9 }, now), { month: '2027-01', requests: 9 });
	assert.deepEqual(usageNow(null, now), { month: '2027-01', requests: 0 });
});

function fakePb(value) {
	const rows = { [USAGE_KEY]: value };
	return {
		rows,
		getSetting: async (key) => (rows[key] === undefined ? null : { value: rows[key] }),
		setSetting: async (key, next) => void (rows[key] = next)
	};
}
const video = (size) => ({ stream: Readable.from(['x']), size });

async function withFetch(answer, run) {
	const real = globalThis.fetch;
	const asked = [];
	globalThis.fetch = async (url, options = {}) => {
		asked.push(`${options.method ?? 'GET'} ${new URL(url).pathname}`);
		return answer(url, options);
	};
	try {
		return { asked, error: await run().then(() => null, (err) => err) };
	} finally {
		globalThis.fetch = real;
	}
}

test('without a storage nothing goes up, and it is not tried again', async () => {
	const v = video(5);
	const { asked, error } = await withFetch(() => assert.fail('asked'), () => hostVideo(fakePb(), v, { storage: { ...STORAGE, bucket: '' } }));
	assert.match(error.message, /not set up/);
	assert.equal(error.retry, undefined);
	assert.deepEqual(asked, []);
	assert.equal(v.stream.destroyed, true);
});

test('a full bucket stops the upload, and what was left behind is deleted first', async () => {
	const at = new Date().toISOString();
	const xml =
		`<R><IsTruncated>false</IsTruncated><Contents><Key>flock/old.mp4</Key><LastModified>2026-01-01T00:00:00Z</LastModified><Size>9</Size></Contents>` +
		`<Contents><Key>other/old</Key><LastModified>2026-01-01T00:00:00Z</LastModified><Size>1</Size></Contents>` +
		`<Contents><Key>flock/new.mp4</Key><LastModified>${at}</LastModified><Size>${LIMIT_BYTES}</Size></Contents></R>`;
	const pb = fakePb();
	const { asked, error } = await withFetch((_, o) => new Response(o.method === 'DELETE' ? null : xml, { status: o.method === 'DELETE' ? 204 : 200 }), () =>
		hostVideo(pb, video(5), { storage: STORAGE })
	);
	assert.match(error.message, /own limit of 8\.0 GB/);
	assert.equal(error.retry, undefined);
	assert.deepEqual(asked, ['GET /reels', 'DELETE /reels/flock/old.mp4']);
	assert.equal(pb.rows[USAGE_KEY].held, LIMIT_BYTES + 1);
	assert.equal(pb.rows[USAGE_KEY].requests, 1);
});

test('when the bucket or the count cannot be read, nothing goes up and a later try may', async () => {
	const down = await withFetch(() => new Response('<Error><Message>Nope</Message></Error>', { status: 500 }), () =>
		hostVideo(fakePb(), video(5), { storage: STORAGE })
	);
	assert.match(down.error.message, /500: Nope/);
	assert.equal(down.error.retry, true);
	const pb = { getSetting: async () => { throw new Error('gone'); } };
	const lost = await withFetch(() => assert.fail('asked'), () => hostVideo(pb, video(5), { storage: STORAGE }));
	assert.match(lost.error.message, /could not be read/);
	assert.equal(lost.error.retry, true);
});

test('past the month of requests the storage is not even asked', async () => {
	const pb = fakePb({ month: new Date().toISOString().slice(0, 7), requests: LIMIT_REQUESTS });
	const { asked, error } = await withFetch(() => assert.fail('asked'), () => hostVideo(pb, video(5), { storage: STORAGE }));
	assert.match(error.message, /requests a month/);
	assert.deepEqual(asked, []);
});
