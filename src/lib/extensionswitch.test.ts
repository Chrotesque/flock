import { describe, expect, it } from 'vitest';
import { extensionId, readOff, withSwitch } from './extensionswitch';

describe('extension switches', () => {
	it('reads the ids switched off, and nothing from a malformed row', () => {
		expect(readOff({ off: ['a', 'b', 'a', '', 3] })).toEqual(['a', 'b']);
		for (const value of [null, undefined, 'a', [], {}, { off: 'a' }]) expect(readOff(value)).toEqual([]);
	});

	it('switches one and keeps the others, known here or not', () => {
		expect(withSwitch(['x'], 'a', false)).toEqual(['a', 'x']);
		expect(withSwitch(['a', 'x'], 'a', false)).toEqual(['a', 'x']);
		expect(withSwitch(['a', 'x'], 'a', true)).toEqual(['x']);
		expect(withSwitch([], 'a', true)).toEqual([]);
	});

	it('names an extension after its file', () => {
		expect(extensionId('/src/extensions/hello.ts')).toBe('hello');
		expect(extensionId('/src/extensions/hello.svelte.ts')).toBe('hello');
	});
});
