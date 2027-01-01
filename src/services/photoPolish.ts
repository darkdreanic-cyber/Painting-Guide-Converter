// Cleans up a guide's photos in the browser: crops each to the miniature, applies a
// gentle exposure fix, and optionally has AI paint over glare. Works the same for
// video stills and PDF pages, whichever way they were captured.
import type { FinishedModelImage, PaintingGuide } from '../types/paintingGuide';
import {
  blownFraction,
  cropRectFromBox,
  gentleLevels,
  GLARE_REPAIR_THRESHOLD,
  pickGuidePhotos,
  sharpen,
  toGray,
} from '../utils/photoQuality';
import type { ScoredPhoto } from '../utils/photoQuality';
import {
  getStoredGeminiModel,
  hasAnalysisServer,
} from './analysisMode';
import type { AnalysisCallbacks } from './geminiExtraction';
import { isAlternateImage, isSpareImage, promotedSpareId } from './guideExtraction';
import { madeBy } from '../utils/guideMaker';
import type { LocatedModel, PhotoInput } from './photoGemini';
import {
  FRAMES_PER_SHEET,
  isStepFrame,
  isStepSheet,
  sheetGrid,
  STEP_FRAME_WIDTH,
  stepFrameTaken,
  stepSheetImage,
} from '../utils/stepPhotos';

/** Longest side of a stored photo. */
const MAX_PHOTO_PIXELS = 1200;
/** A photo's data URL must fit in one cloud document, so it is encoded to stay under this. */
const MAX_PHOTO_CHARS = 430_000;
/** Longest side of the copy Gemini looks at to find the model. Boxes are relative, so small is fine. */
const LOCATE_PIXELS = 768;
/** Added to the caption of a photo an image model has changed, so it can always be told apart. */
export const AI_EDITED_MARK = '(AI-edited)';
const WHERE_TO_FIX_KEY = 'Check it under "Gemini API key" in the sidebar.';

export interface PolishOptions {
  /** Opt-in: let an image model paint over glare. Those photos get the AI-edited mark. */
  repairGlare: boolean;
  /**
   * Have the model on this computer find the miniature in each photo, and never Gemini:
   * for work the owner wants done at no cost to the key. Fails when there is no such model.
   */
  localOnly?: boolean;
}

export interface PolishResult {
  guide: PaintingGuide;
  /** What could not be done, in words for the user. */
  problem?: string;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('That photo could not be opened. It may be damaged, or not a picture.'));
    img.src = src;
  });
}

/**
 * Encodes the canvas as the best-looking JPEG that fits the cloud's size limit: quality
 * comes down first, and only then the picture's size.
 */
function encodeToFit(canvas: HTMLCanvasElement): string {
  let current = canvas;
  for (let round = 0; round < 4; round += 1) {
    for (const quality of [0.9, 0.84, 0.78, 0.72]) {
      const dataUrl = current.toDataURL('image/jpeg', quality);
      if (dataUrl.length <= MAX_PHOTO_CHARS) {return dataUrl;}
    }
    const smaller = draw(current, { x: 0, y: 0, width: current.width, height: current.height }, Math.max(current.width, current.height) * 0.85);
    if (!smaller) {break;}
    current = smaller.canvas;
  }
  return current.toDataURL('image/jpeg', 0.7);
}

function toPhotoInput(dataUrl: string): PhotoInput {
  const comma = dataUrl.indexOf(',');
  return {
    mimeType: /^data:([^;,]+)/.exec(dataUrl)?.[1] ?? 'image/jpeg',
    data: dataUrl.slice(comma + 1),
  };
}

function draw(
  source: CanvasImageSource,
  from: { x: number; y: number; width: number; height: number },
  maxPixels: number
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  const scale = Math.min(1, maxPixels / Math.max(from.width, from.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(from.width * scale));
  canvas.height = Math.max(1, Math.round(from.height * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {return null;}
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, from.x, from.y, from.width, from.height, 0, 0, canvas.width, canvas.height);
  return { canvas, ctx };
}


async function postJson<T>(url: string, body: object, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {throw new Error(data.error || `The photo could not be cleaned up (${res.status}). Try again.`);}
  return data;
}

async function findModels(
  photos: Array<PhotoInput>,
  subject: string,
  signal?: AbortSignal,
  localOnly = false
): Promise<Array<LocatedModel>> {
  if (await hasAnalysisServer()) {
    const reply = await postJson<{ located?: Array<LocatedModel> }>(
      '/api/locate-models',
      { photos, subject, ...(localOnly ? { localOnly: true } : null) },
      signal
    );
    return reply.located ?? [];
  }
  if (localOnly) {throw new Error('No local model is ready to look at the photos. Under Gemini models, “Check this computer” says what is missing.');}
  const { locateModels } = await import('./photoGemini');
  const { onEachBrowserKey } = await import('./browserKeys');
  return onEachBrowserKey((ai) => locateModels({
    ai,
    model: getStoredGeminiModel(),
    whereToFixKey: WHERE_TO_FIX_KEY,
    photos,
    subject,
    signal,
  }), signal);
}

async function paintOverGlare(photo: PhotoInput, signal?: AbortSignal): Promise<PhotoInput | null> {
  if (await hasAnalysisServer()) {
    const reply = await postJson<{ photo?: PhotoInput | null }>('/api/repair-glare', { photo }, signal);
    return reply.photo ?? null;
  }
  const { repairGlare } = await import('./photoGemini');
  const { onEachBrowserKey } = await import('./browserKeys');
  return onEachBrowserKey((ai) => repairGlare({ ai, whereToFixKey: WHERE_TO_FIX_KEY, photo, signal }), signal);
}

/**
 * Finishes a photo in place: stretches brightness when it is flat or dim, then restores
 * the edge definition lost in scaling. Returns the grey version afterwards.
 */
function finishPhoto(ctx: CanvasRenderingContext2D, width: number, height: number, wasScaledDown: boolean): Uint8Array {
  const pixels = ctx.getImageData(0, 0, width, height);
  const { data } = pixels;
  const levels = gentleLevels(toGray(data));
  if (levels) {
    for (let i = 0; i < data.length; i += 4) {
      // Uint8ClampedArray clamps to 0-255 by itself.
      data[i] = (data[i] - levels.low) * levels.gain;
      data[i + 1] = (data[i + 1] - levels.low) * levels.gain;
      data[i + 2] = (data[i + 2] - levels.low) * levels.gain;
    }
  }
  // A crop shown at its full size has nothing to recover, and sharpening would only add noise.
  if (wasScaledDown) {sharpen(data, width, height);}
  ctx.putImageData(pixels, 0, 0);
  return toGray(data);
}

/**
 * Gathers the step frames into sheets: grids of small pictures, nine to an image, so a
 * photo for every step costs the guide only one or two of the images it may keep.
 */
async function buildStepSheets(frames: Array<FinishedModelImage>): Promise<Array<FinishedModelImage>> {
  const loaded = (
    await Promise.all(
      frames.map(async (frame) => ({ frame, img: await loadImage(frame.dataUrl).catch(() => null) }))
    )
  ).flatMap(({ frame, img }) => (img && frame.timestamp ? [{ timestamp: frame.timestamp, img, taken: stepFrameTaken(frame) }] : []));
  if (loaded.length === 0) {return [];}
  // Every frame is from the same video, so the first one's shape is everyone's.
  const cellWidth = Math.min(STEP_FRAME_WIDTH, loaded[0].img.naturalWidth);
  const cellHeight = Math.max(1, Math.round((cellWidth * loaded[0].img.naturalHeight) / loaded[0].img.naturalWidth));
  const sheets: Array<FinishedModelImage> = [];
  for (let start = 0; start < loaded.length; start += FRAMES_PER_SHEET) {
    const cells = loaded.slice(start, start + FRAMES_PER_SHEET);
    const { columns, rows } = sheetGrid(cells.length);
    const canvas = document.createElement('canvas');
    canvas.width = columns * cellWidth;
    canvas.height = rows * cellHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {continue;}
    cells.forEach(({ img }, i) => {
      ctx.drawImage(img, (i % columns) * cellWidth, Math.floor(i / columns) * cellHeight, cellWidth, cellHeight);
    });
    // Whatever size it had to be encoded at, the cells keep their places and their shape.
    sheets.push(
      stepSheetImage(encodeToFit(canvas), {
        columns,
        cellWidth,
        cellHeight,
        timestamps: cells.map((cell) => cell.timestamp),
        taken: cells.map((cell) => cell.taken),
      })
    );
  }
  return sheets;
}

/** A photo and the stand-in frames that could replace it, best first. */
interface PhotoGroup {
  photo: FinishedModelImage;
  /** Indexes into the list of every picture, the photo itself first. */
  candidates: Array<number>;
  /** A safety-net frame, used only when the video's own moments gave too few photos. */
  spare: boolean;
}

/** Fewer good photos than this from the video's own moments, and the safety-net frames are considered. */
const ENOUGH_PHOTOS = 2;
/** How many photos of a model still being painted are kept when there is nothing better. */
const IN_PROGRESS_PHOTOS = 2;

export async function polishGuidePhotos(
  guide: PaintingGuide,
  options: PolishOptions,
  { onProgress, signal }: AnalysisCallbacks = {}
): Promise<PolishResult> {
  // Step frames take no part in what follows: they become sheets, added at the end.
  const stepSheets = await buildStepSheets(guide.finishedImages.filter(isStepFrame));
  // Stand-in frames are working material: whatever happens below, none are saved.
  const kept = guide.finishedImages.filter((img) => !isAlternateImage(img));
  const pictures = guide.finishedImages.filter(
    (img) => img.dataUrl.startsWith('data:image/') && !isStepFrame(img) && !isStepSheet(img)
  );
  const groups: Array<PhotoGroup> = [];
  pictures.forEach((picture, index) => {
    const last = groups.at(-1);
    if (isSpareImage(picture)) {
      groups.push({ photo: { ...picture, id: promotedSpareId(picture) }, candidates: [index], spare: true });
    } else if (isAlternateImage(picture) && last && !last.spare) {last.candidates.push(index);}
    else if (!isAlternateImage(picture)) {groups.push({ photo: picture, candidates: [index], spare: false });}
  });
  if (groups.length === 0) {return { guide: { ...guide, finishedImages: [...kept.filter((img) => !isStepSheet(img)), ...stepSheets] } };}
  const problems: Array<string> = [];

  const loaded = await Promise.all(
    pictures.map((picture) => loadImage(picture.dataUrl).catch(() => null))
  );

  onProgress?.('Finding the model in each photo...', 'photos');
  /** What Gemini said about each picture, or null where it was not asked or did not answer. */
  const located: Array<LocatedModel | null> = pictures.map(() => null);
  try {
    // Pictures that would not load are left out of the request.
    const asked = loaded.flatMap((img, index) => {
      const copy = img && draw(img, { x: 0, y: 0, width: img.naturalWidth, height: img.naturalHeight }, LOCATE_PIXELS);
      return copy ? [{ index, photo: toPhotoInput(copy.canvas.toDataURL('image/jpeg', 0.8)) }] : [];
    });
    const found = await findModels(
      asked.map((entry) => entry.photo),
      `${guide.model.name} (${guide.faction.name})`,
      signal,
      options.localOnly === true
    );
    asked.forEach((entry, i) => {
      // No answer for a photo is the same as not having asked: nothing is known about it.
      located[entry.index] = found[i] && !found[i].unanswered ? found[i] : null;
    });
  } catch (error) {
    if (signal?.aborted) {throw error;}
    problems.push(
      `Photos were not cropped: ${error instanceof Error ? error.message : 'the model could not be located.'}`
    );
  }

  // For each moment, the best clear frame: the named one, or a stand-in that scored higher.
  const leftOut = new Set<string>();
  type Choice = ScoredPhoto<{ group: PhotoGroup; index: number }>;
  const choices: Array<Choice> = [];
  const spareChoices: Array<Choice> = [];
  /** Clear views of a model that is not finished yet: better than no photo at all. */
  const inProgress: Array<Choice> = [];
  for (const group of groups) {
    const usable = group.candidates.filter((index) => loaded[index]);
    const clear = usable
      .filter((index) => located[index]?.usable)
      .sort((a, b) => (located[b]?.score ?? 0) - (located[a]?.score ?? 0));
    // Frames Gemini said nothing about: unknown, so kept as captured rather than thrown away.
    const unknown = usable.filter((index) => located[index] === null);
    // Only video frames are ever dropped: a PDF's page photo was put there by its author.
    const asCaptured = group.photo.source === 'video-frame' ? undefined : usable[0];
    const index = clear[0] ?? unknown[0] ?? asCaptured;
    if (index === undefined) {
      const nearly = usable
        .filter((i) => located[i]?.inProgressScore !== undefined)
        .sort((a, b) => (located[b]?.inProgressScore ?? 0) - (located[a]?.inProgressScore ?? 0));
      if (nearly.length > 0) {
        inProgress.push({ item: { group, index: nearly[0] }, score: located[nearly[0]]?.inProgressScore ?? 0, angle: located[nearly[0]]?.angle });
      }
      // Gemini looked, and every frame around this moment is covered, blurred, unfinished
      // or empty. No photo is better than a title card presented as the finished model.
      if (!group.spare && group.photo.source === 'video-frame') {leftOut.add(group.photo.id);}
      continue;
    }
    // A spare frame nobody judged could be anything, an intro card included: not used.
    if (group.spare && located[index] === null) {continue;}
    (group.spare ? spareChoices : choices).push({
      item: { group, index },
      // Unjudged photos (the request failed, or a PDF page) sit below the ones judged good.
      score: located[index]?.score ?? 4,
      angle: located[index]?.angle,
    });
  }
  // The video's own moments gave too few photos: the safety-net frames may fill in.
  if (choices.length < ENOUGH_PHOTOS) {choices.push(...spareChoices);}
  // Still nothing: a clear view of the model before it was finished is better than no photo.
  let keptInProgress = false;
  if (choices.length === 0 && inProgress.length > 0) {
    choices.push(...pickGuidePhotos(inProgress, IN_PROGRESS_PHOTOS).map((item) => ({ item, score: 1 })));
    for (const choice of choices) {leftOut.delete(choice.item.group.photo.id);}
    keptInProgress = true;
  }
  // A guide made by the model on this computer had its photos judged by that same model,
  // which is far less sure a judge than Gemini. When it turns down every frame, the moment
  // it first named as showing the finished model is kept all the same, and said to be unconfirmed.
  let keptUnconfirmed = false;
  if (choices.length === 0 && madeBy(guide) === 'local') {
    const firstNamed = groups.find((group) => !group.spare && group.candidates.some((index) => loaded[index]));
    const index = firstNamed?.candidates.find((candidate) => loaded[candidate]);
    if (firstNamed && index !== undefined) {
      choices.push({ item: { group: firstNamed, index }, score: 1 });
      leftOut.delete(firstNamed.photo.id);
      keptUnconfirmed = true;
    }
  }
  // Best first, so the strongest photo is the guide's cover, and one of each view before repeats.
  const chosen = pickGuidePhotos(choices);

  const finished: Array<FinishedModelImage> = [];
  let repairFailed = false;
  for (const { group, index } of chosen) {
    if (signal?.aborted) {break;}
    const img = loaded[index];
    if (!img) {continue;}
    const whole = { x: 0, y: 0, width: img.naturalWidth, height: img.naturalHeight };
    const region = cropRectFromBox(located[index]?.box, whole.width, whole.height) ?? whole;
    const drawn = draw(img, region, MAX_PHOTO_PIXELS);
    if (!drawn) {continue;}
    const { canvas, ctx } = drawn;
    const gray = finishPhoto(ctx, canvas.width, canvas.height, canvas.width < region.width);
    let dataUrl = encodeToFit(canvas);
    // Describe the frame that was kept, which may not be the moment first named.
    let caption = located[index]?.caption ?? group.photo.caption;
    const angle = located[index]?.angle ?? group.photo.angle;

    if (options.repairGlare && !repairFailed && blownFraction(gray) >= GLARE_REPAIR_THRESHOLD) {
      onProgress?.('Repairing glare with AI...', 'photos');
      try {
        const repaired = await paintOverGlare(toPhotoInput(dataUrl), signal);
        if (repaired) {
          const edited = await loadImage(`data:${repaired.mimeType};base64,${repaired.data}`);
          // Image models choose their own size; put the result back at the size the photo had.
          ctx.drawImage(edited, 0, 0, canvas.width, canvas.height);
          dataUrl = encodeToFit(canvas);
          if (!caption.includes(AI_EDITED_MARK)) {caption = `${caption} ${AI_EDITED_MARK}`.trim();}
        } else {
          repairFailed = true;
          problems.push('Glare was not repaired: no image-editing model is available for this Gemini key.');
        }
      } catch (error) {
        if (signal?.aborted) {throw error;}
        repairFailed = true;
        problems.push(
          `Glare was not repaired: ${error instanceof Error ? error.message : 'the image model failed.'}`
        );
      }
    }
    finished.push({ ...group.photo, dataUrl, caption, angle });
  }

  if (keptUnconfirmed) {
    problems.push(
      'The photo of the finished model could not be confirmed: it is the moment the model on this computer picked, kept as it was. Replace it in the guide if it is wrong.'
    );
  }
  if (keptInProgress) {
    problems.push(
      'No clear photo of the finished model was found, so the closest views of it being painted were kept. You can replace them in the guide.'
    );
  }
  if (leftOut.size > 0 && finished.length < ENOUGH_PHOTOS) {
    problems.push(
      `${leftOut.size} ${leftOut.size === 1 ? 'photo was' : 'photos were'} left out: the model was covered by a title or logo, or not in clear view, at ${leftOut.size === 1 ? 'that moment' : 'those moments'}. You can add photos to the guide yourself.`
    );
  }

  // Pictures that are not inline images (links) are kept as they are, after the photos.
  const untouched = kept.filter((img) => !img.dataUrl.startsWith('data:image/'));
  return {
    guide: { ...guide, finishedImages: [...finished, ...untouched, ...stepSheets] },
    problem: problems.length > 0 ? problems.join(' ') : undefined,
  };
}
