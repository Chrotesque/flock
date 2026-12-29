import {
	completeFormatTest,
	createFormatTest,
	deleteFormatTest,
	loadFormatTests,
	reopenFormatTest,
	subscribeFormatTests,
	updateFormatConclusion,
	updateFormatTest
} from '../repo';
import { keepSmall, keptSmall } from '../pagecache';
import { brandTests, readFormatTest, type FormatTest } from '../formattest';
import { general } from './general.svelte';

/**
 * Every brand's format tests (formattest.ts), live. Loaded once and shared by
 * the Dashboard and the upload's Details step; a change in any browser
 * re-reads the list. A PocketBase without the collection reads as none, so
 * an install that has not run setup-pb simply offers no tests.
 */
class FormatTests {
	list = $state<FormatTest[]>([]);
	loaded = $state(false);
	/** The collection is there; false until read, and while it is missing. */
	available = $state(false);
	error = $state('');
	#loading: Promise<void> | null = null;
	#stop: (() => void) | null = null;
	#users = 0;

	/** Whether this profile uses format tests at all (Settings → Other). */
	get enabled(): boolean {
		return general.value.formatTests;
	}

	load(force = false): Promise<void> {
		if (this.#loading && !force) return this.#loading;
		this.#loading = (async () => {
			const kept = this.loaded ? null : keptSmall<Record<string, unknown>[]>('format_tests');
			if (kept) {
				this.list = kept.map(readFormatTest);
				this.available = true;
			}
			try {
				const list = await loadFormatTests();
				this.list = list;
				keepSmall('format_tests', list);
				this.available = true;
				this.error = '';
			} catch (err) {
				const status = (err as { status?: number })?.status;
				this.available = false;
				this.error = status === 404 ? '' : err instanceof Error ? err.message : String(err);
			} finally {
				this.loaded = true;
			}
		})();
		return this.#loading;
	}

	/** Follows changes while anything shows the tests; returns the stop. */
	subscribe(): () => void {
		this.#users += 1;
		if (!this.#stop) this.#stop = subscribeFormatTests(() => void this.load(true));
		return () => {
			this.#users -= 1;
			if (this.#users <= 0 && this.#stop) {
				this.#stop();
				this.#stop = null;
			}
		};
	}

	byId(id: string): FormatTest | undefined {
		return this.list.find((t) => t.id === id);
	}

	/** A brand's tests, running ones first. */
	of(brand: string): FormatTest[] {
		return brandTests(this.list, brand);
	}

	/** A brand's running tests: the ones an upload can join. */
	running(brand: string): FormatTest[] {
		return this.of(brand).filter((t) => t.status === 'active');
	}

	#put(test: FormatTest) {
		this.list = this.list.some((t) => t.id === test.id) ? this.list.map((t) => (t.id === test.id ? test : t)) : [...this.list, test];
	}

	async create(input: Parameters<typeof createFormatTest>[0]): Promise<FormatTest> {
		const test = await createFormatTest(input);
		this.#put(test);
		return test;
	}

	async update(before: FormatTest, patch: { name: string; description: string; colour: string }): Promise<void> {
		this.#put(await updateFormatTest(before, patch));
	}

	async complete(test: FormatTest, conclusion: string): Promise<void> {
		this.#put(await completeFormatTest(test, conclusion));
	}

	async setConclusion(test: FormatTest, conclusion: string): Promise<void> {
		this.#put(await updateFormatConclusion(test, conclusion));
	}

	async reopen(test: FormatTest): Promise<void> {
		this.#put(await reopenFormatTest(test));
	}

	async remove(test: FormatTest): Promise<void> {
		await deleteFormatTest(test);
		this.list = this.list.filter((t) => t.id !== test.id);
	}
}

export const formatTests = new FormatTests();
