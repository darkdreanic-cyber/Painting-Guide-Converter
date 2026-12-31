// The app's working files: videos on their way to Gemini, compressed copies, frames.
// They live in the system's temporary folder under names nobody else can guess, so
// another account on this computer cannot put something of its own in a file's place.
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

/** A new name for a working file, e.g. tempFile('upload', '.bin'). Nothing is created. */
export function tempFile(kind: string, extension: string): string {
  return path.join(os.tmpdir(), `brushwork_${kind}_${randomBytes(12).toString('hex')}${extension}`);
}

const sameFolder = (a: string, b: string) => {
  const [left, right] = [path.resolve(a), path.resolve(b)];
  return process.platform === 'win32' ? left.toLowerCase() === right.toLowerCase() : left === right;
};

/**
 * Whether a path is one of the app's own working files. The record of work in hand is
 * read back from disk after a restart, and what it names is later sent to Gemini or
 * deleted: only the app's own files may be either.
 */
export function isOwnTempFile(file: unknown): file is string {
  return (
    typeof file === 'string' &&
    sameFolder(path.dirname(file), os.tmpdir()) &&
    /^brushwork_[\w.-]+$/.test(path.basename(file))
  );
}

/** Thrown when what is being sent is larger than the app will take. */
export class TooLargeError extends Error {
  readonly status = 413;
  constructor(readonly limitBytes: number) {
    super(`That file is larger than the app will take (${Math.round(limitBytes / 1024 ** 3)} GB at most).`);
    this.name = 'TooLargeError';
  }
}

/**
 * Writes a stream to a file, stopping with TooLargeError once it passes `limitBytes`,
 * so that nothing can be sent until the disk is full. Returns how much was written.
 */
export async function saveStream(
  source: NodeJS.ReadableStream,
  file: string,
  limitBytes: number,
  signal?: AbortSignal
): Promise<number> {
  let written = 0;
  const counted = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      written += chunk.length;
      done(written > limitBytes ? new TooLargeError(limitBytes) : null, chunk);
    },
  });
  await pipeline(source, counted, fs.createWriteStream(file), { signal });
  return written;
}

const GB = 1024 ** 3;
const gigabytes = (value: string | undefined, usual: number) => {
  const asked = Number(value);
  return Math.round((Number.isFinite(asked) && asked > 0 ? asked : usual) * GB);
};

/** The largest video taken, from MAX_VIDEO_GB (32 by default). */
export const maxVideoBytes = () => gigabytes(process.env.MAX_VIDEO_GB, 32);
/** The largest PDF taken, from MAX_PDF_GB (2 by default). */
export const maxPdfBytes = () => gigabytes(process.env.MAX_PDF_GB, 2);
