// The video a guide was made from. The app does not keep videos, but it often knows
// where one is: in a folder on this device that was remembered, or chosen by hand earlier
// in this visit. Used to play a step's stretch of the tutorial and to pick frames from it.
import type { GuideStep, PaintingGuide } from '../types/paintingGuide';
import { parseTimestampToSeconds } from '../utils/guideDb';
import { openDeviceFile } from './deviceFolders';
import type { DeviceFolder } from './deviceFolders';

/** The video chosen for each guide, so it is asked for once however many times it is wanted. */
const chosen = new Map<string, File>();

export const rememberedVideo = (guideId: string): File | null => chosen.get(guideId) ?? null;

export function rememberVideo(guideId: string, file: File): void {
  chosen.set(guideId, file);
}

/**
 * The guide's video, from a remembered folder on this device, if it is in one. Call it
 * from a click: the browser may ask leave to read the folder. Null when it is not found.
 */
export async function findGuideVideo(guide: PaintingGuide, folders: Array<DeviceFolder>): Promise<File | null> {
  const before = rememberedVideo(guide.id);
  if (before) {return before;}
  const { fileName, sizeBytes } = guide.sourceVideo;
  for (const folder of folders) {
    for (const entry of folder.entries) {
      // The same name at another size is another video.
      if (entry.path.at(-1) !== fileName || (sizeBytes && entry.size !== sizeBytes)) {continue;}
      const file = await openDeviceFile(folder, entry.path).catch(() => 'missing' as const);
      if (typeof file !== 'string') {
        rememberVideo(guide.id, file);
        return file;
      }
    }
  }
  return null;
}

/** Why a guide's video could not be opened from the folders the app remembers. */
export type VideoMissing =
  /** No folder is remembered in this browser at all. */
  | { why: 'no-folders' }
  /** It is in a remembered folder, which the browser will not let the app read until the owner allows it again. */
  | { why: 'needs-permission'; folder: string }
  /** No remembered folder lists a file of that name and size. */
  | { why: 'not-in-folders' };

/**
 * The guide's video from a remembered folder, or why it could not be had. "Not found"
 * used to be said for all three reasons, and sent the owner looking for videos that were
 * where they had always been, in a folder the browser wanted asking about again.
 * Call it from a click: the browser may ask leave to read the folder.
 */
export async function locateGuideVideo(guide: PaintingGuide, folders: Array<DeviceFolder>): Promise<{ file: File } | VideoMissing> {
  const before = rememberedVideo(guide.id);
  if (before) {return { file: before };}
  if (folders.length === 0) {return { why: 'no-folders' };}
  const { fileName, sizeBytes } = guide.sourceVideo;
  let locked: string | undefined;
  for (const folder of folders) {
    for (const entry of folder.entries) {
      if (entry.path.at(-1) !== fileName || (sizeBytes && entry.size !== sizeBytes)) {continue;}
      const file = await openDeviceFile(folder, entry.path).catch(() => 'missing' as const);
      if (typeof file !== 'string') {
        rememberVideo(guide.id, file);
        return { file };
      }
      if (file === 'needs-permission') {locked ??= folder.name;}
    }
  }
  return locked === undefined ? { why: 'not-in-folders' } : { why: 'needs-permission', folder: locked };
}

/** True for a guide that came from a video rather than a PDF. */
export const isFromVideo = (guide: PaintingGuide): boolean =>
  guide.sourceVideo.mimeType !== 'application/pdf' && !/\.pdf$/i.test(guide.sourceVideo.fileName);

export interface Stretch {
  /** Seconds into the video. */
  start: number;
  /** Where the next step begins; missing for the last step, which runs to the end. */
  end?: number;
}

/**
 * The stretch of the video a step covers: from its own timestamp to the next later one
 * in the guide. Null for a step with no time.
 */
export function stepStretch(steps: Array<Pick<GuideStep, 'timestamp'>>, index: number): Stretch | null {
  const start = parseTimestampToSeconds(steps[index]?.timestamp);
  if (start === null) {return null;}
  const later = steps.flatMap((step) => {
    const at = parseTimestampToSeconds(step.timestamp);
    return at !== null && at > start ? [at] : [];
  });
  return later.length > 0 ? { start, end: Math.min(...later) } : { start };
}
