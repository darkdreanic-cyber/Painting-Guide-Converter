export const GUIDE_DIFFICULTIES = [
  'Beginner',
  'Intermediate',
  'Advanced',
  'Display',
] as const;
export type GuideDifficulty = (typeof GUIDE_DIFFICULTIES)[number];

export const PAINT_FINISHES = [
  'Matte',
  'Satin',
  'Gloss',
  'Metallic',
  'Wash / Shade',
  'Contrast / Speedpaint',
  'Technical',
  'Primer',
] as const;
export type PaintFinish = (typeof PAINT_FINISHES)[number];

export type ColorFamily =
  | 'Red'
  | 'Orange'
  | 'Yellow'
  | 'Green'
  | 'Cyan'
  | 'Blue'
  | 'Purple'
  | 'Brown'
  | 'Neutral / Grey'
  | 'Black & White'
  | 'Metallic';

export const FINISHED_IMAGE_SOURCES = [
  'video-frame',
  'uploaded',
  'drive',
  'url',
] as const;
export type FinishedImageSource = (typeof FINISHED_IMAGE_SOURCES)[number];

export interface FinishedModelImage {
  id: string;
  dataUrl: string;
  caption: string;
  angle?: string;
  timestamp?: string;
  source: FinishedImageSource;
  driveFileId?: string;
}

export interface SourceVideoRef {
  driveFileId?: string;
  fileName: string;
  folderPath?: string;
  mimeType?: string;
  sizeBytes?: number;
  webViewLink?: string;
  durationLabel?: string;
  analyzedAt?: string;
}

export interface ModelSpec {
  name: string;
  unitType: string;
  scale: string;
  gameSystem: string;
}

export interface FactionSpec {
  name: string;
  subfaction?: string;
  colorSchemeSummary: string;
}

export interface GuideMetadata {
  difficulty: GuideDifficulty;
  estimatedTimeMinutes?: number;
  primer: string;
  brushesAndTools: Array<string>;
  techniques: Array<string>;
  basingNotes?: string;
  additionalNotes?: string;
}

export interface PaintColor {
  id: string;
  name: string;
  brand: string;
  range?: string;
  finish: PaintFinish;
  hexColor: string;
  areaApplied: string;
  alternatives?: Array<string>;
}

export interface GuideStep {
  stepNumber: number;
  section: string;
  title: string;
  timestamp?: string;
  instruction: string;
  paintsUsed: Array<string>;
  technique?: string;
  thinningRatio?: string;
  instructorTip?: string;
}

export interface PaintingGuide {
  id: string;
  title: string;
  instructor: string;
  sourceVideo: SourceVideoRef;
  model: ModelSpec;
  faction: FactionSpec;
  metadata: GuideMetadata;
  paints: Array<PaintColor>;
  steps: Array<GuideStep>;
  finishedImages: Array<FinishedModelImage>;
  tags: Array<string>;
  createdAt: string;
  updatedAt: string;
}

/** This device's memory of what it last exchanged with Firestore. Never exported. */
export interface CloudSyncState {
  /** Per guide: the local and remote versions that matched when last synced. */
  records: Record<string, { localUpdatedAt: string; remoteUpdatedAt: string }>;
  /** Deleted guides: 'pending' until the cloud copy is gone too. */
  deletions: Record<string, 'pending' | 'done'>;
}

export interface PaintingGuideDatabase {
  schemaVersion: string;
  updatedAt: string;
  driveSyncFileId?: string;
  cloudSync?: CloudSyncState;
  guides: Array<PaintingGuide>;
}

export type GuideSortOption =
  | 'updatedDesc'
  | 'modelAsc'
  | 'factionAsc'
  | 'titleAsc'
  | 'stepsDesc';

export interface GuideFilterQuery {
  searchText?: string;
  modelQuery?: string;
  faction?: string;
  gameSystem?: string;
  instructor?: string;
  paintQuery?: string;
  paintBrand?: string;
  colorFamily?: ColorFamily | '';
  difficulty?: GuideDifficulty | '';
  /** Only guides extracted by Gemini that nobody has checked yet. */
  needsReview?: boolean;
  sortBy?: GuideSortOption;
}

export interface FacetItem<T extends string = string> {
  value: T;
  count: number;
}

export interface FacetSummary {
  models: Array<FacetItem>;
  factions: Array<FacetItem>;
  gameSystems: Array<FacetItem>;
  instructors: Array<FacetItem>;
  paintBrands: Array<FacetItem>;
  paintNames: Array<FacetItem>;
  colorFamilies: Array<FacetItem<ColorFamily>>;
}

export interface PaintCatalogEntry {
  key: string;
  name: string;
  brand: string;
  range?: string;
  finish: PaintFinish;
  hexColor: string;
  colorFamily: ColorFamily;
  usageCount: number;
  guideIds: Array<string>;
  factions: Array<string>;
  models: Array<string>;
}

export interface GuideValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export interface SchemaFieldSpec {
  name: string;
  type: string;
  required: boolean;
  indexed: boolean;
  description: string;
}

export interface SchemaEntitySpec {
  tableName: string;
  displayName: string;
  description: string;
  primaryKey: string;
  foreignKey?: string;
  fields: Array<SchemaFieldSpec>;
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  thumbnailLink?: string;
  webViewLink?: string;
  parents?: Array<string>;
  folderPath?: string;
  isAppAuthorized?: boolean;
  videoMediaMetadata?: {
    width?: number;
    height?: number;
    durationMillis?: string;
  };
}

/** Error body shared by Google REST APIs. */
export interface GoogleApiErrorBody {
  error?: {
    status?: string;
    message?: string;
    errors?: Array<{ reason?: string }>;
    details?: Array<{ reason?: string }>;
  };
}

export interface SavedRootFolder {
  id: string;
  name: string;
}

export type ExtractionJobStatus =
  | 'queued'
  | 'analyzing'
  | 'completed'
  | 'error'
  | 'cancelled';

export interface ExtractionJob {
  id: string;
  /** Google Drive file id, when the source is a Drive video. */
  fileId?: string;
  fileName: string;
  /** Folder the video came from, shown in the job list and passed to Gemini. */
  folderPath?: string;
  sizeBytes?: number;
  status: ExtractionJobStatus;
  message: string;
  guideId?: string;
  error?: string;
  /** Non-fatal note on a finished job, e.g. why no photos were captured. */
  warning?: string;
  /** Epoch ms when work on this job started / ended. */
  startedAt?: number;
  finishedAt?: number;
  /** How many times this job has been attempted (automatic retries included). */
  attempts?: number;
}
