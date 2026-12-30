import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  buildShowcaseCandidates,
  candidateToImage,
} from '../src/services/guideExtraction.ts';
import type { FinishedModelImage } from '../src/types/paintingGuide.ts';

const execFileAsync = promisify(execFile);

export interface FrameExtractionResult {
  images: Array<FinishedModelImage>;
  /** Why there are fewer photos than expected, in words a person can act on. */
  problem?: string;
}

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

async function captureFrameAtSecond(
  videoPath: string,
  seconds: number,
  ffmpegPath: string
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
        '-ss', String(Math.max(0, Math.floor(seconds))),
        '-i', videoPath,
        '-frames:v', '1',
        '-vf', "scale='min(960,iw)':-2",
        '-q:v', '5',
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
 * Grabs stills of the finished model at the timestamps Gemini reported. If none
 * of those work (bad timestamps, past the end of the video), falls back to a
 * frame near the end, where tutorials usually show the result.
 */
export async function extractFinishedModelFrames(
  videoPath: string,
  showcaseList: unknown,
  options: { ffmpegPath?: string; ffprobePath?: string } = {}
): Promise<FrameExtractionResult> {
  const ffmpegPath = options.ffmpegPath || 'ffmpeg';
  const duration = await getVideoDurationSeconds(videoPath, ffmpegPath, options.ffprobePath);
  const candidates = buildShowcaseCandidates(showcaseList, duration);
  const images: Array<FinishedModelImage> = [];
  let lastDetail = '';

  const tryCapture = async (index: number): Promise<'ok' | 'failed' | 'no-ffmpeg'> => {
    const shot = await captureFrameAtSecond(videoPath, candidates[index].seconds, ffmpegPath);
    if (shot.missingFfmpeg) {return 'no-ffmpeg';}
    if (!shot.dataUrl) {
      lastDetail = shot.detail || '';
      return 'failed';
    }
    images.push(candidateToImage(candidates[index], images.length, shot.dataUrl));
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
