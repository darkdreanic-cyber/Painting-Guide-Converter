// A photo for every step. The frames are stored together in "sheets" (a grid of four
// pictures in a single image), because a guide keeps a limited number of images in the
// cloud and each may only be so large. Four to a sheet is what leaves each picture sharp. A sheet is an ordinary guide image whose caption says how it
// is laid out; nothing new is stored. Shared by the server and the browser.
import type { FinishedModelImage, GuideStep, PaintingGuide } from '../types/paintingGuide.ts';
import { generateId, parseTimestampToSeconds } from './guideDb.ts';

/** Raw step frames are working material ("alt_"), dropped wherever stand-in frames are. */
const STEP_FRAME_PREFIX = 'alt_step';
const SHEET_PREFIX = 'stepsheet';
const SHEET_MARK = 'Step photos';
/** How wide each step frame is captured and kept. */
export const STEP_FRAME_WIDTH = 640;
/**
 * Four to a sheet: 1,280 pixels across, which fits in one stored image without being
 * squeezed. (Sheets were once nine pictures of 480, which had to be shrunk to fit and
 * looked it. Those sheets still read: a sheet says how it is laid out.)
 */
export const FRAMES_PER_SHEET = 4;
const SHEET_COLUMNS = 2;
/** The most sheets a guide keeps. */
export const MAX_STEP_SHEETS = 15;
/**
 * A photo for every step of the longest guide the cloud keeps (sixty steps). A guide
 * with more steps than this gets photos for an even spread of them.
 */
export const MAX_STEP_PHOTOS = FRAMES_PER_SHEET * MAX_STEP_SHEETS;

export interface StepMoment {
  /** The step's own timestamp, as written in the guide: what ties a photo to its step. */
  timestamp: string;
  /** When to take the picture. */
  seconds: number;
}

/** How far through a step to take its picture when nobody has said: past the mixing, before the next paint is picked up. */
const PART_WAY = 0.65;
/** A step's result may still be on screen a little after the next step is said to begin. */
const AFTER_NEXT_SECONDS = 8;
/**
 * The longest the last step is taken to run when nobody has said where to photograph it.
 * After it the video goes on to the finished model, the sign-off and the end card, and
 * part-way to the end of all that is no longer the step.
 */
const LAST_STEP_SECONDS = 90;

/**
 * When to photograph each step. The moment the guide's author picked out, if it gave
 * one that falls within the step: it has seen the video, and tutorials cut to the
 * palette between steps. Otherwise part-way through the step, which is past the paint
 * being mixed and before the next one is picked up.
 */
export function stepPhotoMoments(steps: unknown, duration: number | null): Array<StepMoment> {
  if (!Array.isArray(steps)) {return [];}
  const timed: Array<{ timestamp: string; start: number; chosen: number | null }> = [];
  for (const step of steps as Array<(Partial<GuideStep> & { photoTimestamp?: unknown }) | null>) {
    const timestamp = typeof step?.timestamp === 'string' ? step.timestamp.trim() : '';
    const start = parseTimestampToSeconds(timestamp);
    if (start === null || (duration !== null && start >= duration)) {continue;}
    if (timed.some((t) => t.timestamp === timestamp)) {continue;}
    const chosen = typeof step?.photoTimestamp === 'string' ? parseTimestampToSeconds(step.photoTimestamp) : null;
    timed.push({ timestamp, start, chosen });
  }
  const end = duration === null ? null : Math.max(0, duration - 1);
  const moments = timed.map(({ timestamp, start, chosen }, i): StepMoment => {
    // The step that begins soonest after this one, wherever it is written: a guide's steps
    // are grouped by area, and so not always in the order they were filmed.
    const later = timed.flatMap((t) => (t.start > start ? [t.start] : []));
    const next = later.length > 0 ? Math.min(...later) : undefined;
    // The last step runs to the end of the video, or about half a minute where that is not known.
    const until = next ?? end ?? start + 30;
    const withinStep = chosen !== null && chosen >= start && chosen <= until + (next === undefined ? 0 : AFTER_NEXT_SECONDS);
    const span = next === undefined ? Math.min(until - start, LAST_STEP_SECONDS) : until - start;
    const wanted = withinStep ? chosen : Math.max(start + 1, start + span * PART_WAY);
    return { timestamp, seconds: Math.round((end === null ? wanted : Math.min(wanted, end)) * 10) / 10 };
  });
  if (moments.length <= MAX_STEP_PHOTOS) {return moments;}
  // Too many to keep: an even spread, always with the first and the last.
  return Array.from({ length: MAX_STEP_PHOTOS }, (_, i) =>
    moments[Math.round((i * (moments.length - 1)) / (MAX_STEP_PHOTOS - 1))]
  );
}

/** A frame for one step, as captured. Photo clean-up gathers these into sheets. */
export function stepFrameImage(timestamp: string, dataUrl: string): FinishedModelImage {
  return {
    id: generateId(STEP_FRAME_PREFIX),
    dataUrl,
    caption: 'Step frame',
    angle: 'Step',
    timestamp,
    source: 'video-frame',
  };
}

export function isStepFrame(image: FinishedModelImage): boolean {
  return image.id.startsWith(`${STEP_FRAME_PREFIX}_`);
}

export interface SheetLayout {
  columns: number;
  /** One cell's size in the sheet, for its shape. */
  cellWidth: number;
  cellHeight: number;
  /** The step each cell belongs to, row by row. */
  timestamps: Array<string>;
}

/** A sheet of step photos, as a guide image. */
export function stepSheetImage(dataUrl: string, layout: SheetLayout): FinishedModelImage {
  return {
    id: generateId(SHEET_PREFIX),
    dataUrl,
    caption: `${SHEET_MARK}|${layout.columns}|${layout.cellWidth}x${layout.cellHeight}|${layout.timestamps.join(',')}`,
    angle: SHEET_MARK,
    source: 'video-frame',
  };
}

/** How a sheet is laid out, or null if this image is not one. */
export function readStepSheet(image: FinishedModelImage): SheetLayout | null {
  const [mark, columns, size, timestamps] = image.caption.split('|');
  const cell = /^(\d+)x(\d+)$/.exec(size ?? '');
  if (mark !== SHEET_MARK || !cell || !timestamps || !(Number(columns) >= 1)) {return null;}
  return {
    columns: Number(columns),
    cellWidth: Number(cell[1]),
    cellHeight: Number(cell[2]),
    timestamps: timestamps.split(','),
  };
}

export function isStepSheet(image: FinishedModelImage): boolean {
  return readStepSheet(image) !== null;
}

/** How to lay `count` frames out in one sheet. */
export function sheetGrid(count: number): { columns: number; rows: number } {
  const columns = Math.min(SHEET_COLUMNS, Math.max(1, count));
  return { columns, rows: Math.max(1, Math.ceil(count / columns)) };
}

/** A guide's photos of the finished model: everything but the step sheets. */
export function finishedPhotos(guide: Pick<PaintingGuide, 'finishedImages'>): Array<FinishedModelImage> {
  return (guide.finishedImages || []).filter((image) => !isStepSheet(image) && !isStepFrame(image));
}

export interface StepPhoto {
  image: FinishedModelImage;
  columns: number;
  rows: number;
  column: number;
  row: number;
  cellWidth: number;
  cellHeight: number;
}

/** Where a step's photo is: which sheet, and which cell of it. Null when it has none. */
export function findStepPhoto(
  guide: Pick<PaintingGuide, 'finishedImages'>,
  step: Pick<GuideStep, 'timestamp'>
): StepPhoto | null {
  const timestamp = step.timestamp?.trim();
  if (!timestamp) {return null;}
  for (const image of guide.finishedImages || []) {
    const layout = readStepSheet(image);
    const index = layout ? layout.timestamps.indexOf(timestamp) : -1;
    if (layout && index !== -1) {
      return {
        image,
        columns: layout.columns,
        rows: Math.ceil(layout.timestamps.length / layout.columns),
        column: index % layout.columns,
        row: Math.floor(index / layout.columns),
        cellWidth: layout.cellWidth,
        cellHeight: layout.cellHeight,
      };
    }
  }
  return null;
}
