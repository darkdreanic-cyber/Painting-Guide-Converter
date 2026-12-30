// Makes a freshly extracted guide agree with itself and with the rest of the library.
// Pure, and shared by the server and the browser.
import type { GuideStep, PaintColor, PaintingGuide } from '../types/paintingGuide.ts';
import { findKnownPaint, isKnownSpelling, paintKey } from './paintCatalog.ts';

type DraftPaint = Omit<PaintColor, 'id'> & { id?: string };

export interface ReconciledPaints {
  paints: Array<DraftPaint>;
  steps: Array<GuideStep>;
  /**
   * Paints whose names were not quite a catalogue name and were taken to mean the
   * nearest one ("Baelor Brown" for Balor Brown). Usually right, so worth a glance.
   */
  respelled: Array<string>;
}

/** Things that turn up in "paints used" but are not paints to buy. */
const NOT_A_PAINT = /^(water|medium|thinner|flow improver|varnish|primer|glue|none|n\/a|-)?$/i;

/**
 * Tidies the paints of an extracted guide:
 * - a paint the catalogue knows gets its proper name, range, finish and swatch
 * - the same paint listed twice becomes one entry
 * - every paint a step names is spelled the way the paint list spells it, and a known
 *   paint that only a step mentions is added to the list
 */
export function reconcilePaints(paints: Array<DraftPaint>, steps: Array<GuideStep>): ReconciledPaints {
  const byKey = new Map<string, DraftPaint>();
  const order: Array<string> = [];
  const respelled = new Set<string>();

  for (const paint of paints) {
    const known = findKnownPaint(paint.name, paint.brand, paint.range);
    if (known && !isKnownSpelling(paint.name)) {respelled.add(known.name);}
    const tidy: DraftPaint = known
      ? { ...paint, name: known.name, brand: known.brand, range: known.range, finish: known.finish, hexColor: known.hexColor }
      : paint;
    const key = paintKey(tidy.name);
    const earlier = byKey.get(key);
    if (!earlier) {
      byKey.set(key, tidy);
      order.push(key);
      continue;
    }
    // Listed twice, usually once per area it is used on: keep one entry, both areas.
    const areas = new Set([earlier.areaApplied, tidy.areaApplied].flatMap((a) => a.split(/\s*[,;]\s*/)).filter(Boolean));
    byKey.set(key, {
      ...earlier,
      areaApplied: Array.from(areas).join(', '),
      alternatives: Array.from(new Set([...(earlier.alternatives ?? []), ...(tidy.alternatives ?? [])])),
    });
  }

  const tidySteps = steps.map((step) => {
    const used: Array<string> = [];
    for (const raw of step.paintsUsed) {
      const name = raw.trim();
      if (NOT_A_PAINT.test(name)) {continue;}
      let listed = byKey.get(paintKey(name));
      if (!listed) {
        const known = findKnownPaint(name);
        // The step may spell it another way again; the list has it under its proper name.
        const key = paintKey(known?.name ?? name);
        listed = byKey.get(key);
        if (known && !listed) {
          // Used in a step but missing from the list: it belongs there.
          listed = { ...known, areaApplied: step.section || 'General', alternatives: [] };
          byKey.set(key, listed);
          order.push(key);
        }
      }
      const spelled = listed?.name ?? name;
      if (!used.includes(spelled)) {used.push(spelled);}
    }
    return { ...step, paintsUsed: used };
  });

  return {
    paints: order.flatMap((key) => byKey.get(key) ?? []),
    steps: tidySteps,
    respelled: Array.from(respelled),
  };
}

/** Longest a library summary may be, so it never crowds out the video in the request. */
const LIBRARY_CONTEXT_CHARS = 1800;

function mostUsed(values: Array<string>, limit: number): Array<string> {
  const counts = new Map<string, number>();
  for (const value of values) {
    const clean = value.trim();
    if (clean && !/^(unknown|unspecified)/i.test(clean)) {counts.set(clean, (counts.get(clean) ?? 0) + 1);}
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([value]) => value);
}

/**
 * A short summary of what is already in the library, for Gemini to match names against:
 * the same instructor, faction or paint should be spelled the same way in every guide.
 * Empty when the library is.
 */
export function buildLibraryContext(guides: Array<PaintingGuide>): string {
  if (guides.length === 0) {return '';}
  const lines = [
    ['Instructors', mostUsed(guides.map((g) => g.instructor), 12)],
    ['Game systems', mostUsed(guides.map((g) => g.model.gameSystem), 8)],
    ['Factions', mostUsed(guides.flatMap((g) => [g.faction.name, g.faction.subfaction ?? '']), 20)],
    ['Models', mostUsed(guides.map((g) => g.model.name), 20)],
    [
      'Paints',
      mostUsed(guides.flatMap((g) => g.paints.map((p) => `${p.name} (${p.brand})`)), 60),
    ],
  ] as const;
  const text = lines
    .flatMap(([label, values]) => (values.length > 0 ? [`${label}: ${values.join('; ')}`] : []))
    .join('\n');
  return text.length > LIBRARY_CONTEXT_CHARS
    ? `${text.slice(0, text.lastIndexOf(';', LIBRARY_CONTEXT_CHARS))}`
    : text;
}
