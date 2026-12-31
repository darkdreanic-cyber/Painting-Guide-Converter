import {
  FINISHED_IMAGE_SOURCES,
  GUIDE_DIFFICULTIES,
  PAINT_FINISHES,
} from '../types/paintingGuide';
import type { PaintingGuide } from '../types/paintingGuide';
import { generateId, sanitizeGuide } from '../utils/guideDb';

/** Anything JSON can hold. Nothing more is assumed about data from outside. */
export type JsonValue =
  | string
  | number
  | boolean
  | null
  | Array<JsonValue>
  | { [key: string]: JsonValue | undefined };

interface Raw {
  [key: string]: JsonValue | undefined;
}

const isRaw = (v: unknown): v is Raw =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const obj = (v: unknown): Raw =>
  isRaw(v) ? v : {};
const objs = (v: unknown): Array<Raw> =>
  Array.isArray(v) ? v.filter(isRaw) : [];
const str = (v: unknown): string =>
  typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '';
const opt = (v: unknown): string | undefined => str(v) || undefined;
const strs = (v: unknown): Array<string> => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);
const num = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined;
const oneOf = <T extends string>(allowed: ReadonlyArray<T>, v: unknown, fallback: T): T =>
  allowed.find((option) => option === v) ?? fallback;

/** Shown as a link, so anything but a web address (e.g. "javascript:") is dropped. */
const webLink = (v: unknown): string | undefined =>
  /^https?:\/\//i.test(str(v).trim()) ? str(v).trim() : undefined;

/** A valid ISO time no later than now, so a wrong clock cannot win every conflict forever. */
function time(v: unknown): string | undefined {
  const ms = typeof v === 'string' ? Date.parse(v) : Number.NaN;
  return Number.isNaN(ms) ? undefined : new Date(Math.min(ms, Date.now())).toISOString();
}

/** Ids the cloud accepts. */
export function safeId(id: string): string {
  return id.trim().replaceAll(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

/**
 * A photo is kept in the guide as its own data, never as an address to fetch. A guide
 * from a backup or a share could otherwise name an address of its sender's choosing,
 * and showing the photo would call it. Anything that could be an address elsewhere is
 * blanked, and a photo with no picture is then left out of the guide.
 */
const ELSEWHERE = /^\s*(?:(?:[a-z][a-z0-9+.-]*:)?[/\\]{2}|(?:https?|ftp|wss?|file|blob|javascript|vbscript):)/i;
const pictureData = (value: string): string => (!/^data:/i.test(value) && ELSEWHERE.test(value) ? '' : value);

/** Turns anything read from outside into a complete guide, or null if it isn't one. */
export function cleanGuide(input: unknown): PaintingGuide | null {
  const raw = obj(input);
  const hasContent = objs(raw.paints).length > 0 || objs(raw.steps).length > 0;
  const title = str(raw.title).trim() || (hasContent ? 'Untitled Painting Guide' : '');
  if (!title) {return null;}

  const video = obj(raw.sourceVideo);
  const model = obj(raw.model);
  const faction = obj(raw.faction);
  const meta = obj(raw.metadata);
  const progress = isRaw(raw.progress) ? raw.progress : undefined;
  const stepsDone = num(progress?.stepNumber);
  const createdAt = time(raw.createdAt);
  // An undated guide counts as very old, so it never replaces a dated one.
  const updatedAt = time(raw.updatedAt) || createdAt || new Date(0).toISOString();

  return sanitizeGuide({
    id: safeId(str(raw.id)) || generateId('guide'),
    title,
    instructor: str(raw.instructor).trim() || 'Unknown Instructor',
    sourceVideo: {
      driveFileId: opt(video.driveFileId),
      fileName: str(video.fileName),
      folderPath: opt(video.folderPath),
      mimeType: opt(video.mimeType),
      sizeBytes: num(video.sizeBytes),
      webViewLink: webLink(video.webViewLink),
      durationLabel: opt(video.durationLabel),
      analyzedAt: opt(video.analyzedAt),
    },
    model: {
      name: str(model.name).trim() || 'Unknown Model',
      unitType: str(model.unitType),
      scale: str(model.scale),
      gameSystem: str(model.gameSystem),
    },
    faction: {
      name: str(faction.name).trim() || 'Unassigned',
      subfaction: opt(faction.subfaction),
      colorSchemeSummary: str(faction.colorSchemeSummary),
    },
    metadata: {
      difficulty: oneOf(GUIDE_DIFFICULTIES, meta.difficulty, 'Intermediate'),
      estimatedTimeMinutes: num(meta.estimatedTimeMinutes),
      primer: str(meta.primer),
      brushesAndTools: strs(meta.brushesAndTools),
      techniques: strs(meta.techniques),
      basingNotes: opt(meta.basingNotes),
      additionalNotes: opt(meta.additionalNotes),
    },
    paints: objs(raw.paints).map((p) => ({
      id: str(p.id),
      name: str(p.name).trim() || 'Unspecified Paint',
      brand: str(p.brand),
      range: opt(p.range),
      finish: oneOf(PAINT_FINISHES, p.finish, 'Matte'),
      hexColor: str(p.hexColor),
      areaApplied: str(p.areaApplied),
      alternatives: strs(p.alternatives),
    })),
    steps: objs(raw.steps).map((s, idx) => ({
      stepNumber: idx + 1,
      section: str(s.section),
      title: str(s.title).trim() || `Step ${idx + 1}`,
      timestamp: opt(s.timestamp),
      instruction: str(s.instruction),
      paintsUsed: strs(s.paintsUsed),
      technique: opt(s.technique),
      thinningRatio: opt(s.thinningRatio),
      instructorTip: opt(s.instructorTip),
    })),
    finishedImages: objs(raw.finishedImages).map((img) => ({
      id: safeId(str(img.id)),
      dataUrl: pictureData(str(img.dataUrl)),
      caption: str(img.caption),
      angle: opt(img.angle),
      timestamp: opt(img.timestamp),
      source: oneOf(FINISHED_IMAGE_SOURCES, img.source, 'uploaded'),
      driveFileId: opt(img.driveFileId),
    })),
    tags: strs(raw.tags),
    progress:
      stepsDone === undefined
        ? undefined
        : { stepNumber: stepsDone, at: time(progress?.at) || updatedAt },
    collections: strs(raw.collections),
    createdAt: createdAt || updatedAt,
    updatedAt,
  });
}
