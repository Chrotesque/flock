/**
 * How an upload's product name is shown (the Calendar's boxes and hover
 * card): the part before a colon — "Ball Guys" for "Ball Guys: Merge
 * Party" — and, for a name written all in capitals, as a title is
 * capitalised. A name with any lower case is taken as written: that was
 * a choice. The name itself is stored as typed.
 */

/** Words a title leaves lower case, unless they start or end it. */
const SMALL = new Set(['a', 'an', 'the', 'and', 'but', 'or', 'nor', 'for', 'at', 'by', 'in', 'of', 'on', 'to', 'as', 'vs']);

/** Roman numerals stay capitals: "Half-Life II". */
const ROMAN = /^[IVX]+$/;

function capitalise(word: string): string {
	if (ROMAN.test(word)) return word;
	// Each part of a hyphenated word; after an apostrophe it stays lower ("Don't").
	return word
		.toLowerCase()
		.split('-')
		.map((part) => part.replace(/\p{L}/u, (letter) => letter.toUpperCase()))
		.join('-');
}

/** A name in capitals only, capitalised as a title; any other name as it is. */
export function normalCase(name: string): string {
	if (!/\p{Lu}/u.test(name) || /\p{Ll}/u.test(name)) return name;
	// Each part after a colon is a title of its own: its first word is capitalised.
	return name
		.split(/(:\s*)/)
		.map((part, i) => {
			if (i % 2 === 1) return part;
			const words = part.split(/(\s+)/);
			const real = words.map((w, j) => (j % 2 === 0 && w ? j : -1)).filter((j) => j >= 0);
			const first = real[0];
			const last = real[real.length - 1];
			return words
				.map((word, j) => {
					if (j % 2 === 1 || !word) return word;
					const bare = word.toLowerCase().replace(/[^\p{L}]/gu, '');
					return j !== first && j !== last && SMALL.has(bare) ? word.toLowerCase() : capitalise(word);
				})
				.join('');
		})
		.join('');
}

/** What the Calendar shows for a product name: the part before a colon, capitalised as a title. */
export function productLabel(name: string): string {
	const trimmed = name.trim();
	const colon = trimmed.indexOf(':');
	const head = colon > 0 ? trimmed.slice(0, colon).trim() : trimmed;
	return normalCase(head || trimmed);
}

/** The product names in use, for the name field to suggest: one per name whatever its case, in its most common spelling, A to Z. */
export function usedNames(names: string[]): string[] {
	const byName = new Map<string, Map<string, number>>();
	for (const raw of names) {
		const name = raw.trim();
		if (!name) continue;
		const spellings = byName.get(name.toLowerCase()) ?? new Map<string, number>();
		spellings.set(name, (spellings.get(name) ?? 0) + 1);
		byName.set(name.toLowerCase(), spellings);
	}
	return [...byName.values()]
		.map((spellings) => [...spellings].reduce((best, one) => (one[1] > best[1] ? one : best))[0])
		.sort((a, b) => a.localeCompare(b));
}

/** A post, as far as its upload's product name goes. */
interface NamedPost {
	job: string;
	title: string;
	jobTitle: string;
	status: string;
	submission?: string;
	product?: string;
}

/** The uploads that share an upload's product name: itself and every other of its submission, each with its titles (a failed or cancelled post's left out). */
export function uploadsNamed(posts: NamedPost[], job: string): { job: string; product: string; titles: string[] }[] {
	const submission = posts.find((p) => p.job === job)?.submission;
	const jobs = [...new Set([job, ...(submission ? posts.filter((p) => p.submission === submission).map((p) => p.job) : [])])];
	return jobs.map((id) => {
		const mine = posts.filter((p) => p.job === id);
		const live = mine.filter((p) => p.status !== 'failed' && p.status !== 'cancelled');
		return {
			job: id,
			product: (mine[0]?.product ?? '').trim(),
			titles: [mine[0]?.jobTitle ?? '', ...live.map((p) => p.title)].filter(Boolean)
		};
	});
}
