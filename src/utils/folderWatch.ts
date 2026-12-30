// Watching a folder for new videos. A file that has only just appeared may still be
// being copied in, so it is acted on once its size has stopped changing between two looks.
import type { DeviceEntry } from './videoLibrary.ts';

export const entryKey = (entry: Pick<DeviceEntry, 'path'>) => entry.path.join('/');

/** What a watched folder is known to hold: every file already dealt with, by path. */
export type SeenFiles = Set<string>;
/** Files noticed but not yet settled, with the size each had when last looked at. */
export type ArrivingFiles = Map<string, number>;

/** How often a watched folder is looked through, in milliseconds. */
export const WATCH_EVERY_MS = 30_000;

/**
 * Given what a folder holds now, the files that are new and have finished arriving:
 * not seen before, and the same size as at the last look. Those are marked seen; the
 * rest of the newcomers are remembered for the next look. A file that has gone again
 * is forgotten.
 */
export function settledArrivals(
  entries: Array<DeviceEntry>,
  seen: SeenFiles,
  arriving: ArrivingFiles
): Array<DeviceEntry> {
  const settled: Array<DeviceEntry> = [];
  const stillArriving: ArrivingFiles = new Map();
  for (const entry of entries) {
    const key = entryKey(entry);
    if (seen.has(key)) {continue;}
    // An empty file is one that has been created and not yet written.
    if (entry.size > 0 && arriving.get(key) === entry.size) {
      settled.push(entry);
      seen.add(key);
    } else {
      stillArriving.set(key, entry.size);
    }
  }
  arriving.clear();
  for (const [key, size] of stillArriving) {arriving.set(key, size);}
  return settled;
}
