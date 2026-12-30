// The single entry point for guide data from outside the running app: imported files,
// Drive, Firestore and on-device storage. Nothing here trusts the shape of its input;
// everything it returns is safe for the rest of the app to use.
import { FINISHED_IMAGE_SOURCES, GUIDE_DIFFICULTIES, PAINT_FINISHES } from '../types/paintingGuide';
import type { CloudSyncState, PaintingGuide, PaintingGuideDatabase } from '../types/paintingGuide';
import { DATABASE_SCHEMA_VERSION, sanitizeGuide } from './guideDb';

type JsonValue = string | number | boolean | null | Array<JsonValue> | Fields;

interface Fields {
  [key: string]: JsonValue | undefined;
}

export interface ParsedDatabase {
  db: PaintingGuideDatabase;
  /** Entries too damaged to read as a guide. */
  skipped: number;
}

const UNKNOWN_DATE = new Date(0).toISOString();

function isObject(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fields(value: unknown): Fields {
  return isObject(value) ? value : {};
}

function objects(value: unknown): Array<Fields> {
  return Array.isArray(value) ? value.filter(isObject) : [];
}

function text(value: unknown): string | undefined {
  if (typeof value === 'number') {return String(value);}
  return typeof value === 'string' && value.trim() ? value : undefined;
}

function textList(value: unknown): Array<string> {
  return Array.isArray(value)
    ? value.map(text).filter((item) => item !== undefined)
    : [];
}

function amount(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : undefined;
}

function date(value: unknown): string | undefined {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value))
    ? value
    : undefined;
}

function webLink(value: unknown): string | undefined {
  const link = text(value)?.trim();
  return link && /^https?:\/\//i.test(link) ? link : undefined;
}

function oneOf<T extends string>(
  options: ReadonlyArray<T>,
  value: unknown,
  fallback: T
): T {
  return options.find((option) => option === value) ?? fallback;
}

/** Reads one guide, filling gaps with defaults. Null if there is nothing guide-like to keep. */
export function parseGuide(raw: unknown): PaintingGuide | null {
  if (!isObject(raw)) {return null;}
  const paints = objects(raw.paints);
  const steps = objects(raw.steps);
  if (!text(raw.title) && paints.length === 0 && steps.length === 0) {return null;}

  const video = fields(raw.sourceVideo);
  const model = fields(raw.model);
  const faction = fields(raw.faction);
  const metadata = fields(raw.metadata);

  // sanitizeGuide supplies the defaults for ids and any optional text left empty here.
  return sanitizeGuide({
    id: text(raw.id) ?? '',
    title: text(raw.title) ?? 'Untitled Painting Guide',
    instructor: text(raw.instructor) ?? 'Unknown Instructor',
    sourceVideo: {
      driveFileId: text(video.driveFileId),
      fileName: text(video.fileName) ?? '',
      folderPath: text(video.folderPath),
      mimeType: text(video.mimeType),
      sizeBytes: amount(video.sizeBytes),
      webViewLink: webLink(video.webViewLink),
      durationLabel: text(video.durationLabel),
      analyzedAt: date(video.analyzedAt),
    },
    model: {
      name: text(model.name) ?? 'Unknown Model',
      unitType: text(model.unitType) ?? '',
      scale: text(model.scale) ?? '',
      gameSystem: text(model.gameSystem) ?? '',
    },
    faction: {
      name: text(faction.name) ?? 'Unassigned',
      subfaction: text(faction.subfaction),
      colorSchemeSummary: text(faction.colorSchemeSummary) ?? '',
    },
    metadata: {
      difficulty: oneOf(GUIDE_DIFFICULTIES, metadata.difficulty, 'Intermediate'),
      estimatedTimeMinutes: amount(metadata.estimatedTimeMinutes),
      primer: text(metadata.primer) ?? '',
      brushesAndTools: textList(metadata.brushesAndTools),
      techniques: textList(metadata.techniques),
      basingNotes: text(metadata.basingNotes),
      additionalNotes: text(metadata.additionalNotes),
    },
    paints: paints.map((paint) => ({
      id: text(paint.id) ?? '',
      name: text(paint.name) ?? 'Unnamed Paint',
      brand: text(paint.brand) ?? '',
      range: text(paint.range),
      finish: oneOf(PAINT_FINISHES, paint.finish, 'Matte'),
      hexColor: text(paint.hexColor) ?? '',
      areaApplied: text(paint.areaApplied) ?? '',
      alternatives: textList(paint.alternatives),
    })),
    steps: steps.map((step, idx) => ({
      stepNumber: idx + 1,
      section: text(step.section) ?? '',
      title: text(step.title) ?? `Step ${idx + 1}`,
      timestamp: text(step.timestamp),
      instruction: text(step.instruction) ?? '',
      paintsUsed: textList(step.paintsUsed),
      technique: text(step.technique),
      thinningRatio: text(step.thinningRatio),
      instructorTip: text(step.instructorTip),
    })),
    finishedImages: objects(raw.finishedImages).map((image) => ({
      id: text(image.id) ?? '',
      dataUrl: text(image.dataUrl) ?? '',
      caption: text(image.caption) ?? '',
      angle: text(image.angle),
      timestamp: text(image.timestamp),
      source: oneOf(FINISHED_IMAGE_SOURCES, image.source, 'uploaded'),
      driveFileId: text(image.driveFileId),
    })),
    tags: textList(raw.tags),
    createdAt: date(raw.createdAt) ?? date(raw.updatedAt) ?? UNKNOWN_DATE,
    // An undated guide must not win over a copy whose age is known.
    updatedAt: date(raw.updatedAt) ?? UNKNOWN_DATE,
  });
}

function parseCloudSync(raw: unknown): CloudSyncState | undefined {
  if (!isObject(raw)) {return undefined;}
  const state: CloudSyncState = { records: {}, deletions: {} };
  for (const [id, value] of Object.entries(fields(raw.records))) {
    const { localUpdatedAt, remoteUpdatedAt } = fields(value);
    if (typeof localUpdatedAt === 'string' && typeof remoteUpdatedAt === 'string') {
      state.records[id] = { localUpdatedAt, remoteUpdatedAt };
    }
  }
  for (const [id, status] of Object.entries(fields(raw.deletions))) {
    if (status === 'pending' || status === 'done') {state.deletions[id] = status;}
  }
  return state;
}

/** Reads a whole library. Null if the data is not a guide library at all. */
export function parseDatabase(raw: unknown): ParsedDatabase | null {
  if (!isObject(raw) || !Array.isArray(raw.guides)) {return null;}
  const guides = raw.guides.map(parseGuide).filter((guide) => guide !== null);
  return {
    db: {
      schemaVersion: text(raw.schemaVersion) ?? DATABASE_SCHEMA_VERSION,
      updatedAt: date(raw.updatedAt) ?? UNKNOWN_DATE,
      driveSyncFileId: text(raw.driveSyncFileId),
      cloudSync: parseCloudSync(raw.cloudSync),
      guides,
    },
    skipped: raw.guides.length - guides.length,
  };
}

/** Reads a library backup, with an error worth showing the user if it is unusable. */
export function parseDatabaseJson(json: string): ParsedDatabase {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new Error('This file is not valid JSON, so it could not be read.');
  }
  const parsed = parseDatabase(raw);
  if (!parsed) {
    throw new Error('This file is not a Brushwork Codex guide library.');
  }
  if (parsed.db.guides.length === 0 && parsed.skipped > 0) {
    throw new Error('None of the guides in this file could be read.');
  }
  return parsed;
}
