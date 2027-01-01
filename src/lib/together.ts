/**
 * Reads of single keys asked for at the same moment, as one: a page's start
 * asks for some fifty settings, and a browser has only a few requests in the
 * air at a time, so each of them kept the numbers waiting. Nothing is
 * remembered: asked again later, a key is read again.
 */
export function together<T>(
	/** Reads the keys; one it does not answer has no value. */
	read: (keys: string[]) => Promise<Map<string, T>>,
	most = 40
): (key: string) => Promise<T | undefined> {
	let asked: Map<string, { resolve: (value: T | undefined) => void; reject: (err: unknown) => void }[]> | null = null;

	async function send(batch: NonNullable<typeof asked>) {
		try {
			const values = await read([...batch.keys()]);
			for (const [key, callers] of batch) {
				// Each its own copy: one may change what it was given.
				callers.forEach((c, i) => c.resolve(i === 0 ? values.get(key) : structuredClone(values.get(key))));
			}
		} catch (err) {
			for (const callers of batch.values()) for (const c of callers) c.reject(err);
		}
	}

	return (key) =>
		new Promise((resolve, reject) => {
			if (!asked || (asked.size >= most && !asked.has(key))) {
				const batch: NonNullable<typeof asked> = new Map();
				asked = batch;
				setTimeout(() => {
					if (asked === batch) asked = null;
					void send(batch);
				});
			}
			asked.set(key, [...(asked.get(key) ?? []), { resolve, reject }]);
		});
}
