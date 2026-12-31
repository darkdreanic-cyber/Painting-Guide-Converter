// Taking a guide's missing step photos again from its video, in the browser. The frame
// for each step is taken where a new guide's would be: part-way through the step.
import type { FinishedModelImage, PaintingGuide } from '../types/paintingGuide';
import { frameOf, withStepPhoto } from '../utils/framePick';
import { stepsMissingPhotos } from '../utils/missingPhotos';
import { stepPhotoMoments } from '../utils/stepPhotos';

export interface Retaken {
  /** The guide's images with the new step photos in. */
  images: Array<FinishedModelImage>;
  /** How many step photos were taken. */
  taken: number;
  /** How many steps still have none: the video would not show that moment, or the guide holds all it can. */
  left: number;
}

function once(target: EventTarget, event: string, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const done = (ok: boolean) => {
      window.clearTimeout(timer);
      target.removeEventListener(event, onOk);
      target.removeEventListener('error', onError);
      resolve(ok);
    };
    const onOk = () => done(true);
    const onError = () => done(false);
    const timer = window.setTimeout(() => done(false), timeoutMs);
    target.addEventListener(event, onOk);
    target.addEventListener('error', onError);
  });
}

/**
 * Takes a frame for every step of `guide` that has a time and no photo. Nothing the guide
 * already has is replaced. Throws when the browser cannot play the video at all.
 */
export async function retakeStepPhotos(
  guide: PaintingGuide,
  video: Blob,
  options: { signal?: AbortSignal; onStep?: (done: number, of: number) => void } = {}
): Promise<Retaken> {
  const wanted = new Set(stepsMissingPhotos(guide));
  if (wanted.size === 0) {return { images: guide.finishedImages, taken: 0, left: 0 };}
  const url = URL.createObjectURL(video);
  const el = document.createElement('video');
  el.muted = true;
  el.playsInline = true;
  el.preload = 'auto';
  try {
    const loaded = once(el, 'loadeddata', 30_000);
    el.src = url;
    if (!(await loaded) || !el.videoWidth) {throw new Error('This browser could not play that video, so no photos were taken from it.');}
    const duration = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : null;
    const moments = stepPhotoMoments(guide.steps, duration).filter((moment) => wanted.has(moment.timestamp));
    let images = guide.finishedImages;
    let taken = 0;
    for (const [i, moment] of moments.entries()) {
      if (options.signal?.aborted) {break;}
      const seeked = once(el, 'seeked', 15_000);
      el.currentTime = moment.seconds;
      if (await seeked) {
        const next = await withStepPhoto(images, moment.timestamp, frameOf(el));
        // Null: the guide keeps as many step photos as it can.
        if (!next) {break;}
        images = next;
        taken += 1;
      }
      options.onStep?.(i + 1, moments.length);
    }
    return { images, taken, left: wanted.size - taken };
  } finally {
    el.removeAttribute('src');
    el.load();
    URL.revokeObjectURL(url);
  }
}
