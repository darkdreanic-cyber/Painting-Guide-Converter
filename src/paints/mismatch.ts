// Paints in a guide that do not agree with the paint library: a name it does not hold, a
// name it spells differently, a paint filed under the wrong maker. Each comes with the
// library's nearest paints, to ask "did you mean?" and put it right in one go.
import type { GuideStep, PaintColor, PaintingGuide } from '../types/paintingGuide.ts';
import { asKnown, catalogPaint, holdsMaker, makerPaints, nearNames, paintKey } from '../utils/paintCatalog.ts';
import { difference, lab } from './colour.ts';
import type { Paint } from './core.ts';
import { jobOf } from './core.ts';

/** A tag the app keeps on a guide for a paint the painter has said is right as written. */
export const KEPT_PAINT_TAG = 'kept-paint:';
const keptTag = (name: string) => `${KEPT_PAINT_TAG}${name.trim().toLowerCase().slice(0, 60)}`;

export type MismatchKind =
  /** The library does not hold a paint of this name, from this maker or any. */
  | 'not-found'
  /** The library holds it under another spelling. */
  | 'spelling'
  /** The library holds it, from another maker than the guide says (or the guide names none). */
  | 'maker';

export interface Mismatch {
  paint: PaintColor;
  kind: MismatchKind;
  /** The library's nearest paints, best first: by name, or by colour when no name is near. */
  suggestions: Array<Paint>;
  /** True when the suggestions were chosen by colour, the name matching nothing. */
  byColour: boolean;
}

const sameMaker = (paint: PaintColor, known: Paint) => {
  const said = paint.brand.trim().toLowerCase();
  const filed = asKnown(known).brand.toLowerCase();
  return said === filed || (/citadel|games workshop/.test(said) && known.range === 'citadel') || said.includes(filed) || filed.includes(said);
};

const isHex = (value: string) => /^#[0-9a-f]{6}$/i.test(value);

function mismatchOf(paint: PaintColor): Mismatch | null {
  const known = catalogPaint(paint.name, paint.brand, paint.range);
  if (known) {
    if (paintKey(known.name) !== paintKey(paint.name)) {return { paint, kind: 'spelling', suggestions: [known], byColour: false };}
    if (!sameMaker(paint, known)) {return { paint, kind: 'maker', suggestions: [known], byColour: false };}
    return null;
  }
  const byName = nearNames(paint.name);
  if (byName.length > 0) {return { paint, kind: 'not-found', suggestions: byName, byColour: false };}
  // A maker the library does not hold may well have a paint of this name: nothing to say.
  if (!holdsMaker(paint.brand, paint.range)) {return null;}
  // The maker is one the library holds, and has no such paint. The nearest of its paints to the colour the guide gave.
  const target = isHex(paint.hexColor) ? lab(paint.hexColor.toLowerCase()) : null;
  const wash = paint.finish === 'Wash / Shade' || paint.finish === 'Contrast / Speedpaint';
  const metallic = paint.finish === 'Metallic';
  const byColour = target
    ? makerPaints(paint.brand, paint.range)
        .filter((candidate) => !candidate.retired && (jobOf(candidate) === 'metallic') === metallic && (jobOf(candidate) === 'wash') === wash)
        .map((candidate) => ({ candidate, distance: difference(target, lab(candidate.hex)) }))
        .sort((a, b) => a.distance - b.distance)
        .slice(0, 3)
        .map(({ candidate }) => candidate)
    : [];
  return { paint, kind: 'not-found', suggestions: byColour, byColour: true };
}

const found = new WeakMap<PaintingGuide, Array<Mismatch>>();

/** The paints of a guide that do not agree with the paint library, leaving out those kept as written. */
export function paintMismatches(guide: PaintingGuide): Array<Mismatch> {
  const before = found.get(guide);
  if (before) {return before;}
  const kept = new Set(guide.tags.filter((tag) => tag.startsWith(KEPT_PAINT_TAG)));
  const mismatches = guide.paints.flatMap((paint) => (kept.has(keptTag(paint.name)) ? [] : (mismatchOf(paint) ?? [])));
  found.set(guide, mismatches);
  return mismatches;
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The guide with one of its paints replaced by the library's: its name, maker, line,
 * finish and colour, in the paint list and in every step that uses it. If the guide
 * already lists the library's paint, the two entries become one.
 */
export function withPaintFixed(guide: PaintingGuide, paintId: string, to: Paint): PaintingGuide {
  const old = guide.paints.find((paint) => paint.id === paintId);
  if (!old) {return guide;}
  const filed = asKnown(to);
  const twin = guide.paints.find((paint) => paint.id !== paintId && sameName(paint.name, filed.name));
  const areas = Array.from(new Set([twin?.areaApplied ?? '', old.areaApplied].flatMap((area) => area.split(/\s*[,;]\s*/)).filter(Boolean))).join(', ');
  const fixed: PaintColor = { ...old, ...filed, areaApplied: areas || old.areaApplied };
  return {
    ...guide,
    paints: guide.paints.flatMap((paint) => (paint.id === paintId ? (twin ? [] : [fixed]) : paint === twin ? [{ ...twin, areaApplied: areas }] : [paint])),
    steps: guide.steps.map((step): GuideStep => ({
      ...step,
      paintsUsed: Array.from(new Set(step.paintsUsed.map((name) => (sameName(name, old.name) ? filed.name : name)))),
    })),
  };
}

/** The guide with a paint marked as right the way it is written: it is not flagged again. */
export function withPaintKept(guide: PaintingGuide, name: string): PaintingGuide {
  const tag = keptTag(name);
  return guide.tags.includes(tag) ? guide : { ...guide, tags: [...guide.tags, tag] };
}

// --- The same mismatch in guide after guide ---------------------------------------

/** One paint, written the same wrong way in one guide or several. */
export interface SharedMismatch {
  /** The same for every guide that writes the paint this way. */
  key: string;
  /** As the first guide writes it. */
  name: string;
  brand: string;
  kind: MismatchKind;
  suggestions: Array<Paint>;
  byColour: boolean;
  /** Each guide that has it, with its own entry for the paint. */
  places: Array<{ guide: PaintingGuide; paint: PaintColor }>;
}

/** What makes two guides' entries the same mistake: the name as written, and the maker. */
export const mismatchKey = (paint: PaintColor) => `${paint.name.trim().toLowerCase()}|${paint.brand.trim().toLowerCase()}`;

/** Every mismatch in the library, the same one in several guides counted once. Most widespread first. */
export function sharedMismatches(guides: Array<PaintingGuide>): Array<SharedMismatch> {
  const shared = new Map<string, SharedMismatch>();
  for (const guide of guides) {
    for (const { paint, kind, suggestions, byColour } of paintMismatches(guide)) {
      const key = mismatchKey(paint);
      const entry = shared.get(key);
      if (entry) {entry.places.push({ guide, paint });}
      else {shared.set(key, { key, name: paint.name, brand: paint.brand, kind, suggestions, byColour, places: [{ guide, paint }] });}
    }
  }
  return [...shared.values()].sort((a, b) => b.places.length - a.places.length || a.name.localeCompare(b.name));
}

/** How many other guides write this paint the same wrong way. */
export function alsoMismatchedIn(guides: Array<PaintingGuide>, guide: PaintingGuide, paint: PaintColor): number {
  const key = mismatchKey(paint);
  return guides.filter((other) => other.id !== guide.id && paintMismatches(other).some((each) => mismatchKey(each.paint) === key)).length;
}

/** Each guide that writes the paint this way, with it replaced by the library's. Guides without it are left out. */
export function withPaintFixedEverywhere(guides: Array<PaintingGuide>, key: string, to: Paint): Array<PaintingGuide> {
  return guides.flatMap((guide) => {
    const hit = paintMismatches(guide).find((each) => mismatchKey(each.paint) === key);
    return hit ? [withPaintFixed(guide, hit.paint.id, to)] : [];
  });
}

/** Each guide that writes the paint this way, with it marked as right as written. */
export function withPaintKeptEverywhere(guides: Array<PaintingGuide>, key: string): Array<PaintingGuide> {
  return guides.flatMap((guide) => {
    const hit = paintMismatches(guide).find((each) => mismatchKey(each.paint) === key);
    return hit ? [withPaintKept(guide, hit.paint.name)] : [];
  });
}
