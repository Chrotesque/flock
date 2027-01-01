/**
 * The choices under Settings → Other → Loading, each profile's own: how
 * numbers light up when fresh ones replace old, and which brands this browser
 * keeps ready in the background, in which order (newest.ts).
 */

export type GlowWhat = 'font' | 'background' | 'both';

export interface FreshGlow {
	on: boolean;
	/** 10 to 100. */
	strength: number;
	what: GlowWhat;
}

export const GLOW_WHAT: { id: GlowWhat; label: string }[] = [
	{ id: 'font', label: 'Font' },
	{ id: 'background', label: 'Background' },
	{ id: 'both', label: 'Both' }
];

export const DEFAULT_GLOW: FreshGlow = { on: true, strength: 60, what: 'both' };

export function readGlow(raw: unknown): FreshGlow {
	const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<FreshGlow>;
	const strength = typeof r.strength === 'number' && Number.isFinite(r.strength) ? r.strength : DEFAULT_GLOW.strength;
	return {
		on: r.on !== false,
		strength: Math.min(100, Math.max(10, Math.round(strength))),
		what: GLOW_WHAT.some((w) => w.id === r.what) ? (r.what as GlowWhat) : DEFAULT_GLOW.what
	};
}

export function glowWords(glow: FreshGlow): string {
	return glow.on ? `${glow.what === 'both' ? 'font and background' : glow.what} at ${glow.strength} %` : 'off';
}

/** The animation a number runs when it was just replaced (app.css), and its strength, for the page's root. */
export function glowStyle(glow: FreshGlow): { strength: string; font: string; back: string } {
	const run = (name: string) => `${name} 1.3s ease-out`;
	return {
		strength: String(glow.on ? glow.strength / 100 : 0),
		font: glow.on && glow.what !== 'background' ? run('glow-font') : 'none',
		back: glow.on && glow.what !== 'font' ? run('glow-back') : 'none'
	};
}

/** A brand's place in the background's order, and whether it is kept at all. */
export interface CachedBrand {
	id: string;
	on: boolean;
}

/** As stored: nonsense and doubles out. Empty stands for every brand in its usual order. */
export function readCachedBrands(raw: unknown): CachedBrand[] {
	if (!Array.isArray(raw)) return [];
	const seen = new Set<string>();
	return raw.flatMap((r) => {
		const id = typeof r?.id === 'string' ? r.id : '';
		if (!id || seen.has(id)) return [];
		seen.add(id);
		return [{ id, on: r.on !== false }];
	});
}

/** Every brand there is, in the stored order; one added since comes last and is kept, one deleted is left out. */
export function cacheOrder(stored: CachedBrand[], ids: string[]): CachedBrand[] {
	const known = stored.filter((b) => ids.includes(b.id));
	return [...known, ...ids.filter((id) => !known.some((b) => b.id === id)).map((id) => ({ id, on: true }))];
}

/** One brand put in front of another, or last with null. */
export function moveBrand(list: CachedBrand[], id: string, before: string | null): CachedBrand[] {
	const held = list.find((b) => b.id === id);
	if (!held || before === id) return list;
	const rest = list.filter((b) => b.id !== id);
	const at = before === null ? rest.length : rest.findIndex((b) => b.id === before);
	return at < 0 ? list : [...rest.slice(0, at), held, ...rest.slice(at)];
}

/** Brands as a page wants them, those further up in the order first. */
export function inCacheOrder(ids: string[], order: CachedBrand[]): string[] {
	const place = (id: string) => {
		const at = order.findIndex((b) => b.id === id);
		return at < 0 ? order.length : at;
	};
	return [...ids].sort((a, b) => place(a) - place(b));
}
