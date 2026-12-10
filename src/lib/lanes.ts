/**
 * Lanes in a Calendar day (v0.24.4): a submission framed over several hours
 * (a span) that shares an hour with another upload's box gets a lane of its
 * own, side by side, so the frames do not cross. Boxes that only share an
 * hour with each other stay together in one lane. At most `MAX_LANES`; more
 * share the last one.
 */
export const MAX_LANES = 4;

export interface LaneBox {
	/** The box's group: a submission's id, else the upload's. */
	group: string;
	hour: number;
	/** Part of a span (a frame over several hours). */
	span: boolean;
}

export interface DayLanes {
	lanes: number;
	/** The lane of a span by its group, of any other box by `group@hour`. */
	lane: Map<string, number>;
}

export function laneKey(box: LaneBox): string {
	return box.span ? box.group : `${box.group}@${box.hour}`;
}

export function dayLanes(boxes: LaneBox[]): DayLanes {
	// One interval per span, one per other box.
	const intervals = new Map<string, { from: number; to: number; span: boolean }>();
	for (const box of boxes) {
		const k = laneKey(box);
		const had = intervals.get(k);
		if (had) {
			had.from = Math.min(had.from, box.hour);
			had.to = Math.max(had.to, box.hour);
		} else intervals.set(k, { from: box.hour, to: box.hour, span: box.span });
	}
	const order = [...intervals].sort(
		([ka, a], [kb, b]) => a.from - b.from || Number(b.span) - Number(a.span) || ka.localeCompare(kb)
	);
	const placed: { from: number; to: number; span: boolean; lane: number }[] = [];
	const lane = new Map<string, number>();
	let lanes = 1;
	for (const [k, iv] of order) {
		let pick = 0;
		while (
			pick < MAX_LANES - 1 &&
			placed.some((p) => p.lane === pick && (p.span || iv.span) && p.from <= iv.to && iv.from <= p.to)
		)
			pick++;
		placed.push({ ...iv, lane: pick });
		lane.set(k, pick);
		lanes = Math.max(lanes, pick + 1);
	}
	return { lanes, lane };
}
