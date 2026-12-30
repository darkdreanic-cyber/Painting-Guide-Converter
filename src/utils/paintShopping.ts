import type { PaintCatalogEntry } from '../types/paintingGuide';

const OWNED_PAINTS_KEY = 'brushwork_codex_owned_paints';

/** Paint keys (see extractPaintCatalog) the user has ticked as owned. Stored in this browser. */
export function loadOwnedPaints(): Set<string> {
  try {
    const raw = window.localStorage.getItem(OWNED_PAINTS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((k) => typeof k === 'string') : []);
  } catch {
    return new Set();
  }
}

export function saveOwnedPaints(owned: Set<string>): void {
  try {
    window.localStorage.setItem(OWNED_PAINTS_KEY, JSON.stringify([...owned].sort()));
  } catch {
    // Storage full or unavailable: the ticks last for this visit only.
  }
}

export interface ShoppingList {
  /** Every paint the chosen guides call for. */
  needed: Array<PaintCatalogEntry>;
  /** The ones not ticked as owned. */
  missing: Array<PaintCatalogEntry>;
}

export function buildShoppingList(
  catalog: Array<PaintCatalogEntry>,
  guideIds: Iterable<string>,
  owned: Set<string>
): ShoppingList {
  const wanted = new Set(guideIds);
  const needed = catalog
    .filter((entry) => entry.guideIds.some((id) => wanted.has(id)))
    .sort((a, b) => a.brand.localeCompare(b.brand) || a.name.localeCompare(b.name));
  return { needed, missing: needed.filter((entry) => !owned.has(entry.key)) };
}

/** Plain-text list grouped by brand, ready to paste into a note or a shop's search. */
export function formatShoppingList(missing: Array<PaintCatalogEntry>, guideTitles: Array<string>): string {
  if (missing.length === 0) {return 'You already own every paint these guides need.';}
  const byBrand = new Map<string, Array<PaintCatalogEntry>>();
  for (const entry of missing) {
    byBrand.set(entry.brand, [...(byBrand.get(entry.brand) || []), entry]);
  }
  const lines = [`Paints to buy (${missing.length})`];
  if (guideTitles.length > 0) {lines.push(`For: ${guideTitles.join('; ')}`);}
  for (const [brand, entries] of byBrand) {
    lines.push('', `${brand}:`);
    for (const entry of entries) {
      lines.push(`- ${entry.name}${entry.range ? ` (${entry.range})` : ''}`);
    }
  }
  return lines.join('\n');
}
