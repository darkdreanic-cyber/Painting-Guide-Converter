// A guide written in other paints: the nearest paint of another range, or of the
// painter's own collection, for each paint the guide names. And how much of a guide's
// paint list someone already has.
import { catalogPaint } from '../utils/paintCatalog.ts';
import { similarPaints } from './core.ts';
import type { Paint, PaintRangeId } from './core.ts';
import { PAINTS, rangeOf } from './data/index.ts';
import { knownPaint } from './look.ts';
import type { GuidePaint } from './look.ts';

/** Closer than this (CIEDE2000) and a paint will do in another's place without the difference showing much. */
export const CLOSE_ENOUGH = 6;

/** How an owned paint is remembered: by maker and name, as a guide files it. Lower case. */
export function ownedKey(paint: { name: string; brand: string }): string {
  return `${paint.brand.toLowerCase()}::${paint.name.toLowerCase()}`;
}

/** The key under which a catalogue paint is owned: the same a guide's entry for it has. */
export function ownedKeyOf(paint: Paint): string {
  return ownedKey({ name: paint.name, brand: paint.range === 'citadel' ? 'Citadel' : paint.brand });
}

/** The catalogue paints someone owns, from their ticked keys. Keys for paints the catalogue lacks are left out. */
export function ownedPaints(keys: Iterable<string>): Array<Paint> {
  const paints = new Map<string, Paint>();
  for (const key of keys) {
    const [brand, name] = key.split('::');
    const paint = name ? catalogPaint(name, brand) : undefined;
    if (paint) {paints.set(paint.id, paint);}
  }
  return Array.from(paints.values());
}

export type SwapTarget = { kind: 'range'; range: PaintRangeId } | { kind: 'owned'; keys: Set<string> };

export interface Swap {
  /** The paint to use instead. Missing when the target has nothing that does the same job. */
  to?: Paint;
  /** CIEDE2000 between the two; 0 when it is the very same paint. */
  distance?: number;
  /** The guide's paint is itself in the target: nothing to swap. */
  same: boolean;
}

/**
 * What to use in place of a guide's paint: the paint itself when the target has it, else
 * the target's closest paint that does the same job (a wash for a wash, a metallic for a
 * metallic). Null for a paint the catalogue does not hold: there is no colour to match.
 */
export function swapFor(paint: GuidePaint, target: SwapTarget): Swap | null {
  const known = knownPaint(paint);
  if (!known) {return null;}
  const pool = target.kind === 'range' ? rangeOf(target.range).paints : ownedPaints(target.keys);
  if (pool.some((candidate) => candidate.id === known.id)) {return { to: known, distance: 0, same: true };}
  // An owned paint counts even if it is no longer sold: it is on the shelf.
  const [best] = similarPaints(known, target.kind === 'owned' ? pool.map((p) => ({ ...p, retired: undefined })) : pool, 1);
  return best?.sameJob ? { to: PAINTS.find((p) => p.id === best.paint.id) ?? best.paint, distance: best.distance, same: false } : { same: false };
}

export interface Coverage {
  /** On the shelf already. */
  have: number;
  /** Not owned, but an owned paint is close enough to use. */
  close: number;
  /** Neither: to buy. */
  need: number;
  total: number;
}

/** How much of a guide's paint list someone has, counting each paint once. */
export function coverageOf(paints: Array<GuidePaint & { brand: string }>, keys: Set<string>): Coverage {
  const coverage: Coverage = { have: 0, close: 0, need: 0, total: paints.length };
  for (const paint of paints) {
    const swap = swapFor(paint, { kind: 'owned', keys });
    if (keys.has(ownedKey(paint)) || swap?.same) {coverage.have += 1;}
    else if (swap?.to && (swap.distance ?? 99) < CLOSE_ENOUGH) {coverage.close += 1;}
    else {coverage.need += 1;}
  }
  return coverage;
}

/** The paints of the catalogue whose name, maker or line has every word, for finding one to tick as owned. */
export function searchCatalogue(query: string, limit = 40): Array<Paint> {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) {return [];}
  const found: Array<Paint> = [];
  for (const paint of PAINTS) {
    const text = `${paint.name} ${paint.brand} ${rangeOf(paint.range).label} ${paint.type}`.toLowerCase();
    if (words.every((word) => text.includes(word))) {
      found.push(paint);
      if (found.length >= limit) {break;}
    }
  }
  return found;
}
