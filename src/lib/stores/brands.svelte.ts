import {
	createBrand,
	deleteBrand,
	ensureBrands,
	renameBrand,
	reorderBrands,
	setBrandAccounts
} from '../repo';
import type { Snippet } from 'svelte';
import { keepSmall, keptSmall } from '../pagecache';
import {
	nextBrandName,
	orderBrands,
	pickedBrands,
	readBrandPicks,
	toggledBrands,
	type BrandMode,
	type BrandPick
} from '../brands';
import type { Brand } from '../types';
import { phone } from './phone.svelte';

/** The one brand every page shared until 0.27.4: where a page that has no choice of its own starts. */
const SHARED_KEY = 'flock.brand';
/** Each page's own choice since (brands.ts `BrandPick`). */
const PICKS_KEY = 'flock.brand.pages';
/** Among them, a phone's: one brand for all of its pages, picked on its bar (PhoneMenu.svelte). */
const PHONE_PICK = '@phone';

function stored(key: string): string {
	try {
		return localStorage.getItem(key) ?? '';
	} catch {
		return '';
	}
}

function storedPicks(): Record<string, BrandPick> {
	try {
		return readBrandPicks(JSON.parse(stored(PICKS_KEY) || 'null'));
	} catch {
		return {};
	}
}

/** What a page asks of the sidebar's brand selector (BrandPicker.svelte). */
export interface BrandPage {
	/** One brand, several ticked together, or none: the page is not split by brand. */
	mode: BrandMode;
	/** Shows every brand until something is ticked. */
	startAll?: boolean;
	/** Why a brand cannot be picked right now, or ''; read reactively. */
	locked?: (id: string) => string;
	/** More on a brand's row in the menu, a button say. */
	tools?: Snippet<[Brand]>;
}

/**
 * A choice of brands that is not the page's, for the selector to show while a
 * panel covers the page: To finish has its own, and what the page under it has
 * in view (an upload being composed, say) must not move with it.
 */
export interface BorrowedPick {
	/** The brands ticked, in the app's order. */
	picked: string[];
	/** The new ticks; 'all' for every brand there is or will be. */
	set: (ids: string[] | 'all') => void;
}

/**
 * The brands, and what the page on screen has in view.
 *
 * Each page keeps its own choice, per browser: a page says which it is and
 * what it can show (`enter`), and the sidebar's selector follows. Every
 * per-brand store reads `currentId`, the page's one brand; a page that adds
 * several up reads `picked`. On a phone there is one brand for every page,
 * and never several; the pages' own choices wait for a wider screen. Nothing here reads the stores back.
 */
class BrandStore {
	list = $state<Brand[]>([]);
	loading = $state(true);
	error = $state<string | null>(null);

	/** The page on screen, by the name its choice is kept under, and what it asked for. */
	page = $state('');
	#asked = $state.raw<BrandPage>({ mode: 'none' });
	/** Set while a panel has the selector. */
	borrowed = $state.raw<BorrowedPick | null>(null);
	#picks = $state.raw<Record<string, BrandPick>>(storedPicks());
	#loading: Promise<void> | null = null;

	/** Loads once; `force` reloads. Creates the first brand when there is none. */
	load(force = false): Promise<void> {
		if (!this.#loading || force) this.#loading = this.#fetch();
		return this.#loading;
	}

	async #fetch() {
		this.loading = true;
		// Shown from the last visit until read (pagecache.ts).
		if (this.list.length === 0) this.list = keptSmall<Brand[]>('brands') ?? [];
		try {
			const list = await ensureBrands();
			this.list = list;
			keepSmall('brands', list);
			this.error = null;
		} catch (err) {
			this.error = err instanceof Error ? err.message : String(err);
		} finally {
			this.loading = false;
		}
	}

	get ordered(): Brand[] {
		return orderBrands(this.list);
	}

	/**
	 * Called by a page as it opens, and again whenever what it can show
	 * changes. It replaces all the last page asked for.
	 */
	enter(page: string, asked: BrandPage) {
		this.page = page;
		this.#asked = asked;
	}

	get mode(): BrandMode {
		return phone.current && this.#asked.mode === 'many' ? 'one' : this.#asked.mode;
	}

	get tools(): BrandPage['tools'] {
		return this.#asked.tools;
	}

	locked(id: string): string {
		return this.#asked.locked?.(id) ?? '';
	}

	/** What the choice in effect is kept under. */
	get #slot(): string {
		return phone.current ? PHONE_PICK : this.page;
	}

	/** The page's one brand: its own pick while it exists, else the one every page shared, else the first. */
	get #one(): string {
		const ordered = this.ordered;
		const wanted = [this.#picks[this.#slot]?.one, phone.current ? this.#picks.dashboard?.one : '', stored(SHARED_KEY)];
		return (wanted.map((id) => ordered.find((b) => b.id === id)).find(Boolean) ?? ordered[0])?.id ?? '';
	}

	/** The brands in view, in the app's order: the ticked ones, or the one. */
	get picked(): string[] {
		const one = this.#one;
		if (this.mode !== 'many') return one ? [one] : [];
		const many = this.#picks[this.page]?.many ?? (this.#asked.startAll ? 'all' : undefined);
		return pickedBrands(many, this.ordered.map((b) => b.id), one);
	}

	/** More than one brand in view. */
	get several(): boolean {
		return this.picked.length > 1;
	}

	/** Every brand there is in view. */
	get all(): boolean {
		return this.picked.length === this.list.length;
	}

	get currentId(): string {
		const one = this.#one;
		const picked = this.picked;
		return picked.includes(one) ? one : (picked[0] ?? '');
	}

	get current(): Brand | undefined {
		return this.byId(this.currentId);
	}

	/** With one brand there is nothing to choose, and pickers stay hidden. */
	get multiple(): boolean {
		return this.list.length > 1;
	}

	byId(id: string): Brand | undefined {
		return this.list.find((b) => b.id === id);
	}

	/** Only this brand, on the page on screen; on a phone, on all of them. */
	select(id: string) {
		if (!this.byId(id)) return;
		// Where only one can be shown, several ticked for the page's other view stay.
		const several = this.mode !== 'many' && this.#picks[this.#slot]?.many;
		this.#keep(this.#slot, { one: id, many: several && several.length > 1 ? several : [id] });
	}

	/** What another page has in view from its next opening on. */
	pickFor(page: string, id: string) {
		if (this.byId(id)) this.#keep(page, { one: id, many: [id] });
	}

	/** Ticks a brand, or takes it out; the last one stays. */
	toggle(id: string) {
		if (!this.byId(id)) return;
		const many = toggledBrands(this.picked, this.ordered.map((b) => b.id), id);
		this.#keep(this.page, { one: many !== 'all' && many.length === 1 ? many[0] : this.currentId, many });
	}

	selectAll() {
		this.#keep(this.page, { one: this.currentId, many: 'all' });
	}

	/** What a page starts from, taken over from an older setting; nothing once it has a choice of its own. */
	seed(page: string, many: string[] | 'all') {
		if (!storedPicks()[page]) this.#keep(page, many === 'all' || many.length > 1 ? { many } : { one: many[0], many });
	}

	#keep(page: string, pick: BrandPick) {
		// Merged with what is stored now: another tab keeps its pages' choices here too.
		this.#picks = { ...storedPicks(), ...(page ? { [page]: pick } : {}) };
		if (!page) return;
		try {
			localStorage.setItem(PICKS_KEY, JSON.stringify(this.#picks));
		} catch {
			// Private windows and blocked site data throw; the choice just is not kept.
		}
	}

	/** A new brand, copied from the current one, and switched to on this page. */
	async add(): Promise<Brand> {
		const brand = await createBrand(nextBrandName(this.list), this.list.length, this.current ?? null);
		this.list = [...this.list, brand];
		this.select(brand.id);
		return brand;
	}

	/** Sets which account the brand posts as per platform; `label` is the log line. */
	async setAccounts(brand: Brand, accounts: Brand['accounts'], label: string) {
		await setBrandAccounts(brand, accounts, label);
		this.list = this.list.map((b) => (b.id === brand.id ? { ...b, accounts: { ...accounts } } : b));
	}

	async rename(brand: Brand, name: string) {
		await renameBrand(brand, name);
		this.list = this.list.map((b) => (b.id === brand.id ? { ...b, name: name.trim() } : b));
	}

	async move(id: string, direction: -1 | 1) {
		const ordered = this.ordered;
		const index = ordered.findIndex((b) => b.id === id);
		const swapWith = index + direction;
		if (index < 0 || swapWith < 0 || swapWith >= ordered.length) return;
		[ordered[index], ordered[swapWith]] = [ordered[swapWith], ordered[index]];
		await reorderBrands(ordered);
		this.list = ordered.map((b, i) => ({ ...b, sort_order: i }));
	}

	/** Refused for the last brand: everything per brand needs one to live in. */
	async remove(brand: Brand) {
		if (this.list.length <= 1) throw new Error('The last brand cannot be deleted.');
		await deleteBrand(brand);
		this.list = this.list.filter((b) => b.id !== brand.id);
	}
}

export const brands = new BrandStore();
