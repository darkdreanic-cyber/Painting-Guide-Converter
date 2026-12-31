// Fetching a video from Google Drive onto this computer. Drive's pass lasts about an
// hour and cannot be renewed without a click, so a batch of Drive videos is fetched
// while it is fresh and worked on from the copies, however long the work then takes.
import fs from 'node:fs';
import os from 'node:os';
import { Readable } from 'node:stream';
import { describeDriveVideoRefusal, parseGoogleApiError } from '../src/services/googleApiError.ts';
import type { FailureBody } from './replies.ts';
import { maxVideoBytes, saveStream } from './tempFiles.ts';

export type DriveFetch =
  | { ok: true; contentType: string | null }
  | { ok: false; status: number; body: FailureBody };

/** Downloads one Drive file to `target`. A refusal is handed back in words, not thrown. */
export async function fetchDriveToFile(
  fileId: string,
  authHeader: string,
  target: string,
  signal?: AbortSignal
): Promise<DriveFetch> {
  const driveUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;
  const driveRes = await fetch(driveUrl, { headers: { Authorization: authHeader }, signal });
  if (driveRes.status === 401) {
    return { ok: false, status: 401, body: { error: 'Google Drive has signed you out. Sign in to Google again.' } };
  }
  if (driveRes.status === 403) {
    const detail = await parseGoogleApiError(driveRes);
    return {
      ok: false,
      status: 403,
      body: { code: 'DRIVE_PERMISSION_REQUIRED', reason: detail.reason, error: describeDriveVideoRefusal(detail) },
    };
  }
  if (!driveRes.ok || !driveRes.body) {
    const errText = await driveRes.text().catch(() => '');
    return {
      ok: false,
      status: driveRes.status >= 400 ? driveRes.status : 502,
      body: { error: `Could not download video from Google Drive (${driveRes.status}). ${errText.slice(0, 180)}` },
    };
  }
  await saveStream(Readable.from(driveRes.body), target, maxVideoBytes(), signal);
  return { ok: true, contentType: driveRes.headers.get('content-type') };
}

/**
 * Downloads under way, by Drive file. A video asked to be made into a guide while it is
 * still being fetched waits for the fetch, so it is never downloaded twice at once.
 */
const underWay = new Map<string, Promise<unknown>>();

/** Runs a download of `fileId`, on record as under way until it ends. */
export function whileFetching<T>(fileId: string, work: () => Promise<T>): Promise<T> {
  const running = work().finally(() => {
    if (underWay.get(fileId) === running) {underWay.delete(fileId);}
  });
  underWay.set(fileId, running);
  return running;
}

/** Waits for a download of `fileId` that is under way, however it ends. */
export async function fetchUnderWay(fileId: string): Promise<void> {
  await underWay.get(fileId)?.catch(() => {});
}

/** Kept clear when videos are fetched ahead: room for a compressed copy and the system's own needs. */
export const ROOM_TO_SPARE_BYTES = 2 * 1024 ** 3;

/** How much room is free where working files are kept, in bytes. Null when the system will not say. */
export async function freeRoom(folder = os.tmpdir()): Promise<number | null> {
  try {
    const stats = await fs.promises.statfs(folder);
    const free = Number(stats.bavail) * Number(stats.bsize);
    return Number.isFinite(free) ? free : null;
  } catch {
    return null;
  }
}

const gb = (bytes: number) => (bytes / 1024 ** 3).toFixed(bytes < 10 * 1024 ** 3 ? 1 : 0);

/**
 * Why videos of this size cannot be fetched ahead, or null when they fit (or the room
 * cannot be told). `count` is how many there are, and `unsized` whether the size of
 * some is not known, so that `bytes` is less than they will take. The editor's words.
 */
export function noRoomFor(bytes: number, free: number | null, about: { count?: number; unsized?: boolean } = {}): string | null {
  if (free === null || bytes + ROOM_TO_SPARE_BYTES <= free) {return null;}
  const count = Math.max(1, Math.round(about.count ?? 1));
  // Said, because 3.5 GB into 4.0 GB free looks as if it should fit.
  const spare = Math.round(ROOM_TO_SPARE_BYTES / 1024 ** 3);
  const these = count === 1 ? 'this video' : `these ${count} videos`;
  const then = count === 1 ? 'Free some space and try again.' : 'Free some space, or choose fewer videos.';
  if (about.unsized) {
    return `This computer has ${gb(free)} GB free, and ${spare} GB must stay spare, which may not hold ${these}. ${then}`;
  }
  const need = count === 1 ? 'This video needs' : `These ${count} videos need`;
  return `${need} about ${gb(bytes)} GB and this computer has ${gb(free)} GB free, and ${spare} GB must stay spare. ${then}`;
}
