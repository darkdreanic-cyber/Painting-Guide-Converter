// The owner's whole collection of videos and PDFs, from Drive and from folders on this
// device, as one list: what each one's state is, and how far through each folder they are.
import type { DriveFileItem, ExtractionJob, PaintingGuide } from '../types/paintingGuide';
import { isActiveJob, isPdfFile } from './extractionQueue';
import { isRedoCandidate } from './guideMaker';
import { needsReview } from './guideDb';
import { folderWithinRoot } from './videoPicks';

/** One video or PDF found in a folder on this device. */
export interface DeviceEntry {
  /** The way down from the chosen folder, ending in the file's name. */
  path: Array<string>;
  size: number;
  type: string;
}

/** A folder on this device and what was in it when it was last looked through. */
export interface DeviceFolderListing {
  id: string;
  name: string;
  entries: Array<DeviceEntry>;
}

export interface LibraryItem {
  /** Also the id used when it is selected. A Drive file's own id, so older picks still hold. */
  key: string;
  source: 'drive' | 'device';
  name: string;
  /** The folder it sits in, as shown: "Tutorials / Blue armour". */
  folder: string;
  sizeBytes?: number;
  durationMs?: string;
  isPdf: boolean;
  drive?: DriveFileItem;
  device?: { folderId: string; path: Array<string> };
}

export type ItemState =
  | 'todo'
  | 'waiting'
  | 'making'
  | 'failed'
  | 'done'
  /** Has a guide nobody has checked yet. */
  | 'unchecked'
  /** Has an unchecked guide from a stand-in model, which can be made again. */
  | 'backup';

export interface ItemStatus {
  state: ItemState;
  guide?: PaintingGuide;
  job?: ExtractionJob;
}

const sameFile = (name: string, size: number | undefined) =>
  size === undefined ? null : `${name.toLowerCase()}|${size}`;

export const deviceKey = (folderId: string, path: Array<string>) =>
  `device:${folderId}:${path.join('/')}`;

/**
 * Every video and PDF, device folders first. A Drive file with the same name and size as
 * one on this device is the same video, and is listed once, as the device copy: that one
 * needs no download.
 */
export function buildLibrary(
  driveFiles: Array<DriveFileItem>,
  driveRootName: string | undefined,
  deviceFolders: Array<DeviceFolderListing>
): Array<LibraryItem> {
  const items: Array<LibraryItem> = [];
  const onDevice = new Set<string>();
  for (const folder of deviceFolders) {
    for (const entry of folder.entries) {
      const name = entry.path.at(-1) ?? '';
      const identity = sameFile(name, entry.size);
      // The same file reached through two chosen folders is still one video.
      if (identity && onDevice.has(identity)) {continue;}
      if (identity) {onDevice.add(identity);}
      items.push({
        key: deviceKey(folder.id, entry.path),
        source: 'device',
        name,
        folder: [folder.name, ...entry.path.slice(0, -1)].join(' / '),
        sizeBytes: entry.size,
        isPdf: isPdfFile({ type: entry.type, name }),
        device: { folderId: folder.id, path: entry.path },
      });
    }
  }
  for (const file of driveFiles) {
    const size = file.size ? Number(file.size) : undefined;
    const identity = sameFile(file.name, Number.isFinite(size) ? size : undefined);
    if (identity && onDevice.has(identity)) {continue;}
    const within = folderWithinRoot(file.folderPath, driveRootName);
    items.push({
      key: file.id,
      source: 'drive',
      name: file.name,
      folder: within || driveRootName || file.folderPath || 'Google Drive',
      sizeBytes: Number.isFinite(size) ? size : undefined,
      durationMs: file.videoMediaMetadata?.durationMillis,
      isPdf: isPdfFile({ type: file.mimeType, name: file.name }),
      drive: file,
    });
  }
  return items;
}

/**
 * The newest guide made from this video, whichever copy it was made from: by its Drive
 * id, or by name and exact size. Expects guides newest first.
 */
export function guideFor(guides: Array<PaintingGuide>, item: LibraryItem): PaintingGuide | undefined {
  const identity = sameFile(item.name, item.sizeBytes);
  return guides.find(
    (g) =>
      (item.drive !== undefined && g.sourceVideo.driveFileId === item.drive.id) ||
      (identity !== null && sameFile(g.sourceVideo.fileName, g.sourceVideo.sizeBytes) === identity)
  );
}

/** The latest job in the queue for this video, if it has been queued this visit. */
export function jobFor(jobs: Array<ExtractionJob>, item: LibraryItem): ExtractionJob | undefined {
  const identity = sameFile(item.name, item.sizeBytes);
  const mine = jobs.filter((j) =>
    item.drive
      ? j.fileId === item.drive.id
      : !j.fileId && identity !== null && sameFile(j.fileName, j.sizeBytes) === identity
  );
  return mine.find(isActiveJob) ?? mine.at(-1);
}

export function statusOf(
  item: LibraryItem,
  guides: Array<PaintingGuide>,
  jobs: Array<ExtractionJob>
): ItemStatus {
  const guide = guideFor(guides, item);
  const job = jobFor(jobs, item);
  if (job && isActiveJob(job)) {
    return { state: job.status === 'queued' ? 'waiting' : 'making', guide, job };
  }
  if (guide) {
    return {
      state: isRedoCandidate(guide) ? 'backup' : needsReview(guide) ? 'unchecked' : 'done',
      guide,
    };
  }
  return job?.status === 'error' ? { state: 'failed', job } : { state: 'todo' };
}

/** Still to be made: nothing yet, a failure, or a stand-in's guide that can be bettered. */
export const isLeft = (state: ItemState) => state === 'todo' || state === 'failed' || state === 'backup';
export const isDone = (state: ItemState) => state === 'done' || state === 'unchecked';
export const isInQueue = (state: ItemState) => state === 'waiting' || state === 'making';

export interface Tally {
  total: number;
  done: number;
  left: number;
  inQueue: number;
  failed: number;
}

export function tally(states: Array<ItemState>): Tally {
  return {
    total: states.length,
    done: states.filter(isDone).length,
    left: states.filter(isLeft).length,
    inQueue: states.filter(isInQueue).length,
    failed: states.filter((s) => s === 'failed').length,
  };
}

export type LibraryTab = 'todo' | 'failed' | 'done' | 'all';

export function inTab(state: ItemState, tab: LibraryTab): boolean {
  if (tab === 'all') {return true;}
  if (tab === 'failed') {return state === 'failed';}
  return tab === 'done' ? isDone(state) : !isDone(state);
}

export function matchesSearch(item: LibraryItem, query: string): boolean {
  const text = `${item.name} ${item.folder}`.toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((word) => text.includes(word));
}

export interface FolderGroup<T extends { item: LibraryItem }> {
  key: string;
  label: string;
  source: 'drive' | 'device';
  rows: Array<T>;
}

/** Rows gathered by folder, A to Z, device folders before Drive's. Rows keep their order. */
export function groupByFolder<T extends { item: LibraryItem }>(rows: Array<T>): Array<FolderGroup<T>> {
  const groups = new Map<string, FolderGroup<T>>();
  for (const row of rows) {
    const key = `${row.item.source}:${row.item.folder}`;
    const group = groups.get(key);
    if (group) {group.rows.push(row);}
    else {groups.set(key, { key, label: row.item.folder, source: row.item.source, rows: [row] });}
  }
  return [...groups.values()].sort(
    (a, b) => (a.source === b.source ? a.label.localeCompare(b.label) : a.source === 'device' ? -1 : 1)
  );
}
