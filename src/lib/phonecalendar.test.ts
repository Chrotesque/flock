import { describe, expect, it } from 'vitest';
import { agendaCards, agendaParts, cardWords, dayWords, monthPages, nearWord, pageOf, pageTitle, partOf, shiftDay, weekPages } from './phonecalendar';

let n = 0;
const post = (job: string, date: string, time: string, past = false) => ({ id: `p${n++}`, job, date, time, past, title: '', description: '' });
const byJob = (p: { job: string }) => p.job;

describe('agendaCards', () => {
	it('makes one card of an upload a day, in time order', () => {
		const days = agendaCards(
			[post('b', '2026-12-28', '16:00'), post('a', '2026-12-28', '09:00'), post('b', '2026-12-28', '16:00'), post('b', '2026-12-29', '09:00')],
			byJob
		);
		expect(days.get('2026-12-28')!.map((c) => [c.time, c.posts.length])).toEqual([['09:00', 1], ['16:00', 2]]);
		expect(days.get('2026-12-29')).toHaveLength(1);
	});

	it('keeps the times apart when its posts go out one after the other', () => {
		const [card] = agendaCards([post('a', '2026-12-28', '16:45'), post('a', '2026-12-28', '16:31'), post('a', '2026-12-28', '16:31')], byJob).get('2026-12-28')!;
		expect(card.time).toBe('16:31');
		expect(card.slots.map((s) => [s.time, s.posts.length])).toEqual([['16:31', 2], ['16:45', 1]]);
	});

	it('is past only once all of it is', () => {
		const half = agendaCards([post('a', '2026-12-28', '09:00', true), post('a', '2026-12-28', '18:00')], byJob);
		const whole = agendaCards([post('a', '2026-12-28', '09:00', true)], byJob);
		expect(half.get('2026-12-28')![0].past).toBe(false);
		expect(whole.get('2026-12-28')![0].past).toBe(true);
	});
});

describe('agendaParts', () => {
	const days = agendaCards([post('a', '2026-12-28', '09:00'), post('b', '2027-01-06', '09:00')], byJob);

	it('shows single empty days and folds a run of three', () => {
		const parts = agendaParts(days, '2026-12-26', '2027-01-06', '2026-12-28');
		expect(parts.map((p) => (p.kind === 'gap' ? `${p.date}>${p.until}` : p.date))).toEqual([
			'2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29>2027-01-05', '2027-01-06'
		]);
	});

	it('never folds today away', () => {
		const parts = agendaParts(days, '2026-12-28', '2027-01-06', '2027-01-01');
		expect(parts.map((p) => p.date)).toEqual(['2026-12-28', '2026-12-29', '2027-01-01', '2027-01-02', '2027-01-06']);
		expect(partOf(parts, '2026-12-31')?.date).toBe('2026-12-29');
		expect(partOf(parts, '2027-01-01')?.kind).toBe('day');
		expect(partOf(parts, '2027-02-01')).toBeUndefined();
	});
});

describe('the strip', () => {
	it('runs in whole weeks from Monday, over a year and a clock change', () => {
		const pages = weekPages('2026-12-30', '2027-01-04');
		expect(pages.map((p) => p.key)).toEqual(['2026-12-28', '2027-01-04']);
		expect(pages[0].days[6]).toBe('2027-01-03');
		expect(shiftDay('2026-10-24', 2)).toBe('2026-10-26');
	});

	it('gives a month six weeks, and finds a day on its own month', () => {
		const pages = monthPages('2026-12-30', '2027-02-01');
		expect(pages.map((p) => p.key)).toEqual(['2026-12', '2027-01', '2027-02']);
		expect(pages[0].days[0]).toBe('2026-11-30');
		expect(pages[0].days).toHaveLength(42);
		expect(pageOf(pages, '2027-01-01')).toBe(1);
	});

	it('names the month of the day in view, else of the middle of the week', () => {
		const [week] = weekPages('2026-12-28', '2026-12-28');
		expect(pageTitle(week, '2026-12-29', '2026-12-28')).toBe('December');
		expect(pageTitle(week, '2027-01-02', '2026-12-28')).toBe('January');
		expect(pageTitle(week, '2026-11-02', '2026-12-28')).toBe('December');
		expect(pageTitle(week, '', '2026-06-28')).toBe('Dec 2026');
	});
});

describe('words', () => {
	it('says days', () => {
		expect(dayWords('2026-12-28', '2026-12-28')).toBe('Mon 28 Dec');
		expect(dayWords('2027-01-02', '2026-12-28')).toBe('Sat 2 Jan');
		expect(dayWords('2027-07-02', '2026-12-28')).toBe('Fri 2 Jul 2027');
		expect(['2026-12-28', '2026-12-29', '2026-12-27', '2026-12-30'].map((d) => nearWord(d, '2026-12-28'))).toEqual(['Today', 'Tomorrow', 'Yesterday', '']);
	});

	it('leads with the product, else the title, else the caption', () => {
		const caption = { ...post('a', '', ''), description: '\nFirst line\nmore' };
		const titled = { ...post('a', '', ''), title: 'A title' };
		expect(cardWords([caption, titled], 'Paper Moon')).toEqual({ name: 'Paper Moon', text: 'A title' });
		expect(cardWords([caption], '')).toEqual({ name: 'First line', text: '' });
		expect(cardWords([], '')).toEqual({ name: '(no title)', text: '' });
	});
});
