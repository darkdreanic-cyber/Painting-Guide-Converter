// Which model made a guide, recorded as a tag so it needs no new field. Guides made by
// a stand-in can then be found and made again once the main model is available.
// Shared by the server and the browser.
import type { PaintingGuide } from '../types/paintingGuide.ts';

/** Made by a lighter Gemini model, because the main one was spent for the day or overloaded. */
export const BACKUP_MODEL_TAG = 'backup-model';
/** Made by a model on the user's own computer, from frames and a transcript. */
export const LOCAL_MODEL_TAG = 'local-model';
const REVIEW_TAG = 'needs-review';

export type GuideMaker = 'main' | 'backup' | 'local';

/** Best first. */
const RANK: Record<GuideMaker, number> = { main: 0, backup: 1, local: 2 };

export function madeBy(guide: Pick<PaintingGuide, 'tags'>): GuideMaker {
  if (guide.tags.includes(LOCAL_MODEL_TAG)) {return 'local';}
  return guide.tags.includes(BACKUP_MODEL_TAG) ? 'backup' : 'main';
}

export function withMaker(guide: PaintingGuide, maker: GuideMaker): PaintingGuide {
  const tags = guide.tags.filter((tag) => tag !== BACKUP_MODEL_TAG && tag !== LOCAL_MODEL_TAG);
  if (maker === 'backup') {tags.push(BACKUP_MODEL_TAG);}
  if (maker === 'local') {tags.push(LOCAL_MODEL_TAG);}
  return { ...guide, tags };
}

/** True when a guide made by `candidate` should replace one made by `existing`. */
export function isBetterMaker(candidate: GuideMaker, existing: GuideMaker): boolean {
  return RANK[candidate] < RANK[existing];
}

/**
 * True for a guide worth making again: a stand-in model made it, and nobody has checked
 * it yet. Once a person has reviewed a guide it is theirs, and is never replaced.
 */
export function isRedoCandidate(guide: Pick<PaintingGuide, 'tags'>): boolean {
  return madeBy(guide) !== 'main' && guide.tags.includes(REVIEW_TAG);
}

export function makerLabel(maker: GuideMaker): string {
  return maker === 'local' ? 'a model on this computer' : maker === 'backup' ? 'a backup Gemini model' : 'the main model';
}
