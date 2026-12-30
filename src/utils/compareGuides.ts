// Two guides for the same model, side by side: the paints they share and the ones only
// one reaches for, and for each part of the model, how each guide paints it.
import { difference, lab } from '../paints/colour';
import { lookOf } from '../paints/look';
import type { PaintColor, PaintingGuide } from '../types/paintingGuide';
import { PART_IDS, subjectLabel } from './parts';
import type { SubjectId } from './parts';
import { recipesOf } from './recipes';
import type { Recipe } from './recipes';

/** Two paints this near in colour (CIEDE2000) do the same job on the model. */
const NEAR = 6;

const words = (text: string) => text.toLowerCase().replaceAll(/[^a-z0-9]+/g, ' ').trim();
const isWash = (paint: PaintColor) => paint.finish === 'Wash / Shade' || paint.finish === 'Contrast / Speedpaint';

/** Other guides worth comparing with: those of the same model first, then the rest of its faction. Newest first within each. */
export function comparableGuides(guides: Array<PaintingGuide>, guide: PaintingGuide): Array<{ guide: PaintingGuide; sameModel: boolean }> {
  const model = words(guide.model.name);
  const others = guides.flatMap((other) => (other.id === guide.id ? [] : [{ guide: other, sameModel: words(other.model.name) === model }]));
  const rank = (entry: { guide: PaintingGuide; sameModel: boolean }) =>
    entry.sameModel ? 0 : words(entry.guide.faction.name) === words(guide.faction.name) ? 1 : 2;
  return others.sort((a, b) => rank(a) - rank(b));
}

export interface PaintPair {
  left: PaintColor;
  right: PaintColor;
  /** How far apart in colour; 0 for the same paint. */
  distance: number;
}

export interface PaintComparison {
  /** The same paint in both. */
  shared: Array<PaintColor>;
  /** A different paint in each, near enough in colour to be doing the same job. */
  close: Array<PaintPair>;
  onlyLeft: Array<PaintColor>;
  onlyRight: Array<PaintColor>;
}

/** The paints of two guides, matched: by name first, then the nearest in colour of the same kind. */
export function comparePaints(left: PaintingGuide, right: PaintingGuide): PaintComparison {
  const rightByName = new Map(right.paints.map((paint) => [words(paint.name), paint]));
  const shared = left.paints.filter((paint) => rightByName.has(words(paint.name)));
  const sharedNames = new Set(shared.map((paint) => words(paint.name)));
  const restLeft = left.paints.filter((paint) => !sharedNames.has(words(paint.name)));
  let restRight = right.paints.filter((paint) => !sharedNames.has(words(paint.name)));
  const close: Array<PaintPair> = [];
  const onlyLeft: Array<PaintColor> = [];
  for (const paint of restLeft) {
    const mine = lab(lookOf(paint).hex.toLowerCase());
    const [nearest] = restRight
      .filter((other) => isWash(other) === isWash(paint) && (other.finish === 'Metallic') === (paint.finish === 'Metallic'))
      .map((other) => ({ other, distance: difference(mine, lab(lookOf(other).hex.toLowerCase())) }))
      .sort((a, b) => a.distance - b.distance);
    if (nearest && nearest.distance <= NEAR) {
      close.push({ left: paint, right: nearest.other, distance: nearest.distance });
      restRight = restRight.filter((other) => other !== nearest.other);
    } else {
      onlyLeft.push(paint);
    }
  }
  return { shared, close, onlyLeft, onlyRight: restRight };
}

export interface PartComparison {
  subject: SubjectId;
  label: string;
  left: Array<Recipe>;
  right: Array<Recipe>;
}

/** Each part of the model either guide paints, in the order parts are listed, with each guide's way of painting it. */
export function compareParts(left: PaintingGuide, right: PaintingGuide): Array<PartComparison> {
  const [mine, theirs] = [recipesOf(left), recipesOf(right)];
  return PART_IDS.flatMap((subject) => {
    const row = { subject, label: subjectLabel(subject), left: mine.filter((recipe) => recipe.subject === subject), right: theirs.filter((recipe) => recipe.subject === subject) };
    return row.left.length + row.right.length > 0 ? [row] : [];
  });
}
