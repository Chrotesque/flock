import { RowPicker } from './newest';
import { pb } from './pb';

export type Raw = Record<string, unknown>;

/** Rows in the order they arrive, a batch per piece of the answer. */
export async function* streamRows(collection: string, query: Record<string, string>, signal?: AbortSignal): AsyncGenerator<Raw[]> {
	const url = pb.buildURL(`/api/collections/${collection}/records`);
	const response = await fetch(`${url}?${new URLSearchParams({ skipTotal: '1', ...query })}`, { signal });
	if (!response.ok || !response.body) {
		throw Object.assign(new Error(`PocketBase answered ${response.status} for ${collection}.`), { status: response.status });
	}
	const reader = response.body.getReader();
	const decoder = new TextDecoder();
	const picker = new RowPicker();
	try {
		for (;;) {
			const { done, value } = await reader.read();
			const rows = picker.push(decoder.decode(value, { stream: !done }));
			if (rows.length) yield rows;
			if (done) return;
		}
	} finally {
		// Left early, by a caller that has what it needs: the rest is not fetched.
		void reader.cancel().catch(() => {});
	}
}
