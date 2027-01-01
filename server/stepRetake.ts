// Taking a guide's step photos again from its video, on this computer and at no cost to
// the Gemini key. A step's photo is lost with the moment it was taken from, so several
// moments across the step are tried and the local model picks one that shows the
// miniature: not the palette, a paint pot or a title card.
import { STEP_FRAME_WIDTH, stepCandidateSeconds } from '../src/utils/stepPhotos.ts';
import { isNotTheModel, whatFrameShows } from './localExtraction.ts';
import type { LocalModel } from './localModel.ts';
import { getVideoDurationSeconds, sampleFrames } from './videoFrames.ts';
import { awayFromCuts, cutsNear } from './videoShots.ts';

export interface RetakenFrame {
  /** The step it is for, by the step's own time. */
  timestamp: string;
  /** The moment it was taken from. */
  seconds: number;
  dataUrl: string;
  /** What the local model said the frame shows; null when no model looked. */
  shows: string | null;
}

export interface RetakeOptions {
  /** The model that looks at the frames. Without one the first moment is taken, unlooked at. */
  judge: LocalModel | null;
  baseUrl?: string;
  ffmpegPath?: string;
  signal?: AbortSignal;
  onStep?: (done: number, of: number) => void;
}

/**
 * A frame for each of the `wanted` steps of a video. For each: its candidate moments,
 * moved clear of cuts between shots, taken at the quality a new guide's are; then the
 * first the judge calls the miniature. With none that is, the first it was merely unsure
 * of; a step whose every frame is plainly something else gets no photo, as a new guide's
 * would not. Frames come back as they are settled, in the order of `wanted`.
 */
export async function retakeStepFrames(videoPath: string, steps: unknown, wanted: Array<string>, options: RetakeOptions): Promise<Array<RetakenFrame>> {
  const { judge, baseUrl, ffmpegPath, signal } = options;
  const duration = await getVideoDurationSeconds(videoPath, ffmpegPath);
  if (!duration) {throw new Error('This video could not be read on this computer. Is ffmpeg installed?');}
  const taken: Array<RetakenFrame> = [];
  for (const [i, timestamp] of wanted.entries()) {
    if (signal?.aborted) {break;}
    const moments = await Promise.all(
      stepCandidateSeconds(steps, duration, timestamp).map(async (seconds) => awayFromCuts(seconds, await cutsNear(videoPath, seconds, { ffmpegPath, signal })))
    );
    // Unlooked at, only the best guess is needed.
    const frames = await sampleFrames(videoPath, judge ? moments : moments.slice(0, 1), { ffmpegPath, signal, width: STEP_FRAME_WIDTH, quality: 2 });
    let pick: RetakenFrame | null = null;
    const said: Array<string> = [];
    for (const frame of frames) {
      const shows = judge ? await whatFrameShows(judge, frame.data, { baseUrl, signal }) : null;
      said.push(`${frame.seconds}s: ${shows ?? 'not looked at'}`);
      const candidate = { timestamp, seconds: frame.seconds, dataUrl: `data:image/jpeg;base64,${frame.data}`, shows };
      if (shows === null || shows === 'miniature') {
        pick = candidate;
        break;
      }
      // Doubtful (a hand in the way, something it could not name): kept in reserve.
      if (!pick && !isNotTheModel(shows)) {pick = candidate;}
    }
    // Which frames it chose between, for whoever is finding out why a photo is what it is.
    console.debug(`Step photo for ${timestamp}: ${said.join('; ')}${pick ? ` -> ${pick.seconds}s` : ' -> none'}`);
    if (pick) {taken.push(pick);}
    options.onStep?.(i + 1, wanted.length);
  }
  return taken;
}
