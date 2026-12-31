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

/** Where the owner has got to while painting from a guide. Present only while it is being painted. */
export interface GuideProgress {
  /** The last step finished; 0 when painting has started but no step is done. */
  stepNumber: number;
  /** ISO time of the last change, so the most recent guide leads. */
  at: string;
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
  progress?: GuideProgress;
  /** Names of the owner's own sets this guide belongs to, e.g. an army project. */
  collections?: Array<string>;
  createdAt: string;
  updatedAt: string;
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
  /** Only guides being painted: started, with steps left. */
  inProgress?: boolean;
  /** Only unchecked guides made by a stand-in model, which can be made again. */
  backupModel?: boolean;
  /** Only guides with a paint that does not match the paint library. */
  paintMismatch?: boolean;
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

/** What is being done to a video, in the order it happens. Not every video needs every stage. */
export type ExtractionStage = 'fetch' | 'compress' | 'upload' | 'process' | 'extract' | 'check' | 'photos';

/** What is reading the video or PDF: Gemini, or the model on this computer standing in for it. */
export type ExtractionReader = 'gemini' | 'local';

export interface ExtractionJob {
  id: string;
  /**
   * The guide this job is making again, because a stand-in model made it. Replaced only
   * if the new guide comes from a better model.
   */
  replacesGuideId?: string;
  /** What the job reads. Videos when missing. */
  kind?: 'video' | 'pdf';
  /** Google Drive file id, when the source is a Drive video. */
  fileId?: string;
  fileName: string;
  /** Folder the video came from, shown in the job list and passed to Gemini. */
  folderPath?: string;
  sizeBytes?: number;
  status: ExtractionJobStatus;
  message: string;
  guideId?: string;
  /** How many guides the job made. A PDF can hold several; `guideId` is the first. */
  guideCount?: number;
  error?: string;
  /** Non-fatal note on a finished job, e.g. why no photos were captured. */
  warning?: string;
  /** Epoch ms when work on this job started / ended. */
  startedAt?: number;
  finishedAt?: number;
  /** The stages this video is expected to go through. */
  stages?: Array<ExtractionStage>;
  /** The stage under way, once the first has begun. */
  stage?: ExtractionStage;
  /** Set once the model on this computer takes the job over. Gemini when missing. */
  reader?: ExtractionReader;
  /** How many times this job has been attempted (automatic retries included). */
  attempts?: number;
}
