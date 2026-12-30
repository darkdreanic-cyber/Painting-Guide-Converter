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
  tab: VideoTab;
  search: string;
}

export const EMPTY_DRAFT: VideoDraft = {
  selectedIds: new Set(),
  files: [],
  pdfs: [],
  instructor: '',
  includeExisting: false,
  tab: 'todo',
  search: '',
};

export interface GuideRequest {
  videos: Array<DriveFileItem>;
  files: Array<File>;
  pdfs: Array<File>;
  instructorHint: string;
  includeExisting: boolean;
}
