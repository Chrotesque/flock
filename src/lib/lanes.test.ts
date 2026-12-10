import { describe, expect, it } from 'vitest';
import { dayLanes, laneKey, type LaneBox } from './lanes';

const box = (group: string, hour: number, span = false): LaneBox => ({ group, hour, span });

describe('dayLanes', () => {
	it('keeps one lane when nothing crosses a span', () => {
		const r = dayLanes([box('a', 9), box('b', 9), box('s', 21, true), box('s', 23, true)]);
		expect(r.lanes).toBe(1);
	});

	it('gives a span its own lane beside a box inside its hours', () => {
		const boxes = [box('s', 21, true), box('s', 23, true), box('b', 22)];
		const r = dayLanes(boxes);
		expect(r.lanes).toBe(2);
		expect(r.lane.get('s')).toBe(0);
		expect(r.lane.get(laneKey(boxes[2]))).toBe(1);
	});

	it('puts two crossing spans side by side and caps at four lanes', () => {
		const boxes = [
			box('s1', 10, true), box('s1', 15, true),
			box('s2', 11, true), box('s2', 14, true),
			box('a', 12), box('b', 12), box('c', 13), box('d', 13)
		];
		const r = dayLanes(boxes);
		expect(r.lane.get('s1')).toBe(0);
		expect(r.lane.get('s2')).toBe(1);
		expect(r.lane.get('a@12')).toBe(2);
		expect(r.lane.get('b@12')).toBe(2);
		expect(r.lanes).toBe(3);
		const many = dayLanes([1, 2, 3, 4, 5].flatMap((n) => [box(`s${n}`, 10, true), box(`s${n}`, 12, true)]));
		expect(many.lanes).toBe(4);
		expect(many.lane.get('s5')).toBe(3);
	});
});
