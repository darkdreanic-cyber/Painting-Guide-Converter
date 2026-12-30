export type GuideDifficulty = 'Beginner' | 'Intermediate' | 'Advanced' | 'Display';

export type PaintFinish =
  | 'Matte'
  | 'Satin'
  | 'Gloss'
  | 'Metallic'
  | 'Wash / Shade'
  | 'Contrast / Speedpaint'
  | 'Technical'
  | 'Primer';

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

export type FinishedImageSource = 'video-frame' | 'uploaded' | 'drive' | 'url';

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
  brushesAndTools: string[];
  techniques: string[];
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
  alternatives?: string[];
}

export interface GuideStep {
  stepNumber: number;
  section: string;
  title: string;
  timestamp?: string;
  instruction: string;
  paintsUsed: string[];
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
  paints: PaintColor[];
  steps: GuideStep[];
  finishedImages: FinishedModelImage[];
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface PaintingGuideDatabase {
  schemaVersion: string;
  updatedAt: string;
  driveSyncFileId?: string;
  guides: PaintingGuide[];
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
  models: FacetItem[];
  factions: FacetItem[];
  gameSystems: FacetItem[];
  instructors: FacetItem[];
  paintBrands: FacetItem[];
  paintNames: FacetItem[];
  colorFamilies: FacetItem<ColorFamily>[];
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
  guideIds: string[];
  factions: string[];
  models: string[];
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
  fields: SchemaFieldSpec[];
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  thumbnailLink?: string;
  webViewLink?: string;
  parents?: string[];
  folderPath?: string;
  isAppAuthorized?: boolean;
  videoMediaMetadata?: {
    width?: number;
    height?: number;
    durationMillis?: string;
  };
}

export interface SavedRootFolder {
  id: string;
  name: string;
}

export interface DriveBreadcrumb {
  id: string;
  name: string;
}

export type ExtractionJobStatus =
  | 'queued'
  | 'downloading'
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
