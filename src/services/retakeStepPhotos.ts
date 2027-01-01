// Taking a guide's step photos again from its video. In the app on this computer the
// video goes to the app, which takes the frames with ffmpeg, clear of cuts, and has the
// local model choose between several moments of each step. On the site, where there is
// neither, a frame is taken in the browser part-way through each step.
import type { FinishedModelImage, PaintingGuide } from '../types/paintingGuide';
import { frameOf, pictureFrom, withStepPhotos } from '../utils/framePick';
import type { StepPicture } from '../utils/framePick';
import { stepsMissingPhotos } from '../utils/missingPhotos';
import { stepPhotoMoments, stepPhotoTaken } from '../utils/stepPhotos';
import { getServerInfo } from './analysisMode';

export interface Retaken {
  /** The guide's images with the new step photos in. */
  images: Array<FinishedModelImage>;
  /** How many step photos were taken. */
  taken: number;
  /** How many steps still have none: the video would not show that moment, or the guide holds all it can. */
  left: number;
  /** The local model that chose the frames, when one did. */
  chosenBy?: string;
}

/** Thrown when better photos were asked for and there is no local model to choose them. */
export class NoLocalModelError extends Error {
  constructor() {
    super('No local model is ready to choose the frames. Under Gemini models, “Check this computer” says what is missing.');
    this.name = 'NoLocalModelError';
  }
}

export interface RetakeOptions {
  signal?: AbortSignal;
  onStep?: (done: number, of: number) => void;
  /**
   * Also take again the photos this tool took before, so a better one can supersede
   * them, and insist on the local model choosing. Photos the guide had from the start,
   * and photos picked by hand, are never taken again.
   */
  better?: boolean;
  /**
   * With `better`: also take again photos that do not say where they came from. Every
   * photo from before 1 January 2027 is such a one, the guide's own first photos and
   * frames picked by hand among them, so this is only for the owner to ask for, of a
   * guide whose photos they know to be poor retakes.
   */
  unmarkedToo?: boolean;
}

/** The steps a retake is for: those with a time and no photo, and with `better` those whose photo an earlier retake took. */
export function stepsToRetake(guide: PaintingGuide, better = false, unmarkedToo = false): Array<string> {
  const missing = stepsMissingPhotos(guide);
  if (!better) {return missing;}
  const again = guide.steps.flatMap((step) => {
    const timestamp = step.timestamp?.trim() ?? '';
    if (!timestamp || missing.includes(timestamp)) {return [];}
    const taken = stepPhotoTaken(guide, timestamp);
    return taken?.by === 'retaken' || (unmarkedToo && taken === null) ? [timestamp] : [];
  });
  return [...new Set([...missing, ...again])];
}

/** How many of a guide's step photos do not say where they came from. */
export function unmarkedStepPhotos(guide: PaintingGuide): number {
  return stepsToRetake(guide, true, true).length - stepsToRetake(guide, true).length;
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

interface SentFrame {
  timestamp: string;
  seconds: number;
  dataUrl: string;
}
interface RetakeLine {
  progress?: string;
  frames?: Array<SentFrame>;
  judgedBy?: string | null;
  error?: string;
  needsLocalModel?: boolean;
}

/** Has the app on this computer take the frames. Null when it has no local model and one was insisted on. */
async function takeOnThisComputer(guide: PaintingGuide, video: Blob, wanted: Array<string>, options: RetakeOptions, unjudged: boolean): Promise<{ frames: Array<SentFrame>; judgedBy: string | null } | 'needs-local-model'> {
  const steps = guide.steps.map((step) => ({ timestamp: step.timestamp }));
  const res = await fetch('/api/retake-step-frames', {
    method: 'POST',
    signal: options.signal,
    headers: {
      'Content-Type': 'application/octet-stream',
      'X-Progress': 'stream',
      'X-Steps': encodeURIComponent(JSON.stringify(steps)),
      'X-Wanted': encodeURIComponent(JSON.stringify(wanted)),
      ...(unjudged ? { 'X-Unjudged': '1' } : null),
    },
    body: video,
  });
  if (res.status === 409) {return 'needs-local-model';}
  if (!res.body) {throw new Error('The app on this computer did not answer.');}
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let [rest, last]: [string, RetakeLine | null] = ['', null];
  const take = (line: string) => {
    if (!line.trim()) {return;}
    const said = JSON.parse(line) as RetakeLine;
    const at = /(\d+) of (\d+)/.exec(said.progress ?? '');
    if (at) {options.onStep?.(Number(at[1]), Number(at[2]));}
    if (said.frames || said.error) {last = said;}
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) {break;}
    const lines = (rest + value).split('\n');
    rest = lines.pop() ?? '';
    for (const line of lines) {take(line);}
  }
  take(rest);
  const answer = last as RetakeLine | null;
  if (!answer?.frames) {throw new Error(answer?.error ?? 'The step photos could not be taken from that video.');}
  return { frames: answer.frames, judgedBy: answer.judgedBy ?? null };
}

/** Takes a frame for each wanted step in the browser, part-way through the step. */
async function takeInBrowser(guide: PaintingGuide, video: Blob, wanted: Array<string>, options: RetakeOptions): Promise<Array<StepPicture & { dataUrl: string }>> {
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
    const moments = stepPhotoMoments(guide.steps, duration).filter((moment) => wanted.includes(moment.timestamp));
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const taken: Array<StepPicture & { dataUrl: string }> = [];
    for (const [i, moment] of moments.entries()) {
      if (options.signal?.aborted || !ctx) {break;}
      const seeked = once(el, 'seeked', 15_000);
      el.currentTime = moment.seconds;
      if (await seeked) {
        // Copied off the video at once: the next seek changes what the video shows.
        const frame = frameOf(el);
        canvas.width = frame.width;
        canvas.height = frame.height;
        ctx.drawImage(el, 0, 0);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.95);
        taken.push({ timestamp: moment.timestamp, picture: await pictureFrom(dataUrl), taken: { seconds: moment.seconds, by: 'retaken' }, dataUrl });
      }
      options.onStep?.(i + 1, moments.length);
    }
    return taken;
  } finally {
    el.removeAttribute('src');
    el.load();
    URL.revokeObjectURL(url);
  }
}

/**
 * Takes step photos for `guide` from its video and puts them into its images. Only adds,
 * or replaces what an earlier retake took: nothing the guide had from the start, and
 * nothing picked by hand, is touched. Throws NoLocalModelError when better photos were
 * asked for and no local model is ready.
 */
export async function retakeStepPhotos(guide: PaintingGuide, video: Blob, options: RetakeOptions = {}): Promise<Retaken> {
  const wanted = stepsToRetake(guide, options.better === true, options.unmarkedToo === true);
  if (wanted.length === 0) {return { images: guide.finishedImages, taken: 0, left: 0 };}
  let pictures: Array<StepPicture>;
  let chosenBy: string | undefined;
  if ((await getServerInfo()).local) {
    let answer = await takeOnThisComputer(guide, video, wanted, options, false);
    if (answer === 'needs-local-model') {
      if (options.better) {throw new NoLocalModelError();}
      // Missing photos are still worth taking with nobody to choose: the app's frames are clear of cuts.
      answer = await takeOnThisComputer(guide, video, wanted, options, true);
    }
    if (answer === 'needs-local-model') {throw new NoLocalModelError();}
    chosenBy = answer.judgedBy ?? undefined;
    pictures = await Promise.all(
      answer.frames.map(async (frame) => ({ timestamp: frame.timestamp, picture: await pictureFrom(frame.dataUrl), taken: { seconds: frame.seconds, by: 'retaken' as const } }))
    );
  } else {
    if (options.better) {throw new NoLocalModelError();}
    pictures = await takeInBrowser(guide, video, wanted, options);
  }
  const placed = await withStepPhotos(guide.finishedImages, pictures);
  const taken = pictures.length - placed.left;
  return { images: placed.images, taken, left: wanted.length - taken, chosenBy };
}

export interface GuideRetaken extends Retaken {
  /** Photos of the finished model added, for a guide that had none. */
  finished: number;
  /** Why no finished photo was added, when one was wanted and none was. */
  finishedProblem?: string;
}

/**
 * One retake of a guide from its video: its step photos, and, where it has no photo of
 * the finished model at all, that too, found at the close of the video by the local
 * model. The finished photo is only looked for in the app on this computer, and failing
 * to find one does not undo the step photos.
 */
export async function retakeGuidePhotos(guide: PaintingGuide, video: Blob, options: RetakeOptions = {}): Promise<GuideRetaken> {
  const steps = await retakeStepPhotos(guide, video, options);
  const { finishedPhotos } = await import('../utils/stepPhotos');
  const wantsFinished = finishedPhotos(guide).length === 0 && (await getServerInfo()).local && !options.signal?.aborted;
  if (!wantsFinished) {return { ...steps, finished: 0 };}
  try {
    const { retakeFinishedPhotos } = await import('./retakeFinishedPhotos');
    const found = await retakeFinishedPhotos({ ...guide, finishedImages: steps.images }, video, { signal: options.signal });
    return { ...steps, images: found.images, finished: found.added };
  } catch (error) {
    if (options.signal?.aborted) {return { ...steps, finished: 0 };}
    return { ...steps, finished: 0, finishedProblem: error instanceof Error ? error.message : 'The finished model could not be found in that video.' };
  }
}

/** "12 step photos and 3 photos of the finished model", for saying what a retake took. */
export function whatWasTaken(steps: number, finished: number): string {
  const parts = [
    steps > 0 || finished === 0 ? `${steps} step ${steps === 1 ? 'photo' : 'photos'}` : '',
    finished > 0 ? `${finished} ${finished === 1 ? 'photo' : 'photos'} of the finished model` : '',
  ].filter(Boolean);
  return parts.join(' and ');
}
