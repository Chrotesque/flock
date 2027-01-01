import { tick, untrack } from 'svelte';
import { dropLarge, isOld, keepLarge, keptLarge } from '../pagecache';
import { cacheOrder, inCacheOrder } from '../loading';
import { covers, dayEdge, frontier, lookAt, NOTHING, pbTime, reaches, rowTime, type BrandView, type Look, type Progress } from '../newest';
import { streamRows, type Raw } from '../rowstream';
import { accounts } from './accounts.svelte';
import { brands } from './brands.svelte';
import { general } from './general.svelte';

/**
 * The reading behind every page of numbers or posts, and the way a new one is
 * to be built: newest first, brand by brand (the rules are newest.ts).
 *
 * A store names the collections it is made of (`StreamDef`); a page says
 * which brands it shows (`want`). Those are read at once: what this browser
 * kept from the last visit first, then only the rows changed since, or with
 * nothing kept every row, drawn day by day as the days come in. Once no page
 * waits for anything, the brands ticked under Settings → Other → Loading
 * follow in their order, in small portions with pauses between, each only
 * when the one before it is done on every store.
 */

export interface StreamDef<Row extends { id: string }> {
	name: string;
	collection: string;
	/** What is read of a row; always with `id`, `updated` and the sort field. */
	fields: string;
	expand?: string;
	/** The date field it is read by, newest first. */
	sort: string;
	/** How much later than its video a row of it can be, in ms (newest.ts `frontier`). */
	lead?: number;
	/** The brand's rows as a PocketBase filter; '' for all of them, null for none. */
	filter: (brand: string) => string | null;
	/** Whether a held row is the brand's: the same rule as `filter`. */
	belongs: (row: Row, brand: string) => boolean;
	/** The rows changed since, for one that also shows another collection's fields. */
	changed?: (since: string) => string;
	/** The collections whose newest change is where the next read for changes starts; its own by default. */
	changes?: string[];
	map: (raw: Raw) => Row;
}

class Stream<Row extends { id: string }> {
	rows = new Map<string, Row>();
	/** Replaced whole, so what is drawn from it is worked out once per change. */
	list = $state.raw<Row[]>([]);
	dirty = false;
	#updated = new Map<string, string>();

	constructor(readonly def: StreamDef<Row>) {}

	/** An answer that was overtaken by realtime meanwhile is not put over it. */
	put(raw: Raw): boolean {
		const id = String(raw.id);
		const updated = String(raw.updated ?? '');
		const held = this.#updated.get(id);
		if (held && updated && (updated < held || (updated === held && this.rows.has(id)))) return false;
		this.rows.set(id, this.def.map(raw));
		this.#updated.set(id, updated);
		this.dirty = true;
		return true;
	}

	restore(rows: Row[]) {
		for (const row of rows) if (!this.rows.has(row.id)) this.rows.set(row.id, row);
		this.dirty = true;
	}

	drop(id: string) {
		if (!this.rows.delete(id)) return;
		this.#updated.delete(id);
		this.dirty = true;
	}

	show() {
		if (!this.dirty) return;
		this.dirty = false;
		this.list = [...this.rows.values()];
	}
}

/** How far a brand's first read has come, kept when something more urgent cuts in. */
interface Part extends Progress {
	last: string;
	strict: boolean;
	seen: Set<string>;
}

interface Filling {
	startedAt: number;
	cursors: Promise<Record<string, string>>;
	parts: Map<string, Part>;
}

interface KeptBrand {
	/** The filters it was read with: another account's rows are never shown as the brand's. */
	made: string;
	cursors: Record<string, string>;
	rows: Record<string, { id: string }[]>;
}

interface Ask {
	brands: string[];
	/** With several brands, each is read back to here before any is read further. */
	since: number;
	/** Days to read before anything else. */
	window: [number, number] | null;
}

interface Pace {
	size: number;
	/** ms between portions; 0 for none, and then the collections are read side by side. */
	pause: number;
}

const FULL: Pace = { size: 1000, pause: 0 };
const TRICKLE: Pace = { size: 60, pause: 700 };
/** The background starts once the page has been quiet for so long. */
const SETTLE_MS = 1500;
/** A brand no page shows is read again this often at most. */
const BACKGROUND_EVERY_MS = 10 * 60_000;
/** An open page puts its numbers away this often, and whenever it is left. */
const KEEP_EVERY_MS = 10 * 60_000;
/** Deleted rows are looked for on the first read of a visit, and this often from then on. */
const SWEEP_EVERY_MS = 15 * 60_000;
/** Changes are read from a little before the last one seen: the clocks of two writes can cross. */
const OVERLAP_MS = 30_000;
/** A number glows for 1.3 s (app.css); only then is its brand as ever. */
const GLOW_MS = 1500;
/** At most so often is a page redrawn while rows arrive, and never more than a quarter of the time. */
const REDRAW_MS = 100;
/** A stretch is read a little further than asked, so its first day is in with everything that belongs to it. */
const MARGIN_MS = 3 * 24 * 3_600_000;
/** A first read that took longer than this is followed by one for what changed meanwhile. */
const SLOW_MS = 4000;

const aborted = (err: unknown) => err instanceof DOMException && err.name === 'AbortError';
const join = (parts: (string | false)[]) => parts.filter(Boolean).join(' && ');

function wait(ms: number, signal: AbortSignal): Promise<void> {
	return new Promise((resolve, reject) => {
		if (signal.aborted) return reject(signal.reason);
		const timer = setTimeout(resolve, ms);
		signal.addEventListener('abort', () => (clearTimeout(timer), reject(signal.reason)), { once: true });
	});
}

const stores: NewestFirst[] = [];
let trickling: AbortController | null = null;
let trickleTimer: ReturnType<typeof setTimeout> | undefined;

/** The background: the next brand in the order that any store is behind on, until there is none. */
function startTrickle() {
	clearTimeout(trickleTimer);
	trickleTimer = setTimeout(() => void trickle(), SETTLE_MS);
}

function stopTrickle() {
	clearTimeout(trickleTimer);
	trickling?.abort();
	trickling = null;
}

/** Once no page has been waiting for a moment: when whatever else is read at the start may begin. */
export async function quiet(): Promise<void> {
	do await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
	while (stores.some((s) => s.loading));
}

async function trickle() {
	if (trickling || stores.some((s) => s.loading)) return;
	const control = (trickling = new AbortController());
	try {
		await Promise.all([general.load(), brands.load(), accounts.load()]);
		const order = cacheOrder(general.value.cacheBrands, brands.ordered.map((b) => b.id)).filter((b) => b.on);
		for (const { id } of order) {
			for (const store of stores) {
				if (control.signal.aborted) return;
				await store.background(id, control.signal);
			}
		}
	} catch {
		// Cut off by a page, or the server away: the next page to finish reading starts it again.
	} finally {
		if (trickling === control) trickling = null;
	}
}

export class NewestFirst {
	/** What is held of each brand (newest.ts). */
	views = $state.raw<Record<string, BrandView>>({});
	/** A page is waiting for something. */
	loading = $state(false);
	error = $state('');

	#streams: Stream<{ id: string }>[] = [];
	#asks = new Map<string, Ask>();
	#due = new Set<string>();
	#cursors: Record<string, Record<string, string>> = {};
	#made: Record<string, string> = {};
	#filling = new Map<string, Filling>();
	#restoring = new Map<string, Promise<void>>();
	#sweptAt: Record<string, number> = {};
	/** Caught up, but not yet looked through for what was deleted: that comes once every brand's numbers are fresh. */
	#unswept = new Set<string>();
	#keptAt: Record<string, number> = {};
	#running: Promise<void> | null = null;
	#inHand: { brand: string; control: AbortController } | null = null;
	#drawnAt = 0;
	#drawCost = 0;
	#settled = false;

	/** `before` is waited for before the first numbers show: what every one of them is drawn with. */
	constructor(
		readonly name: string,
		private before: () => Promise<unknown> = async () => {},
		/** Keys this page's data was kept under once. */
		private formerly: string[] = []
	) {
		stores.push(this);
	}

	stream<Row extends { id: string }>(def: StreamDef<Row>): Stream<Row> {
		const stream = new Stream(def);
		this.#streams.push(stream as unknown as Stream<{ id: string }>);
		return stream;
	}

	/* ---- what a page asks ---- */

	viewOf(brand: string): BrandView {
		return this.views[brand] ?? NOTHING;
	}

	/** From here on every brand's days are in. */
	edge(ids: string[]): number {
		return ids.length ? Math.max(...ids.map((id) => (this.viewOf(id).whole ? -Infinity : this.viewOf(id).edge))) : Infinity;
	}

	reached(ids: string[], at: number): boolean {
		return ids.length > 0 && ids.every((id) => reaches(this.viewOf(id), at));
	}

	covered(ids: string[], from: number, to: number): boolean {
		return ids.length > 0 && ids.every((id) => covers(this.viewOf(id), from, to));
	}

	whole(ids: string[]): boolean {
		return this.reached(ids, -Infinity);
	}

	/** Read to the end since the page opened: what may be acted on, not only looked at. */
	current(ids: string[]): boolean {
		return ids.length > 0 && ids.every((id) => this.viewOf(id).current);
	}

	look(brand: string, at: number, now: number): Look {
		return lookAt(this.viewOf(brand), at, now);
	}

	/** As `look`, for what is worked out from all of them back to `at`. */
	lookBack(ids: string[], at: number, now: number): Look {
		const looks = ids.map((id) => this.look(id, at, now));
		return looks.includes('old') ? 'old' : looks.includes('lit') ? 'lit' : '';
	}

	/** Something old is still on screen. */
	outdated(ids: string[], now: number): boolean {
		return ids.some((id) => {
			const view = this.viewOf(id);
			return view.reviving ? view.fresh > -Infinity : isOld(view.readAt, now);
		});
	}

	readAt(ids: string[]): number {
		const read = ids.map((id) => this.viewOf(id).readAt).filter((at) => at > 0);
		return read.length ? Math.min(...read) : 0;
	}

	/**
	 * The brands a page shows from now on, until it asks for others or leaves
	 * (`[]`). Resolves once they are read.
	 */
	want(page: string, ids: string[], { since = -Infinity, window = null }: { since?: number; window?: [number, number] | null } = {}): Promise<void> {
		// Often called from an effect, which must follow the page's choice and not the reading.
		return untrack(() => {
			const before = this.#asks.get(page)?.brands ?? [];
			if (ids.length === 0) this.#asks.delete(page);
			else this.#asks.set(page, { brands: ids, since, window });
			for (const id of ids) {
				// Nothing followed it live while no page showed it: what is held may be a while old.
				if (before.includes(id) && this.viewOf(id).current) continue;
				this.#due.add(id);
				if (this.viewOf(id).current) this.#set(id, { current: false });
			}
			return this.#run();
		});
	}

	/** Reads what changed in every brand a page shows. */
	refresh(): Promise<void> {
		return untrack(() => {
			for (const id of this.#wanted()) this.#due.add(id);
			return this.#run();
		});
	}

	/** Brings back what the last visit kept of the brands; whether that is all of them. */
	async held(ids: string[]): Promise<boolean> {
		if (accounts.list.length === 0) await accounts.load();
		for (const id of ids) {
			this.#check(id);
			await this.#restore(id);
		}
		return this.whole(ids);
	}

	/** A row as realtime sent it. */
	put(stream: string, raw: Raw, action: string) {
		const s = this.#streams.find((x) => x.def.name === stream);
		if (!s) return;
		if (action === 'delete') s.drop(String(raw.id));
		else s.put(raw);
		s.show();
	}

	/** Held rows changed here, ahead of their next read. */
	patch<Row extends { id: string }>(stream: Stream<Row>, change: (row: Row) => Row) {
		for (const [id, row] of stream.rows) {
			const next = change(row);
			if (next !== row) {
				stream.rows.set(id, next);
				stream.dirty = true;
			}
		}
		stream.show();
	}

	/** Puts every brand read to the end away for the next visit, when it is newer than what is kept by `every`. */
	keep(every = 0) {
		const order = cacheOrder(general.value.cacheBrands, brands.ordered.map((b) => b.id));
		for (const [id, view] of Object.entries(this.views)) {
			if (!view.current || view.reviving || view.readAt - (this.#keptAt[id] ?? 0) <= every) continue;
			this.#keptAt[id] = view.readAt;
			if (order.find((b) => b.id === id)?.on === false) {
				void dropLarge(this.#key(id));
				continue;
			}
			const rows = Object.fromEntries(
				this.#streams.map((s) => [s.def.name, [...s.rows.values()].filter((row) => s.def.belongs(row, id))])
			);
			void keepLarge(this.#key(id), { made: this.#made[id], cursors: this.#cursors[id], rows } satisfies KeptBrand, view.readAt);
		}
	}

	/* ---- the work ---- */

	#key(brand: string): string {
		return `newest:${this.name}:${brand}`;
	}

	#wanted(): string[] {
		const ids = [...new Set([...this.#asks.values()].flatMap((a) => a.brands))];
		return inCacheOrder(ids, cacheOrder(general.value.cacheBrands, brands.ordered.map((b) => b.id)));
	}

	#set(brand: string, change: Partial<BrandView>) {
		this.views = { ...this.views, [brand]: { ...this.viewOf(brand), ...change } };
	}

	#run(): Promise<void> {
		// Something no page shows any more makes way.
		if (this.#inHand && !this.#wanted().includes(this.#inHand.brand)) this.#inHand.control.abort();
		this.#running ??= this.#loop().finally(() => {
			this.#running = null;
			this.loading = false;
			this.keep(KEEP_EVERY_MS);
			startTrickle();
		});
		return this.#running;
	}

	async #loop() {
		if (this.#wanted().length === 0) return;
		stopTrickle();
		this.loading = true;
		try {
			// The last visit's are there at once; without them nothing says which account is whose.
			if (brands.list.length === 0) await brands.load();
			if (accounts.list.length === 0) await accounts.load();
			if (!this.#settled) {
				this.#settled = true;
				// Both may have been the last visit's: once read, a brand on another account starts over.
				void Promise.all([brands.load(), accounts.load()]).then(() => this.#run());
			}
			const before = this.before();
			before.catch(() => {});
			for (;;) {
				let next = await this.#next();
				if (!next) {
					await before;
					// Asked for while that was waited for.
					next = await this.#next();
				}
				if (!next) break;
				const control = new AbortController();
				this.#inHand = { brand: next.brand, control };
				try {
					await next.work(control.signal, before);
				} catch (err) {
					if (!aborted(err)) throw err;
				} finally {
					this.#inHand = null;
				}
			}
			this.error = '';
		} catch (err) {
			this.error = err instanceof Error ? err.message : String(err);
			this.#due.clear();
		}
	}

	/** What the pages wait for most: their days, each brand's newest stretch, what changed, then the older rows. */
	async #next(): Promise<{ brand: string; work: (signal: AbortSignal, before: Promise<unknown>) => Promise<void> } | null> {
		const wanted = this.#wanted();
		for (const brand of wanted) {
			this.#check(brand);
			await this.#restore(brand);
		}
		const asks = [...this.#asks.values()];
		const open = wanted.filter((id) => !this.viewOf(id).whole);
		for (const brand of open) {
			const days = asks.find((a) => a.window && a.brands.includes(brand))?.window;
			if (days && !covers(this.viewOf(brand), ...days)) return { brand, work: (signal) => this.#days(brand, days, signal) };
		}
		for (const brand of wanted) {
			if (this.viewOf(brand).whole) {
				if (this.#due.has(brand)) return { brand, work: (signal) => this.#catchUp(brand, FULL, signal) };
				continue;
			}
			const since = Math.min(...asks.filter((a) => a.brands.includes(brand)).map((a) => a.since));
			if (wanted.length > 1 && Number.isFinite(since) && !reaches(this.viewOf(brand), since)) {
				return { brand, work: (signal, before) => this.#fill(brand, FULL, signal, before, since - MARGIN_MS) };
			}
		}
		if (open.length) return { brand: open[0], work: (signal, before) => this.#fill(open[0], FULL, signal, before) };
		const brand = wanted.find((id) => this.#unswept.has(id));
		return brand === undefined ? null : { brand, work: (signal) => this.sweep(brand, signal) };
	}

	/** One brand in the background: caught up when it is a while ago, else read from where it was left. */
	async background(brand: string, signal: AbortSignal) {
		this.#check(brand);
		await this.#restore(brand);
		if (this.viewOf(brand).whole) {
			if (this.viewOf(brand).current && Date.now() - this.viewOf(brand).readAt < BACKGROUND_EVERY_MS) return;
			await this.#catchUp(brand, TRICKLE, signal);
		} else {
			await this.#fill(brand, TRICKLE, signal, Promise.resolve());
			if (!this.viewOf(brand).current) await this.#catchUp(brand, TRICKLE, signal);
		}
		if (this.#unswept.has(brand)) await this.sweep(brand, signal);
		this.keep();
		await wait(TRICKLE.pause, signal);
	}

	/** Another account chosen for the brand: what is held under the old one no longer counts. */
	#check(brand: string) {
		const made = JSON.stringify(this.#streams.map((s) => s.def.filter(brand)));
		if (this.#made[brand] === made) return;
		const first = this.#made[brand] === undefined;
		this.#made[brand] = made;
		if (first) return;
		this.#filling.delete(brand);
		this.#set(brand, NOTHING);
	}

	#restore(brand: string): Promise<void> {
		let restoring = this.#restoring.get(brand);
		if (!restoring) this.#restoring.set(brand, (restoring = this.#take(brand)));
		return restoring;
	}

	async #take(brand: string) {
		for (const key of this.formerly.splice(0)) void dropLarge(key);
		const kept = await keptLarge<KeptBrand>(this.#key(brand));
		if (!kept || kept.value.made !== this.#made[brand] || this.viewOf(brand).whole) return;
		for (const s of this.#streams) s.restore(kept.value.rows[s.def.name] ?? []);
		this.#cursors[brand] = kept.value.cursors;
		this.#keptAt[brand] = kept.at;
		this.#show();
		this.#set(brand, { whole: true, edge: -Infinity, readAt: kept.at });
	}

	#show() {
		for (const s of this.#streams) s.show();
	}

	/** Shows what has come in, when a day is complete and the page had time to draw the last one. */
	async #draw(change: () => void, force = false) {
		if (!force && performance.now() - this.#drawnAt < Math.max(REDRAW_MS, this.#drawCost * 3)) return;
		const from = performance.now();
		this.#show();
		change();
		await tick();
		this.#drawCost = performance.now() - from;
		// Rows already here would be taken in one after the other with no paint in between.
		await new Promise((resolve) => setTimeout(resolve));
		this.#drawnAt = performance.now();
	}

	/** The newest change of each read's collections: where the next one for changes takes up. */
	async #newestChanges(): Promise<Record<string, string>> {
		const out: Record<string, string> = {};
		await Promise.all(
			this.#streams.map(async ({ def }) => {
				const times = await Promise.all(
					(def.changes ?? [def.collection]).map(async (collection) => {
						try {
							for await (const [row] of streamRows(collection, { perPage: '1', sort: '-updated', fields: 'id,updated' })) return rowTime(row.updated);
						} catch (err) {
							if ((err as { status?: number }).status !== 404) throw err;
						}
						return 0;
					})
				);
				out[def.name] = pbTime(Math.max(0, Math.max(...times.filter(Number.isFinite), 0) - OVERLAP_MS));
			})
		);
		return out;
	}

	/** Each read of the brand: side by side for a page, one after the other in the background. */
	async #each(pace: Pace, work: (s: Stream<{ id: string }>) => Promise<void>) {
		if (pace.pause === 0) await Promise.all(this.#streams.map(work));
		else for (const s of this.#streams) await work(s);
	}

	/**
	 * Reads on from where a brand's read stands, newest first, back to `since`
	 * or to its end; each portion starts at the last row's moment, so rows
	 * written meanwhile shift nothing.
	 */
	async #fill(brand: string, pace: Pace, signal: AbortSignal, before: Promise<unknown>, since = -Infinity) {
		let filling = this.#filling.get(brand);
		if (!filling) {
			const cursors = this.#newestChanges();
			cursors.catch(() => {});
			filling = {
				startedAt: Date.now(),
				cursors,
				parts: new Map(this.#streams.map((s) => [s.def.name, { at: Infinity, done: false, lead: s.def.lead, last: '', strict: false, seen: new Set<string>() }]))
			};
			this.#filling.set(brand, filling);
		}
		const { parts, startedAt } = filling;
		let ready = false;
		void before.finally(() => (ready = true)).catch(() => {});
		const draw = async (force = false) => {
			const edge = dayEdge(frontier([...parts.values()]));
			// A brand nobody looks at is shown once, when it is done.
			if (pace.pause > 0 || (!force && (!ready || edge >= this.viewOf(brand).edge))) return;
			await this.#draw(() => this.#set(brand, { edge, fresh: edge }), force);
		};
		try {
			await this.#each(pace, async (s) => {
				const part = parts.get(s.def.name)!;
				const filter = s.def.filter(brand);
				if (filter === null) part.done = true;
				while (!part.done && part.at > since) {
					let count = 0;
					let news = 0;
					let last = part.last;
					try {
						const query = {
							perPage: String(pace.size),
							sort: `-${s.def.sort}`,
							fields: s.def.fields,
							...(s.def.expand ? { expand: s.def.expand } : {}),
							filter: join([
								filter ? `(${filter})` : false,
								part.last && `${s.def.sort} ${part.strict ? '<' : '<='} '${part.last}'`,
								Number.isFinite(since) && `${s.def.sort} >= '${pbTime(since)}'`
							])
						};
						for await (const rows of streamRows(s.def.collection, query, signal)) {
							for (const raw of rows) {
								count++;
								if (!part.seen.has(String(raw.id))) news++;
								part.seen.add(String(raw.id));
								s.put(raw);
								last = String(raw[s.def.sort] ?? '');
							}
							const at = rowTime(last);
							if (Number.isFinite(at)) part.at = Math.min(part.at, at);
							await draw();
						}
					} catch (err) {
						// A collection this PocketBase does not have yet holds nothing.
						if ((err as { status?: number }).status !== 404) throw err;
					}
					part.last = last;
					part.strict = news === 0;
					if (count < pace.size) {
						if (Number.isFinite(since)) {
							part.at = since;
							part.last = pbTime(since);
							part.strict = true;
						} else part.done = true;
					}
					if (pace.pause > 0) await wait(pace.pause, signal);
				}
			});
			await before.catch(() => {});
			if ([...parts.values()].some((p) => !p.done)) return await draw(true);
			this.#cursors[brand] = await filling.cursors;
		} catch (err) {
			// Where it stood is only good for going on soon: what it passed may have changed by then.
			if (!aborted(err)) this.#filling.delete(brand);
			throw err;
		}
		this.#filling.delete(brand);
		const slow = Date.now() - startedAt > SLOW_MS;
		if (slow) this.#due.add(brand);
		else this.#due.delete(brand);
		this.#sweptAt[brand] = startedAt;
		await this.#draw(
			() => this.#set(brand, { whole: true, edge: -Infinity, fresh: -Infinity, readAt: startedAt, current: !slow, reviving: false }),
			true
		);
	}

	/** The days a page opens on, before all else. */
	async #days(brand: string, [from, to]: [number, number], signal: AbortSignal) {
		await Promise.all(
			this.#streams.map(async (s) => {
				const filter = s.def.filter(brand);
				if (filter === null) return;
				const query = {
					perPage: '1000',
					sort: `-${s.def.sort}`,
					fields: s.def.fields,
					...(s.def.expand ? { expand: s.def.expand } : {}),
					filter: join([filter && `(${filter})`, `${s.def.sort} >= '${pbTime(from)}'`, `${s.def.sort} < '${pbTime(to)}'`])
				};
				for await (const rows of streamRows(s.def.collection, query, signal)) for (const raw of rows) s.put(raw);
			})
		);
		await this.#draw(() => this.#set(brand, { window: [from, to] }), true);
	}

	/** Only what changed since the brand was last read, newest first, and now and then what was deleted. */
	async #catchUp(brand: string, pace: Pace, signal: AbortSignal) {
		const startedAt = Date.now();
		const reviving = pace.pause === 0 && isOld(this.viewOf(brand).readAt, startedAt);
		if (reviving) this.#set(brand, { reviving: true, fresh: Infinity });
		const cursors = this.#newestChanges();
		cursors.catch(() => {});
		const since = this.#cursors[brand] ?? {};
		const parts = new Map<string, Progress>(this.#streams.map((s) => [s.def.name, { at: Infinity, done: false, lead: s.def.lead }]));
		const draw = async () => {
			const fresh = dayEdge(frontier([...parts.values()]));
			if (!reviving || fresh >= this.viewOf(brand).fresh) return;
			await this.#draw(() => this.#set(brand, { fresh }));
		};
		const read = this.#each(pace, async (s) => {
			const part = parts.get(s.def.name)!;
			const filter = s.def.filter(brand);
			const from = since[s.def.name] ?? pbTime(0);
			try {
				for (let page = 1; filter !== null; page++) {
					let count = 0;
					const query = {
						page: String(page),
						perPage: '1000',
						sort: `-${s.def.sort},id`,
						fields: s.def.fields,
						...(s.def.expand ? { expand: s.def.expand } : {}),
						filter: join([filter ? `(${filter})` : false, `(${s.def.changed?.(from) ?? `updated >= '${from}'`})`])
					};
					for await (const rows of streamRows(s.def.collection, query, signal)) {
						count += rows.length;
						for (const raw of rows) {
							s.put(raw);
							const at = rowTime(raw[s.def.sort]);
							if (Number.isFinite(at)) part.at = Math.min(part.at, at);
						}
						await draw();
					}
					if (count < 1000) break;
				}
			} catch (err) {
				if ((err as { status?: number }).status !== 404) throw err;
			}
			part.done = true;
			await draw();
			if (pace.pause > 0) await wait(pace.pause, signal);
		});
		try {
			await read;
			this.#cursors[brand] = await cursors;
		} catch (err) {
			// Not read after all: everything held is as old as it was.
			if (reviving && !aborted(err)) this.#set(brand, { reviving: false });
			throw err;
		}
		this.#due.delete(brand);
		await this.#draw(
			() => this.#set(brand, { fresh: -Infinity, readAt: startedAt, current: true }),
			true
		);
		if (reviving) setTimeout(() => this.#set(brand, { reviving: false }), GLOW_MS);
		if (startedAt - (this.#sweptAt[brand] ?? 0) > SWEEP_EVERY_MS) this.#unswept.add(brand);
	}

	/** Takes out what the server no longer has, and reads what it has and this page does not. */
	async sweep(brand: string, signal?: AbortSignal, only?: string) {
		const at = Date.now();
		for (const s of this.#streams) {
			if (only && s.def.name !== only) continue;
			const filter = s.def.filter(brand);
			if (filter === null) continue;
			const held = [...s.rows.values()].filter((row) => s.def.belongs(row, brand)).map((row) => row.id);
			const there = new Set<string>();
			try {
				for (let page = 1; ; page++) {
					let count = 0;
					for await (const rows of streamRows(s.def.collection, { page: String(page), perPage: '1000', sort: 'id', fields: 'id', filter }, signal)) {
						count += rows.length;
						for (const row of rows) there.add(String(row.id));
					}
					if (count < 1000) break;
				}
			} catch (err) {
				if ((err as { status?: number }).status !== 404) throw err;
			}
			for (const id of held) if (!there.has(id)) s.drop(id);
			const missing = [...there].filter((id) => !s.rows.has(id));
			for (let i = 0; i < missing.length; i += 40) {
				const query = {
					perPage: '40',
					fields: s.def.fields,
					...(s.def.expand ? { expand: s.def.expand } : {}),
					filter: missing.slice(i, i + 40).map((id) => `id = '${id}'`).join(' || ')
				};
				for await (const rows of streamRows(s.def.collection, query, signal)) for (const raw of rows) s.put(raw);
			}
			s.show();
		}
		if (only) return;
		this.#sweptAt[brand] = at;
		this.#unswept.delete(brand);
	}

	/** After a burst of changes realtime only hints at: what changed, and what went, in the brands on screen. */
	async changed(stream: string) {
		await this.refresh();
		for (const id of this.#wanted()) if (this.viewOf(id).current) await this.sweep(id, undefined, stream).catch(() => {});
	}
}
