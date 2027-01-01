import { describe, expect, it } from 'vitest';
import { together } from './together';

const table = new Map<string, { n: number }>([
	['a', { n: 1 }],
	['b', { n: 2 }]
]);

describe('together', () => {
	it('reads what is asked for at once in one go', async () => {
		const reads: string[][] = [];
		const get = together(async (keys) => (reads.push(keys), table));
		expect(await Promise.all([get('a'), get('b'), get('none')])).toEqual([{ n: 1 }, { n: 2 }, undefined]);
		expect(reads).toEqual([['a', 'b', 'none']]);
	});
	it('reads again when asked later, and gives each caller its own value', async () => {
		const reads: string[][] = [];
		const get = together(async (keys) => (reads.push(keys), table));
		const [one, two] = await Promise.all([get('a'), get('a')]);
		expect(one).toEqual(two);
		expect(one).not.toBe(two);
		await get('a');
		expect(reads).toEqual([['a'], ['a']]);
	});
	it('splits what is more than one request may ask', async () => {
		const reads: string[][] = [];
		const get = together(async (keys) => (reads.push(keys), table), 2);
		await Promise.all([get('a'), get('b'), get('c')]);
		expect(reads).toEqual([['a', 'b'], ['c']]);
	});
	it('tells every caller that it failed', async () => {
		const get = together(async () => {
			throw new Error('away');
		});
		const answers = await Promise.allSettled([get('a'), get('b')]);
		expect(answers.map((a) => a.status)).toEqual(['rejected', 'rejected']);
	});
});
