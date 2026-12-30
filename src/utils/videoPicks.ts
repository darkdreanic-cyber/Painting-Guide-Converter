// Pure helpers behind the Add Videos page: which videos to show, and what the current picks would do.
import type { DriveFileItem, PaintingGuide } from '../types/paintingGuide';
import { findExistingGuide, isLikelyVideoFile, isPdfFile } from './extractionQueue';
import { isRedoCandidate } from './guideMaker';

export type VideoTab = 'todo' | 'done' | 'all';

/** "Painting eyes.final.mp4" -> "Painting eyes.final" */
export function videoTitle(fileName: string): string {
  return fileName.replace(/\.[a-z0-9]{2,4}$/i, '') || fileName;
}

/** Drops the chosen folder's own name, which every video in the list shares. */
export function folderWithinRoot(folderPath: string | undefined, rootName: string | undefined): string {
  if (!folderPath || folderPath === rootName) {return '';}
  const prefix = `${rootName} / `;
  return rootName && folderPath.startsWith(prefix) ? folderPath.slice(prefix.length) : folderPath;
}

/** The newest guide made from each Drive video. Expects guides newest first, as the library lists them. */
export function newestGuideByVideo(guides: Array<PaintingGuide>): Map<string, PaintingGuide> {
  const map = new Map<string, PaintingGuide>();
  for (const guide of guides) {
    const id = guide.sourceVideo.driveFileId;
    if (id && !map.has(id)) {map.set(id, guide);}
  }
  return map;
}

export function searchVideos(videos: Array<DriveFileItem>, query: string): Array<DriveFileItem> {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return videos.filter((v) => {
    const text = `${v.name} ${v.folderPath ?? ''}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

export function videosInTab(
  videos: Array<DriveFileItem>,
  tab: VideoTab,
  hasGuide: (video: DriveFileItem) => boolean
): Array<DriveFileItem> {
  return tab === 'all' ? videos : videos.filter((v) => hasGuide(v) === (tab === 'done'));
}

/** How many of the picked videos and files already have a guide. `files` may mix videos and PDFs. */
export function countWithGuides(
  videos: Array<DriveFileItem>,
  files: Array<File>,
  guides: Array<PaintingGuide>
): number {
  return (
    videos.filter((v) => findExistingGuide(guides, { driveFileId: v.id, fileName: v.name })).length +
    files.filter((f) => findExistingGuide(guides, { fileName: f.name, sizeBytes: f.size })).length
  );
}

const redoable = (guide: PaintingGuide | undefined) => guide !== undefined && isRedoCandidate(guide);

/**
 * How many of the picked videos have a guide that a stand-in model made and nobody has
 * checked: these are made again by default. PDFs are left out; one PDF holds several guides.
 */
export function countRedoable(
  videos: Array<DriveFileItem>,
  files: Array<File>,
  guides: Array<PaintingGuide>
): number {
  return (
    videos.filter((v) => !isPdfFile({ type: v.mimeType, name: v.name }) && redoable(findExistingGuide(guides, { driveFileId: v.id, fileName: v.name }))).length +
    files.filter((f) => redoable(findExistingGuide(guides, { fileName: f.name, sizeBytes: f.size }))).length
  );
}

export function fileKey(file: File): string {
  return `${file.webkitRelativePath}|${file.name}|${file.size}`;
}

function addFilesOfKind(
  picked: Array<File>,
  chosen: Array<File>,
  isWanted: (file: File) => boolean
): Array<File> {
  const seen = new Set(picked.map(fileKey));
  return [
    ...picked,
    ...chosen.filter((f) => {
      if (!isWanted(f) || seen.has(fileKey(f))) {return false;}
      seen.add(fileKey(f));
      return true;
    }),
  ];
}

/** Adds newly chosen files to those already picked: videos only, each once. */
export function addVideoFiles(picked: Array<File>, chosen: Array<File>): Array<File> {
  return addFilesOfKind(picked, chosen, isLikelyVideoFile);
}

/** Adds newly chosen files to those already picked: PDFs only, each once. */
export function addPdfFiles(picked: Array<File>, chosen: Array<File>): Array<File> {
  return addFilesOfKind(picked, chosen, isPdfFile);
}
