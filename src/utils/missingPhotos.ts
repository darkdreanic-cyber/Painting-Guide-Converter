// Which guides have lost photos, and which of their steps want one again. A step's photo
// is tied to it by the step's time, so a step with a time and no photo can have its
// frame taken from the video again.
import type { PaintingGuide } from '../types/paintingGuide.ts';
import { parseTimestampToSeconds } from './guideDb.ts';
import { findStepPhoto, finishedPhotos, MAX_STEP_PHOTOS } from './stepPhotos.ts';

/** The times of the steps that have a time and no photo, each once, in the guide's order. */
export function stepsMissingPhotos(guide: Pick<PaintingGuide, 'steps' | 'finishedImages'>): Array<string> {
  const times: Array<string> = [];
  for (const step of guide.steps) {
    const timestamp = step.timestamp?.trim() ?? '';
    if (!timestamp || parseTimestampToSeconds(timestamp) === null || times.includes(timestamp)) {continue;}
    if (!findStepPhoto(guide, step)) {times.push(timestamp);}
  }
  return times;
}

export interface PhotoDamage {
  guide: PaintingGuide;
  /** Steps with a time and no photo. */
  steps: number;
  /** True when the guide has no photo of the finished model at all. */
  noFinishedPhoto: boolean;
}

/** True for a guide that came from a video rather than a PDF. */
const fromVideo = (guide: PaintingGuide): boolean =>
  guide.sourceVideo.mimeType !== 'application/pdf' && !/\.pdf$/i.test(guide.sourceVideo.fileName);

/**
 * The guides whose photos look to have been lost: made from a video, and with timed steps
 * that have no photo, or no finished photo. A guide with more timed steps than it can
 * keep photos for is only counted for the ones it could keep.
 */
export function guidesMissingPhotos(guides: Array<PaintingGuide>): Array<PhotoDamage> {
  return guides.flatMap((guide) => {
    if (!fromVideo(guide)) {return [];}
    const missing = stepsMissingPhotos(guide);
    const timed = new Set(guide.steps.flatMap((step) => (parseTimestampToSeconds(step.timestamp) === null ? [] : [step.timestamp?.trim()]))).size;
    const steps = Math.max(0, missing.length - Math.max(0, timed - MAX_STEP_PHOTOS));
    const noFinishedPhoto = finishedPhotos(guide).length === 0;
    return steps > 0 || noFinishedPhoto ? [{ guide, steps, noFinishedPhoto }] : [];
  });
}
