import type { DriveFileItem } from '../../types/paintingGuide';
import type { LibraryTab } from '../../utils/videoLibrary';

/** What someone has picked on the Add Videos page but not started yet. Kept by App, so it outlives the page. */
export interface VideoDraft {
  /** Keys of the videos and PDFs ticked in the folder list, from Drive and from this device. */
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
  /** A time of day to start at ("23:00"), for running overnight. Empty to start at once. */
  startAt: string;
  tab: LibraryTab;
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
  startAt: '',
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
  /** A time of day to start at; empty to start at once. */
  startAt?: string;
}
