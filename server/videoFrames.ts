import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  ALTERNATE_OFFSETS,
  alternateImage,
  buildShowcaseCandidates,
  candidateToImage,
} from '../src/services/guideExtraction.ts';
import type { CapturedStills } from '../src/services/geminiExtraction.ts';
import type { FinishedModelImage } from '../src/types/paintingGuide.ts';
import { bestFrameIndex, frameScore } from '../src/utils/photoQuality.ts';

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
  const outPath = path.join(
    os.tmpdir(),
    `brushwork_frame_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.jpg`
  );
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
  let photoCount = 0;

  const deinterlace =
    candidates.length > 0 && (await isInterlaced(videoPath, candidates[0].seconds, ffmpegPath));

  const tryCapture = async (index: number): Promise<'ok' | 'failed' | 'no-ffmpeg'> => {
    const moment = await bestMomentNear(videoPath, candidates[index].seconds, {
      deinterlace,
      duration,
      ffmpegPath,
    });
    const shot = await captureFrameAtSecond(videoPath, moment, ffmpegPath, deinterlace);
    if (shot.missingFfmpeg) {return 'no-ffmpeg';}
    if (!shot.dataUrl) {
      lastDetail = shot.detail || '';
      return 'failed';
    }
    images.push(candidateToImage(candidates[index], photoCount, shot.dataUrl));
    photoCount += 1;
    // Stand-ins from a few seconds either side, in case this moment is under a title
    // card or mid-transition. Photo clean-up picks the first clear one and drops the rest.
    for (const offset of ALTERNATE_OFFSETS) {
      const at = candidates[index].seconds + offset;
      if (at < 0 || (duration !== null && at > duration - 0.5)) {continue;}
      const alt = await captureFrameAtSecond(videoPath, at, ffmpegPath, deinterlace);
      if (alt.dataUrl) {images.push(alternateImage(candidates[index], alt.dataUrl));}
    }
    return 'ok';
  };

  for (let i = 0; i < candidates.length; i += 1) {
    if ((await tryCapture(i)) === 'no-ffmpeg') {
      return {
        images: [],
        problem:
          'No finished-model photos: ffmpeg was not found. Install ffmpeg, open a new terminal, and restart the app.',
      };
    }
  }

  if (images.length === 0 && duration !== null && duration >= 2) {
    // Gemini's timestamps were unusable; take the closing shot instead.
    const fallback = buildShowcaseCandidates([], duration);
    candidates.length = 0;
    candidates.push(...fallback);
    if (candidates.length > 0) {await tryCapture(0);}
  }

  if (images.length > 0) {return { images };}
  if (lastDetail) {console.warn(`Finished-model frame capture failed: ${lastDetail}`);}
  return {
    images,
    problem:
      duration === null
        ? 'No finished-model photos: this video format could not be read by ffmpeg.'
        : 'No finished-model photos: ffmpeg could not capture a frame from this video. Details are in the app terminal.',
  };
}
