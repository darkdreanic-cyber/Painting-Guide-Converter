// A guide as a colour scheme for the Kill Team dashboard's painting pages. Both apps keep
// the same list of paints under the same ids, so a guide's paints carry straight over.
// The dashboard's "Import a scheme" reads the file this makes.
import { knownPaint } from '../paints/look.ts';
import type { PaintingGuide } from '../types/paintingGuide.ts';
import { generateId } from './guideDb.ts';
import { sectionLabel } from './variations.ts';

/** The dashboard's technique tags, and the words in a step that mean each. First match first. */
const TAGS: Array<[string, RegExp]> = [
  ['Undercoat', /\b(prim(e|ed|er|ing)|undercoat)/],
  ['Edge Highlight', /\bedge highlight|\bedg(e|ing) /],
  ['Recess Shade', /\brecess|pin ?wash/],
  ['Drybrush', /\bdry ?brush/],
  ['Wet Blend', /\bwet ?blend|\bblend/],
  ['Stipple', /\bstippl/],
  ['Glaze', /\bglaz/],
  ['Airbrush', /\bair ?brush/],
  ['Slapchop', /\bslap ?chop/],
  ['Contrast', /\bcontrast|speedpaint|one[- ]coat/],
  ['Wash', /\b(wash|shade)/],
  ['Texture', /\btexture/],
  ['Varnish', /\bvarnish/],
  ['Basecoat', /\bbase ?coat/],
  ['Layer', /\b(layer|highlight)/],
  ['Effect', /\b(effect|weather|rust|blood|glow)/],
];

export interface SchemeFile {
  id: string;
  schemaVersion: 3;
  name: string;
  zones: Array<{
    id: string;
    name: string;
    steps: Array<{ id: string; paintId: string; mix?: Array<string>; techniques: Array<string>; note: string }>;
    notes: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

/**
 * The guide as a scheme: a zone for each part of the model, a step for each of the guide's
 * steps that uses a paint the list holds. A step whose paints the list does not hold is
 * kept as a line in its zone's notes, so nothing the guide says is lost.
 */
export function guideAsScheme(guide: PaintingGuide, now = new Date().toISOString()): SchemeFile {
  const paints = new Map(guide.paints.map((paint) => [paint.name.toLowerCase(), paint]));
  const zones: SchemeFile['zones'] = [];
  for (const step of guide.steps) {
    const name = sectionLabel(step.section) || 'General';
    let zone = zones.find((each) => each.name.toLowerCase() === name.toLowerCase());
    if (!zone) {
      zone = { id: generateId('zone'), name, steps: [], notes: '' };
      zones.push(zone);
    }
    const ids = Array.from(new Set(step.paintsUsed.flatMap((used) => knownPaint(paints.get(used.toLowerCase()) ?? { name: used })?.id ?? [])));
    const said = [`${step.title}.`, step.instruction, step.thinningRatio ? `Thinning: ${step.thinningRatio}.` : '', step.instructorTip ? `Tip: ${step.instructorTip}` : '']
      .filter(Boolean)
      .join(' ');
    if (ids.length === 0) {
      zone.notes = [zone.notes, said].filter(Boolean).join('\n');
      continue;
    }
    const text = `${step.technique ?? ''} ${step.title} ${step.instruction}`.toLowerCase();
    const [paintId, ...mix] = ids;
    zone.steps.push({
      id: generateId('step'),
      paintId,
      ...(mix.length > 0 ? { mix } : null),
      techniques: TAGS.flatMap(([tag, words]) => (words.test(text) ? [tag] : [])).slice(0, 3),
      note: said,
    });
  }
  return {
    id: generateId('scheme'),
    schemaVersion: 3,
    name: `${guide.model.name}${guide.instructor && !/^unknown/i.test(guide.instructor) ? ` (${guide.instructor})` : ''}`.slice(0, 120),
    zones,
    createdAt: now,
    updatedAt: now,
  };
}
