import type { DriveFileItem } from '../../types/paintingGuide';
import type { VideoTab } from '../../utils/videoPicks';

/** What someone has picked on the Add Videos page but not started yet. Kept by App, so it outlives the page. */
export interface VideoDraft {
  selectedIds: Set<string>;
  files: Array<File>;
  /** PDFs to scan for guides. */
  pdfs: Array<File>;
  instructor: string;
  /** Also make guides for picked videos that already have one. */
  includeExisting: boolean;
  /** Opt-in: let AI paint over glare in the photos. Kept between batches. */
  repairGlare: boolean;
  /** Opt-in: Gemini watches videos at low detail. Faster; small text can be missed. Kept between batches. */
  quickScan: boolean;
  /** Make videos again when their guide came from a stand-in model and nobody has checked it. Kept between batches. */
  redoBackups: boolean;
  tab: VideoTab;
  search: string;
}

export const EMPTY_DRAFT: VideoDraft = {
  selectedIds: new Set(),
  files: [],
  pdfs: [],
  instructor: '',
  includeExisting: false,
  repairGlare: false,
  quickScan: false,
  redoBackups: true,
  tab: 'todo',
  search: '',
};

export interface GuideRequest {
  videos: Array<DriveFileItem>;
  files: Array<File>;
  pdfs: Array<File>;
  instructorHint: string;
  includeExisting: boolean;
  repairGlare: boolean;
  quickScan: boolean;
  redoBackups: boolean;
}
