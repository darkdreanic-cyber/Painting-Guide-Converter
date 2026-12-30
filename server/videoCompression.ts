import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const mb = (bytes: number) => (bytes / 1024 / 1024).toFixed(1);

export interface CompressedVideo {
  path: string;
  size: number;
}

/**
 * Shrinks a video before it is sent to Gemini: 480p, 2 fps, mono speech-quality
 * audio. Gemini samples video at roughly one frame per second, so this keeps what
 * the model actually uses while cutting upload size dramatically. Timestamps are
 * unchanged. Returns null (use the original) if ffmpeg is missing, fails, or
 * does not make the file smaller. Rejects only when aborted via `signal`.
 */
export async function compressVideoForUpload(
  inputPath: string,
  inputSize: number,
  options: { signal?: AbortSignal; ffmpegPath?: string; enabled?: boolean } = {}
): Promise<CompressedVideo | null> {
  const enabled = options.enabled ?? process.env.VIDEO_COMPRESSION !== 'off';
  if (!enabled) {return null;}
  const outPath = path.join(
    os.tmpdir(),
    `brushwork_small_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.mp4`
  );
  const started = Date.now();
  try {
    await execFileAsync(
      options.ffmpegPath || 'ffmpeg',
      [
        '-y',
        '-i', inputPath,
        '-map', '0:v:0',
        '-map', '0:a:0?',
        '-vf', "fps=2,scale=-2:'min(480,ih)'",
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-crf', '30',
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
        '-ac', '1',
        '-b:a', '48k',
        '-movflags', '+faststart',
        outPath,
      ],
      { timeout: 30 * 60_000, maxBuffer: 64 * 1024 * 1024, signal: options.signal }
    );
    const { size } = await fs.promises.stat(outPath);
    if (size === 0 || size >= inputSize) {
      await fs.promises.unlink(outPath).catch(() => {});
      return null;
    }
    console.log(
      `Compressed video ${mb(inputSize)} MB -> ${mb(size)} MB in ${((Date.now() - started) / 1000).toFixed(1)}s`
    );
    return { path: outPath, size };
  } catch (error) {
    await fs.promises.unlink(outPath).catch(() => {});
    if (options.signal?.aborted) {
      throw error;
    }
    const code = (error as NodeJS.ErrnoException)?.code;
    console.warn(
      code === 'ENOENT'
        ? 'ffmpeg not found; uploading the original video uncompressed.'
        : 'Video compression failed; uploading the original video.'
    );
    return null;
  }
}
