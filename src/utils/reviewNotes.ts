// What a person should look at before trusting a guide Gemini made. Kept within the
// guide's existing tags, so nothing new is stored. Shared by the server and the browser.
import type { PaintingGuide } from '../types/paintingGuide.ts';
import { madeBy, makerLabel } from './guideMaker.ts';
import { findKnownPaint, paintKey } from './paintCatalog.ts';
import { finishedPhotos } from './stepPhotos.ts';

const REVIEW_TAG = 'needs-review';
/** Marks a paint whose name was only heard, or guessed from its colour: never read off a pot or the screen. */
const UNSEEN_PAINT_TAG = 'unseen-paint:';
/** A guide may hold 20 tags; these leave room for the person's own. */
const MAX_UNSEEN_TAGS = 8;

/** How Gemini says it knows a paint's name, weakest last. */
export const PAINT_EVIDENCE = ['label', 'on-screen', 'spoken', 'seen'] as const;
export type PaintEvidence = (typeof PAINT_EVIDENCE)[number];

/** Tags the app keeps for its own notes, which are not shown as the guide's tags. */
export function isAppTag(tag: string): boolean {
  return tag === REVIEW_TAG || tag.startsWith(UNSEEN_PAINT_TAG);
}

/**
 * Tags naming the paints whose names were never seen written down. `raw` is the list as
 * Gemini gave it; `kept` the names after duplicates were merged and spellings put right.
 */
export function unseenPaintTags(
  raw: Array<{ name?: unknown; evidence?: unknown }>,
  kept: Array<{ name: string }>,
  /** Paints whose names were put right from a near-miss: a misspelt name was not read off a pot. */
  respelled: Array<string> = []
): Array<string> {
  const weak = new Set<string>();
  const strong = new Set<string>();
  for (const paint of raw) {
    const key = paintKey(String(paint.name ?? ''));
    if (paint.evidence === 'spoken' || paint.evidence === 'seen') {weak.add(key);}
    else if (paint.evidence === 'label' || paint.evidence === 'on-screen') {strong.add(key);}
  }
  return kept
    // Listed twice, once read off a pot: the pot settles it.
    .filter(
      (paint) =>
        respelled.includes(paint.name) ||
        (weak.has(paintKey(paint.name)) && !strong.has(paintKey(paint.name)))
    )
    .slice(0, MAX_UNSEEN_TAGS)
    .map((paint) => `${UNSEEN_PAINT_TAG}${paint.name}`.slice(0, 80));
}

/** The paints in this guide whose names were only heard or guessed. */
export function unseenPaints(guide: Pick<PaintingGuide, 'tags' | 'paints'>): Array<string> {
  const names = guide.tags.flatMap((tag) =>
    tag.startsWith(UNSEEN_PAINT_TAG) ? [tag.slice(UNSEEN_PAINT_TAG.length)] : []
  );
  // A paint since renamed or removed in the editor has been dealt with.
  return names.filter((name) => guide.paints.some((paint) => paint.name.startsWith(name)));
}

const list = (names: Array<string>) =>
  names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`;

/**
 * What to check in a guide nobody has reviewed, most likely mistakes first. Empty when
 * nothing stands out, which is not a promise that everything is right.
 */
export function reviewPoints(guide: PaintingGuide): Array<string> {
  const points: Array<string> = [];
  const maker = madeBy(guide);
  if (maker !== 'main') {
    points.push(`Made by ${makerLabel(maker)}, which misses more than the main model: read the steps against the video.`);
  }
  const unseen = unseenPaints(guide);
  if (unseen.length > 0) {
    points.push(
      `${list(unseen)}: ${unseen.length === 1 ? 'this name was' : 'these names were'} only heard or judged by eye, never read off a pot or the screen.`
    );
  }
  const unknown = guide.paints
    .filter((paint) => /citadel|games workshop/i.test(paint.brand) && !findKnownPaint(paint.name, paint.brand))
    .map((paint) => paint.name);
  if (unknown.length > 0) {
    points.push(
      `${list(unknown)}: listed as Citadel, but not ${unknown.length === 1 ? 'a paint' : 'paints'} in the app’s catalogue. Check the spelling${unknown.length === 1 ? '' : 's'}.`
    );
  }
  const unlisted = Array.from(
    new Set(
      guide.steps.flatMap((step) =>
        step.paintsUsed.filter((name) => !guide.paints.some((paint) => paint.name.toLowerCase() === name.toLowerCase()))
      )
    )
  );
  if (unlisted.length > 0) {
    points.push(`${list(unlisted)}: used in a step, but missing from the paint list.`);
  }
  if (/^unknown/i.test(guide.instructor)) {points.push('The instructor could not be identified.');}
  if (/^unknown|^unnamed/i.test(guide.model.name) || /^unknown/i.test(guide.faction.name)) {
    points.push('The model or its faction could not be identified.');
  }
  if (finishedPhotos(guide).length === 0) {points.push('No photo of the finished model was found.');}
  return points;
}
