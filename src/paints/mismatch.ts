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
