import type { PaintingGuide } from '../types/paintingGuide';
import { sanitizeGuide } from '../utils/guideDb';
import { safeId } from './cleanGuide';
import type { JsonValue } from './cleanGuide';

// These mirror the limits in firestore.rules, which cannot import them.
const MAX_PAINTS = 50;
const MAX_STEPS = 60;
/** Each photo is a document of its own in the cloud; the rules number them up to 100. Up to six finished photos, fifteen sheets of step photos, and room to add your own. */
const MAX_PHOTOS = 30;
export const MAX_PHOTO_CHARS = 450_000;

export interface CloudForm {
  /** The guide cut down to what the cloud accepts. */
  guide: PaintingGuide;
  /** What was left out, in words, e.g. ["5 paints", "1 photo"]. Empty when everything fits. */
  missing: Array<string>;
}

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

/**
 * @param shrunkPhotos smaller versions, by photo id, of photos the cloud would refuse.
 */
export function toCloudForm(
  full: PaintingGuide,
  shrunkPhotos: ReadonlyMap<string, string> = new Map()
): CloudForm {
  let shortened = 0;
  const clip = (value: string, max: number): string => {
    if (value.length <= max) {return value;}
    shortened += 1;
    return value.slice(0, max).trimEnd();
  };
  const clipOpt = (value: string | undefined, max: number) =>
    value === undefined ? undefined : clip(value, max);
  const clipAll = (values: Array<string>, maxItems: number, maxLen: number): Array<string> => {
    shortened += Math.max(0, values.length - maxItems);
    return values.slice(0, maxItems).map((v) => clip(v, maxLen));
  };

  const photos = full.finishedImages
    .map((img) => ({ ...img, dataUrl: shrunkPhotos.get(img.id) ?? img.dataUrl }))
    .filter((img) => img.dataUrl.length <= MAX_PHOTO_CHARS)
    .slice(0, MAX_PHOTOS);
  const minutes = full.metadata.estimatedTimeMinutes;

  const guide = sanitizeGuide({
    ...full,
    title: clip(full.title, 200),
    instructor: clip(full.instructor, 120),
    sourceVideo: {
      driveFileId: clipOpt(full.sourceVideo.driveFileId, 128),
      fileName: clip(full.sourceVideo.fileName, 240),
      folderPath: clipOpt(full.sourceVideo.folderPath, 300),
      mimeType: clipOpt(full.sourceVideo.mimeType, 100),
      sizeBytes:
        full.sourceVideo.sizeBytes === undefined
          ? undefined
          : Math.floor(full.sourceVideo.sizeBytes),
      webViewLink: clipOpt(full.sourceVideo.webViewLink, 500),
      durationLabel: clipOpt(full.sourceVideo.durationLabel, 40),
      analyzedAt: clipOpt(full.sourceVideo.analyzedAt, 60),
    },
    model: {
      name: clip(full.model.name, 160),
      unitType: clip(full.model.unitType, 80),
      scale: clip(full.model.scale, 40),
      gameSystem: clip(full.model.gameSystem, 120),
    },
    faction: {
      name: clip(full.faction.name, 120),
      subfaction: clipOpt(full.faction.subfaction, 120),
      colorSchemeSummary: clip(full.faction.colorSchemeSummary, 400),
    },
    metadata: {
      difficulty: full.metadata.difficulty,
      estimatedTimeMinutes:
        minutes === undefined ? undefined : Math.min(10_000, Math.floor(minutes)),
      primer: clip(full.metadata.primer, 240),
      brushesAndTools: clipAll(full.metadata.brushesAndTools, 30, 120),
      techniques: clipAll(full.metadata.techniques, 30, 120),
      basingNotes: clipOpt(full.metadata.basingNotes, 1000),
      additionalNotes: clipOpt(full.metadata.additionalNotes, 2000),
    },
    paints: full.paints.slice(0, MAX_PAINTS).map((p) => ({
      id: safeId(p.id),
      name: clip(p.name, 120),
      brand: clip(p.brand, 80),
      range: clipOpt(p.range, 80),
      finish: p.finish,
      hexColor: p.hexColor,
      areaApplied: clip(p.areaApplied, 160),
      alternatives: clipAll(p.alternatives || [], 10, 100),
    })),
    steps: full.steps.slice(0, MAX_STEPS).map((s) => ({
      stepNumber: s.stepNumber,
      section: clip(s.section, 80),
      title: clip(s.title, 160),
      timestamp: clipOpt(s.timestamp, 20),
      instruction: clip(s.instruction, 1500),
      paintsUsed: clipAll(s.paintsUsed, 20, 100),
      technique: clipOpt(s.technique, 100),
      thinningRatio: clipOpt(s.thinningRatio, 80),
      instructorTip: clipOpt(s.instructorTip, 500),
    })),
    finishedImages: photos.map((img) => ({
      id: safeId(img.id),
      dataUrl: img.dataUrl,
      caption: clip(img.caption, 200),
      angle: clipOpt(img.angle, 60),
      timestamp: clipOpt(img.timestamp, 20),
      source: img.source,
      driveFileId: clipOpt(img.driveFileId, 128),
    })),
    tags: clipAll(full.tags, 20, 80),
    collections: clipAll(full.collections || [], 20, 80),
  });

  const missing: Array<string> = [];
  const lost = (all: Array<unknown>, kept: Array<unknown>, noun: string) => {
    if (all.length > kept.length) {missing.push(count(all.length - kept.length, noun));}
  };
  lost(full.paints, guide.paints, 'paint');
  lost(full.steps, guide.steps, 'step');
  lost(full.finishedImages, photos, 'photo');
  if (shortened > 0) {missing.push(count(shortened, 'longer detail'));}
  return { guide, missing };
}

/** JSON with sorted keys, so two copies compare equal however they were stored. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v: JsonValue) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v
  );
}

const contentOf = (guide: PaintingGuide) =>
  canonical({ ...guide, createdAt: '', updatedAt: '' });

/** Whether two guides say the same thing, whenever they were edited. */
export function sameContent(a: PaintingGuide, b: PaintingGuide): boolean {
  return contentOf(a) === contentOf(b);
}

/**
 * The cloud's version of a guide, plus whatever this device has that the cloud's copy
 * lacks, so an edit made elsewhere never costs this device its paints, steps or photos.
 *
 * Every photo held here is kept. A photo this device had sent and the cloud's copy no
 * longer listed used to be dropped as "deleted elsewhere"; but the cloud's copy also lacks
 * photos when it was written by a device that never had them, or when the cloud refused
 * them part-way, and then the drop destroyed the only copies. A photo is the one thing
 * that exists nowhere else, and a removal cannot yet be told from an absence, so it stays.
 */
export function withLocalExtras(
  cloud: PaintingGuide,
  local: PaintingGuide
): PaintingGuide {
  const inCloud = new Set(cloud.finishedImages.map((img) => img.id));
  const originals = new Map(local.finishedImages.map((img) => [safeId(img.id), img.dataUrl]));
  return sanitizeGuide({
    ...cloud,
    paints: [...cloud.paints, ...local.paints.slice(MAX_PAINTS)],
    steps: [...cloud.steps, ...local.steps.slice(MAX_STEPS)],
    finishedImages: [
      // A photo never changes after it is added, so the local original is at least as good.
      ...cloud.finishedImages.map((img) => ({
        ...img,
        dataUrl: originals.get(img.id) ?? img.dataUrl,
      })),
      ...local.finishedImages.filter((img) => !inCloud.has(safeId(img.id))),
    ],
  });
}
