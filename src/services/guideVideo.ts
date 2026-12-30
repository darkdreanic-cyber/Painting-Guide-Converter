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
