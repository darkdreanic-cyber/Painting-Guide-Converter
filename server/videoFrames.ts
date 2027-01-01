import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tempFile } from './tempFiles.ts';
import {
  ALTERNATE_OFFSETS,
  alternateImage,
  buildShowcaseCandidates,
  buildSpareCandidates,
  candidateToImage,
  spareImage,
} from '../src/services/guideExtraction.ts';
import type { CapturedStills } from '../src/services/geminiExtraction.ts';
import type { ShowcaseCandidate } from '../src/services/guideExtraction.ts';
import type { FinishedModelImage } from '../src/types/paintingGuide.ts';
import { bestFrameIndex, frameScore } from '../src/utils/photoQuality.ts';
import { STEP_FRAME_WIDTH, stepFrameImage, stepPhotoMoments } from '../src/utils/stepPhotos.ts';
import { awayFromCuts, cutsNear } from './videoShots.ts';

const execFileAsync = promisify(execFile);

const isMissingBinary = (err: unknown) =>
  (err as NodeJS.ErrnoException | null)?.code === 'ENOENT';

function parseFfmpegDuration(stderr: string): number | null {
  const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
  if (!m) {return null;}
  const secs = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  return Number.isFinite(secs) && secs > 0 ? secs : null;
}

/** Video length in seconds via ffprobe, falling back to ffmpeg itself when ffprobe is not installed. */
export async function getVideoDurationSeconds(
  videoPath: string,
  ffmpegPath = 'ffmpeg',
  ffprobePath = 'ffprobe'
): Promise<number | null> {
  try {
    const { stdout } = await execFileAsync(
      ffprobePath,
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', videoPath],
      { timeout: 20_000 }
    );
    const val = Number(stdout.trim());
    if (Number.isFinite(val) && val > 0) {return val;}
  } catch {
    // fall through to ffmpeg
  }
  try {
    // "ffmpeg -i file" with no output exits non-zero but prints the duration to stderr.
    await execFileAsync(ffmpegPath, ['-hide_banner', '-i', videoPath], { timeout: 20_000 });
  } catch (error) {
    return parseFfmpegDuration(String((error as { stderr?: unknown })?.stderr ?? ''));
  }
  return null;
}

/** Stills are captured larger than they are stored, so cropping to the model keeps detail. */
const CAPTURE_WIDTH = 1600;
/** How many moments are captured side by side. */
const MOMENTS_AT_ONCE = 3;
const SAMPLE_WIDTH = 160;
const SAMPLE_HEIGHT = 90;
/** Frames per second sampled around each moment when looking for the best one. */
const SAMPLE_RATE = 3;
/** Removes the comb-like lines of interlaced video. */
const DEINTERLACE = 'yadif=0:-1:0';

/**
 * Whether the video is interlaced, judged from the frames themselves: plenty of
 * interlaced footage is stored without the flag that says so.
 */
export async function isInterlaced(
  videoPath: string,
  atSeconds: number,
  ffmpegPath = 'ffmpeg'
): Promise<boolean> {
  try {
    const { stderr } = await execFileAsync(
      ffmpegPath,
      ['-hide_banner', '-ss', atSeconds.toFixed(2), '-i', videoPath, '-frames:v', '40', '-vf', 'idet', '-an', '-f', 'null', '-'],
      { timeout: 60_000, maxBuffer: 8 * 1024 * 1024 }
    );
    // ffmpeg prints this summary more than once; only the last holds the totals.
    const m = Array.from(
      stderr.matchAll(/Multi frame detection:\s*TFF:\s*(\d+)\s*BFF:\s*(\d+)\s*Progressive:\s*(\d+)/g)
    ).at(-1);
    return m ? Number(m[1]) + Number(m[2]) > Number(m[3]) : false;
  } catch {
    return false;
  }
}

/**
 * Looks a second either side of the moment Gemini named and returns the time of the
 * sharpest frame with the least glare. Glare moves as the model turns, so a
 * neighbouring frame is often clean. Falls back to the named moment.
 */
export async function bestMomentNear(
  videoPath: string,
  seconds: number,
  options: { deinterlace: boolean; duration: number | null; ffmpegPath?: string }
): Promise<number> {
  const start = Math.max(0, seconds - 1);
  try {
    const { stdout } = await execFileAsync(
      options.ffmpegPath || 'ffmpeg',
      [
        '-hide_banner', '-loglevel', 'error',
        '-ss', start.toFixed(2),
        '-t', '2',
        '-i', videoPath,
        '-vf', `${options.deinterlace ? `${DEINTERLACE},` : ''}fps=${SAMPLE_RATE},scale=${SAMPLE_WIDTH}:${SAMPLE_HEIGHT},format=gray`,
        '-an', '-f', 'rawvideo', '-',
      ],
      { timeout: 60_000, encoding: 'buffer', maxBuffer: 16 * 1024 * 1024 }
    );
    const frameBytes = SAMPLE_WIDTH * SAMPLE_HEIGHT;
    const count = Math.floor(stdout.length / frameBytes);
    if (count < 2) {return seconds;}
    const scores = Array.from({ length: count }, (_, i) =>
      frameScore(stdout.subarray(i * frameBytes, (i + 1) * frameBytes), SAMPLE_WIDTH, SAMPLE_HEIGHT)
    );
    const best = bestFrameIndex(scores, Math.round((seconds - start) * SAMPLE_RATE));
    const moment = start + best / SAMPLE_RATE;
    return options.duration === null ? moment : Math.min(moment, Math.max(0, options.duration - 0.5));
  } catch {
    return seconds;
  }
}

async function captureFrameAtSecond(
  videoPath: string,
  seconds: number,
  ffmpegPath: string,
  deinterlace: boolean
): Promise<{ dataUrl: string | null; missingFfmpeg?: boolean; detail?: string }> {
  const outPath = tempFile('frame', '.jpg');
  try {
    await execFileAsync(
      ffmpegPath,
      [
        '-y',
        '-ss', Math.max(0, seconds).toFixed(2),
        '-i', videoPath,
        '-frames:v', '1',
        '-vf', `${deinterlace ? `${DEINTERLACE},` : ''}scale='min(${CAPTURE_WIDTH},iw)':-2`,
        '-q:v', '3',
        outPath,
      ],
      { timeout: 60_000 }
    );
    const buf = await fs.promises.readFile(outPath);
    if (buf.length === 0) {return { dataUrl: null, detail: 'ffmpeg wrote an empty image' };}
    return { dataUrl: `data:image/jpeg;base64,${buf.toString('base64')}` };
  } catch (error) {
    if (isMissingBinary(error) && (error as NodeJS.ErrnoException).path !== outPath) {
      return { dataUrl: null, missingFfmpeg: true };
    }
    const stderr = String((error as { stderr?: unknown })?.stderr ?? '').trim();
    return {
      dataUrl: null,
      detail: stderr.split('\n').slice(-2).join(' ') || (error as Error).message,
    };
  } finally {
    await fs.promises.unlink(outPath).catch(() => {});
  }
}

/**
 * Grabs stills of the finished model near the timestamps Gemini reported, choosing the
 * cleanest frame around each and deinterlacing when the video needs it. If none
 * of those work (bad timestamps, past the end of the video), falls back to a
 * frame near the end, where tutorials usually show the result.
 */
export async function extractFinishedModelFrames(
  videoPath: string,
  showcaseList: unknown,
  options: { ffmpegPath?: string; ffprobePath?: string } = {}
): Promise<CapturedStills> {
  const ffmpegPath = options.ffmpegPath || 'ffmpeg';
  const duration = await getVideoDurationSeconds(videoPath, ffmpegPath, options.ffprobePath);
  const candidates = buildShowcaseCandidates(showcaseList, duration);
  const images: Array<FinishedModelImage> = [];
  let lastDetail = '';

  const deinterlace =
    candidates.length > 0 && (await isInterlaced(videoPath, candidates[0].seconds, ffmpegPath));

  /** The sharpest frame near `seconds`, or why there is none. */
  const frameNear = async (seconds: number) => {
    const moment = await bestMomentNear(videoPath, seconds, { deinterlace, duration, ffmpegPath });
    return captureFrameAtSecond(videoPath, moment, ffmpegPath, deinterlace);
  };

  /** One moment's photo, followed by its stand-ins. All of its frames are grabbed at once. */
  const captureMoment = async (
    candidate: ShowcaseCandidate
  ): Promise<{ frames: Array<FinishedModelImage>; noFfmpeg?: boolean; detail?: string }> => {
    // Stand-ins come from a few seconds either side, in case the named moment is under a
    // title card or mid-transition. Photo clean-up keeps the best frame and drops the rest.
    const offsets = ALTERNATE_OFFSETS.filter((offset) => {
      const at = candidate.seconds + offset;
      return at >= 0 && (duration === null || at <= duration - 0.5);
    });
    const [shot, ...alternates] = await Promise.all(
      [0, ...offsets].map((offset) => frameNear(candidate.seconds + offset))
    );
    if (shot.missingFfmpeg) {return { frames: [], noFfmpeg: true };}
    if (!shot.dataUrl) {return { frames: [], detail: shot.detail };}
    return {
      frames: [
        candidateToImage(candidate, 0, shot.dataUrl),
        ...alternates.flatMap((alt) => (alt.dataUrl ? [alternateImage(candidate, alt.dataUrl)] : [])),
      ],
    };
  };

  /** Captures moments a few at a time: quick, without starting dozens of ffmpeg runs at once. */
  const captureAll = async (moments: Array<ShowcaseCandidate>): Promise<boolean> => {
    for (let start = 0; start < moments.length; start += MOMENTS_AT_ONCE) {
      const batch = await Promise.all(moments.slice(start, start + MOMENTS_AT_ONCE).map(captureMoment));
      for (const result of batch) {
        if (result.noFfmpeg) {return false;}
        if (result.detail) {lastDetail = result.detail;}
        images.push(...result.frames);
      }
    }
    return true;
  };

  if (!(await captureAll(candidates))) {
    return {
      images: [],
      problem:
        'No finished-model photos: ffmpeg was not found. Install ffmpeg, open a new terminal, and restart the app.',
    };
  }

  if (images.length === 0 && duration !== null && duration >= 2) {
    // Gemini's timestamps were unusable; take the closing shot instead.
    await captureAll(buildShowcaseCandidates([], duration));
  }

  // A safety net, for when none of the chosen moments turns out to show the finished
  // model: one frame each from the opening and the closing stretch.
  const spares = await Promise.all(
    buildSpareCandidates(duration, candidates).map(async (spare) => ({
      spare,
      shot: await frameNear(spare.seconds),
    }))
  );
  for (const { spare, shot } of spares) {
    if (shot.dataUrl) {images.push(spareImage(spare, shot.dataUrl));}
  }

  if (images.length > 0) {return { images };}
  if (lastDetail) {console.warn(`Finished-model frame capture failed: ${lastDetail}`);}
  return {
    images,
    problem:
      duration === null
        ? 'No finished-model photos: this video format could not be read by ffmpeg.'
        : 'No finished-model photos: ffmpeg could not capture a frame from this video. Details are in the app’s terminal window.',
  };
}

export interface VideoFrame {
  /** Which of the moments asked for this is, counting from 0: two moments can fall on the same second. */
  index: number;
  seconds: number;
  /** Base64 JPEG. */
  data: string;
}

const FRAMES_AT_ONCE = 6;

/** Grabs small stills spread evenly through the video. Moments that cannot be read are left out. */
export async function sampleFrames(
  videoPath: string,
  times: Array<number>,
  /** `quality` is ffmpeg's JPEG scale: 2 is the best, 5 is plenty for a model to read, and smaller files. */
  options: { ffmpegPath?: string; signal?: AbortSignal; width?: number; quality?: number } = {}
): Promise<Array<VideoFrame>> {
  const { ffmpegPath = 'ffmpeg', signal, width = 640, quality = 5 } = options;
  const frames: Array<VideoFrame | null> = Array.from({ length: times.length }, () => null);
  let next = 0;
  const worker = async () => {
    while (next < times.length) {
      const index = next;
      next += 1;
      try {
        const { stdout } = await execFileAsync(
          ffmpegPath,
          [
            '-loglevel', 'error',
            '-ss', times[index].toFixed(2),
            '-i', videoPath,
            '-frames:v', '1',
            '-vf', `scale='min(${width},iw)':-2`,
            '-q:v', String(quality),
            '-f', 'image2pipe', '-c:v', 'mjpeg', '-',
          ],
          { encoding: 'buffer', timeout: 60_000, maxBuffer: 16 * 1024 * 1024, signal }
        );
        if (stdout.length > 0) {frames[index] = { index, seconds: times[index], data: stdout.toString('base64') };}
      } catch (error) {
        if (signal?.aborted) {throw error;}
        // A moment past the end, or a damaged stretch: the other frames still count.
      }
    }
  };
  await Promise.all(Array.from({ length: FRAMES_AT_ONCE }, worker));
  return frames.filter((frame): frame is VideoFrame => frame !== null);
}

/**
 * A small frame for each step, taken when its result is on the model. Quick: one
 * ffmpeg run per frame, several at once, with no hunting for the sharpest moment.
 */
const CUT_CHECKS_AT_ONCE = 6;

export async function captureStepFrames(
  videoPath: string,
  steps: unknown,
  options: { ffmpegPath?: string; signal?: AbortSignal } = {}
): Promise<Array<FinishedModelImage>> {
  const duration = await getVideoDurationSeconds(videoPath, options.ffmpegPath);
  // Clear of the cuts between shots, where the picture is half one thing and half another.
  // A few at a time: each look for a cut runs ffmpeg, and there can be forty moments.
  const wanted = stepPhotoMoments(steps, duration);
  const moments: typeof wanted = [];
  for (let start = 0; start < wanted.length; start += CUT_CHECKS_AT_ONCE) {
    moments.push(
      ...(await Promise.all(
        wanted.slice(start, start + CUT_CHECKS_AT_ONCE).map(async (moment) => ({
          ...moment,
          seconds: awayFromCuts(moment.seconds, await cutsNear(videoPath, moment.seconds, options)),
        }))
      ))
    );
  }
  if (moments.length === 0) {return [];}
  // These are kept and looked at, so they are taken at the best quality.
  const frames = await sampleFrames(videoPath, moments.map((m) => m.seconds), { ...options, width: STEP_FRAME_WIDTH, quality: 2 });
  // Each frame goes to the step it was taken for. Told apart by their place in the list,
  // not their time: two steps can be photographed at the same second, and the second of
  // them used to be given the first one's name and go without a photo of its own.
  return frames.map((frame) => {
    const moment = moments[frame.index];
    // With the moment it was taken from and who chose it, so a photo lost later can be taken again from the same place.
    return stepFrameImage(moment.timestamp, `data:image/jpeg;base64,${frame.data}`, { seconds: moment.seconds, by: moment.chosen ? 'author' : 'reckoned' });
  });
}
