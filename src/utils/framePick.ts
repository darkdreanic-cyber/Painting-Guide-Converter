// Putting a frame the user picked out of the video into a guide: as a photo of the
// finished model, or as one step's photo, which lives in a cell of a sheet.
import type { FinishedModelImage } from '../types/paintingGuide.ts';
import { generateId } from './guideDb.ts';
import { FRAMES_PER_SHEET, MAX_STEP_SHEETS, readStepSheet, sheetGrid, STEP_FRAME_WIDTH, stepSheetImage } from './stepPhotos.ts';
import type { Taken } from './stepPhotos.ts';

/** A photo must fit in the cloud library's document. */
const MAX_PHOTO_CHARS = 430_000;

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Where cell `index` is in a sheet of `count` cells that is `width` by `height` pixels. */
export function cellRect(index: number, count: number, columns: number, width: number, height: number): Rect {
  const rows = Math.max(1, Math.ceil(count / columns));
  const cellWidth = width / columns;
  const cellHeight = height / rows;
  return { x: (index % columns) * cellWidth, y: Math.floor(index / columns) * cellHeight, width: cellWidth, height: cellHeight };
}

/** The largest part of a picture, centred, with the shape of the place it is going. */
export function coverCrop(sourceWidth: number, sourceHeight: number, targetWidth: number, targetHeight: number): Rect {
  const shape = targetWidth / targetHeight;
  const width = Math.min(sourceWidth, sourceHeight * shape);
  const height = width / shape;
  return { x: (sourceWidth - width) / 2, y: (sourceHeight - height) / 2, width, height };
}

/** "2:05" for a moment in a video; "1:02:05" past the hour. */
export function clockLabel(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(whole / 60);
  const tail = String(whole % 60).padStart(2, '0');
  return minutes >= 60 ? `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${tail}` : `${minutes}:${tail}`;
}

/** Where a step's photo will go, which decides what can be done for it. */
export type StepPhotoPlace = 'replace' | 'add' | 'full';

/** Whether the step has a photo to replace, has room for one, or the guide holds all it can. */
export function stepPhotoPlace(images: Array<FinishedModelImage>, timestamp: string): StepPhotoPlace {
  const sheets = images.flatMap((image) => readStepSheet(image) ?? []);
  if (sheets.some((sheet) => sheet.timestamps.includes(timestamp))) {return 'replace';}
  return sheets.some((sheet) => sheet.timestamps.length < FRAMES_PER_SHEET) || sheets.length < MAX_STEP_SHEETS ? 'add' : 'full';
}

/** Something that can be drawn, with its size in its own pixels. */
export interface Picture {
  source: CanvasImageSource;
  width: number;
  height: number;
}

/** The frame a video is showing. */
export const frameOf = (video: HTMLVideoElement): Picture => ({ source: video, width: video.videoWidth, height: video.videoHeight });

function blankCanvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (!ctx) {throw new Error('This browser could not draw the picture.');}
  return { canvas, ctx };
}

/** A JPEG small enough to keep: quality comes down first, then the size. */
function encodeToFit(canvas: HTMLCanvasElement): string {
  let current = canvas;
  for (let round = 0; round < 5; round += 1) {
    for (const quality of [0.88, 0.82, 0.76, 0.7]) {
      const dataUrl = current.toDataURL('image/jpeg', quality);
      if (dataUrl.length <= MAX_PHOTO_CHARS) {return dataUrl;}
    }
    const smaller = blankCanvas(current.width * 0.85, current.height * 0.85);
    smaller.ctx.drawImage(current, 0, 0, smaller.canvas.width, smaller.canvas.height);
    current = smaller.canvas;
  }
  return current.toDataURL('image/jpeg', 0.65);
}

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('A photo in this guide could not be opened.'));
    img.src = dataUrl;
  });
}

/** Draws `picture` so that it fills `place`, cropped evenly where the shapes differ. */
function drawInto(ctx: CanvasRenderingContext2D, picture: Picture, place: Rect): void {
  const crop = coverCrop(picture.width, picture.height, place.width, place.height);
  ctx.drawImage(picture.source, crop.x, crop.y, crop.width, crop.height, place.x, place.y, place.width, place.height);
}

/** The frame the video is showing, as a photo of the finished model. */
export function finishedPhotoFromFrame(video: HTMLVideoElement): FinishedModelImage {
  const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight, 1));
  const { canvas, ctx } = blankCanvas(video.videoWidth * scale, video.videoHeight * scale);
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return {
    id: generateId('frame'),
    dataUrl: encodeToFit(canvas),
    caption: 'Picked from the video',
    angle: 'Showcase',
    timestamp: clockLabel(video.currentTime),
    source: 'video-frame',
  };
}

/**
 * The guide's images with `picture` as the photo for the step at `timestamp`: in place
 * of the one it has, or added to a sheet with room, or on a new sheet. Null when the
 * guide already keeps as many step photos as it can.
 */
export async function withStepPhoto(
  images: Array<FinishedModelImage>,
  timestamp: string,
  picture: Picture,
  /** The moment the picture was taken from and who chose it, kept with the photo. */
  taken?: Taken
): Promise<Array<FinishedModelImage> | null> {
  const place = stepPhotoPlace(images, timestamp);
  if (place === 'full') {return null;}

  if (place === 'replace') {
    return Promise.all(
      images.map(async (image) => {
        const layout = readStepSheet(image);
        const index = layout ? layout.timestamps.indexOf(timestamp) : -1;
        if (!layout || index === -1) {return image;}
        // A sheet may have been stored smaller than it was drawn: its cells are found by share, not by size.
        const sheet = await loadImage(image.dataUrl);
        const { canvas, ctx } = blankCanvas(sheet.naturalWidth, sheet.naturalHeight);
        ctx.drawImage(sheet, 0, 0);
        drawInto(ctx, picture, cellRect(index, layout.timestamps.length, layout.columns, canvas.width, canvas.height));
        // The cell now shows another moment: what the sheet says of it changes with it.
        const cells = layout.timestamps.map((_, i) => (i === index ? (taken ?? null) : (layout.taken?.[i] ?? null)));
        return { ...stepSheetImage(encodeToFit(canvas), { ...layout, taken: cells }), id: image.id };
      })
    );
  }

  const roomy = images
    .filter((image) => {
      const layout = readStepSheet(image);
      return layout !== null && layout.timestamps.length < FRAMES_PER_SHEET;
    })
    .at(-1);
  if (!roomy) {
    // No sheet yet, or every one is full: a sheet of its own.
    const cellWidth = Math.min(STEP_FRAME_WIDTH, picture.width);
    const cellHeight = Math.max(1, Math.round((cellWidth * picture.height) / Math.max(1, picture.width)));
    const { canvas, ctx } = blankCanvas(cellWidth, cellHeight);
    drawInto(ctx, picture, { x: 0, y: 0, width: cellWidth, height: cellHeight });
    return [...images, stepSheetImage(encodeToFit(canvas), { columns: 1, cellWidth, cellHeight, timestamps: [timestamp], taken: [taken ?? null] })];
  }

  // The sheet is laid out again with one more cell: its grid may gain a column or a row.
  const layout = readStepSheet(roomy);
  if (!layout) {return null;}
  const sheet = await loadImage(roomy.dataUrl);
  const timestamps = [...layout.timestamps, timestamp];
  const { columns, rows } = sheetGrid(timestamps.length);
  const { canvas, ctx } = blankCanvas(columns * layout.cellWidth, rows * layout.cellHeight);
  layout.timestamps.forEach((_, i) => {
    const from = cellRect(i, layout.timestamps.length, layout.columns, sheet.naturalWidth, sheet.naturalHeight);
    const to = cellRect(i, timestamps.length, columns, canvas.width, canvas.height);
    ctx.drawImage(sheet, from.x, from.y, from.width, from.height, to.x, to.y, to.width, to.height);
  });
  drawInto(ctx, picture, cellRect(timestamps.length - 1, timestamps.length, columns, canvas.width, canvas.height));
  const relaid = stepSheetImage(encodeToFit(canvas), { columns, cellWidth: layout.cellWidth, cellHeight: layout.cellHeight, timestamps, taken: [...layout.timestamps.map((_, i) => layout.taken?.[i] ?? null), taken ?? null] });
  return images.map((image) => (image === roomy ? { ...relaid, id: roomy.id } : image));
}

/** A picture for a step, with the moment it was taken from. */
export interface StepPicture {
  timestamp: string;
  picture: Picture;
  taken?: Taken;
}

/** A picture from a data: address, as something that can be drawn. */
export async function pictureFrom(dataUrl: string): Promise<Picture> {
  const img = await loadImage(dataUrl);
  return { source: img, width: img.naturalWidth, height: img.naturalHeight };
}

/**
 * The guide's images with many step photos put in at once. Put in one at a time, each
 * photo added made its whole sheet be drawn and saved again, and a sheet of four was a
 * copy of a copy of a copy. Here a sheet that gains or changes photos is drawn once, and
 * new photos go on new sheets of four, each drawn once; sheets that do not change are not
 * touched at all. Photos for which there is no room are left out: `left` says how many.
 */
export async function withStepPhotos(images: Array<FinishedModelImage>, pictures: Array<StepPicture>): Promise<{ images: Array<FinishedModelImage>; left: number }> {
  const byTime = new Map(pictures.map((each) => [each.timestamp, each]));
  // A step that has a photo keeps its place: its cell is drawn over, once for the whole sheet.
  let next = await Promise.all(
    images.map(async (image) => {
      const layout = readStepSheet(image);
      const changing = layout ? layout.timestamps.flatMap((timestamp, index) => (byTime.has(timestamp) ? [{ timestamp, index }] : [])) : [];
      if (!layout || changing.length === 0) {return image;}
      const sheet = await loadImage(image.dataUrl);
      const { canvas, ctx } = blankCanvas(sheet.naturalWidth, sheet.naturalHeight);
      ctx.drawImage(sheet, 0, 0);
      const cells = layout.timestamps.map((_, i) => layout.taken?.[i] ?? null);
      for (const { timestamp, index } of changing) {
        const each = byTime.get(timestamp);
        if (!each) {continue;}
        drawInto(ctx, each.picture, cellRect(index, layout.timestamps.length, layout.columns, canvas.width, canvas.height));
        cells[index] = each.taken ?? null;
        byTime.delete(timestamp);
      }
      return { ...stepSheetImage(encodeToFit(canvas), { ...layout, taken: cells }), id: image.id };
    })
  );
  // The rest are new: on sheets of their own, four to a sheet, while the guide has room for sheets.
  const fresh = [...byTime.values()];
  const room = Math.max(0, MAX_STEP_SHEETS - next.filter((image) => readStepSheet(image) !== null).length);
  const onNewSheets = fresh.slice(0, room * FRAMES_PER_SHEET);
  for (let start = 0; start < onNewSheets.length; start += FRAMES_PER_SHEET) {
    const cells = onNewSheets.slice(start, start + FRAMES_PER_SHEET);
    const [first] = cells;
    const cellWidth = Math.min(STEP_FRAME_WIDTH, first.picture.width);
    const cellHeight = Math.max(1, Math.round((cellWidth * first.picture.height) / Math.max(1, first.picture.width)));
    const { columns, rows } = sheetGrid(cells.length);
    const { canvas, ctx } = blankCanvas(columns * cellWidth, rows * cellHeight);
    cells.forEach((cell, i) => drawInto(ctx, cell.picture, cellRect(i, cells.length, columns, canvas.width, canvas.height)));
    next.push(stepSheetImage(encodeToFit(canvas), { columns, cellWidth, cellHeight, timestamps: cells.map((cell) => cell.timestamp), taken: cells.map((cell) => cell.taken ?? null) }));
  }
  // With every sheet the guide may keep in use, the last few go into sheets that have a gap.
  let left = 0;
  for (const each of fresh.slice(onNewSheets.length)) {
    const placed = await withStepPhoto(next, each.timestamp, each.picture, each.taken);
    if (placed) {next = placed;}
    else {left += 1;}
  }
  return { images: next, left };
}
