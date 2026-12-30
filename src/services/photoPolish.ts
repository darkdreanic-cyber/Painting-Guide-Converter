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
  getStoredGeminiKey,
  getStoredGeminiModel,
  hasAnalysisServer,
} from './analysisMode';
import type { AnalysisCallbacks } from './geminiExtraction';
import { isAlternateImage } from './guideExtraction';
import type { LocatedModel, PhotoGeminiClient, PhotoInput } from './photoGemini';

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
    img.onerror = () => reject(new Error('Could not decode photo.'));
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

async function browserClient(): Promise<PhotoGeminiClient> {
  const { GoogleGenAI } = await import('@google/genai');
  return new GoogleGenAI({ apiKey: getStoredGeminiKey() });
}

async function postJson<T>(url: string, body: object, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {throw new Error(data.error || `Photo clean-up failed (${res.status}).`);}
  return data;
}

async function findModels(
  photos: Array<PhotoInput>,
  subject: string,
  signal?: AbortSignal
): Promise<Array<LocatedModel>> {
  if (await hasAnalysisServer()) {
    const reply = await postJson<{ located?: Array<LocatedModel> }>(
      '/api/locate-models',
      { photos, subject },
      signal
    );
    return reply.located ?? [];
  }
  const { locateModels } = await import('./photoGemini');
  return locateModels({
    ai: await browserClient(),
    model: getStoredGeminiModel(),
    whereToFixKey: WHERE_TO_FIX_KEY,
    photos,
    subject,
    signal,
  });
}

async function paintOverGlare(photo: PhotoInput, signal?: AbortSignal): Promise<PhotoInput | null> {
  if (await hasAnalysisServer()) {
    const reply = await postJson<{ photo?: PhotoInput | null }>('/api/repair-glare', { photo }, signal);
    return reply.photo ?? null;
  }
  const { repairGlare } = await import('./photoGemini');
  return repairGlare({ ai: await browserClient(), whereToFixKey: WHERE_TO_FIX_KEY, photo, signal });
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

/** A photo and the stand-in frames that could replace it, best first. */
interface PhotoGroup {
  photo: FinishedModelImage;
  /** Indexes into the list of every picture, the photo itself first. */
  candidates: Array<number>;
}

export async function polishGuidePhotos(
  guide: PaintingGuide,
  options: PolishOptions,
  { onProgress, signal }: AnalysisCallbacks = {}
): Promise<PolishResult> {
  // Stand-in frames are working material: whatever happens below, none are saved.
  const kept = guide.finishedImages.filter((img) => !isAlternateImage(img));
  const pictures = guide.finishedImages.filter((img) => img.dataUrl.startsWith('data:image/'));
  const groups: Array<PhotoGroup> = [];
  pictures.forEach((picture, index) => {
    const last = groups.at(-1);
    if (isAlternateImage(picture) && last) {last.candidates.push(index);}
    else if (!isAlternateImage(picture)) {groups.push({ photo: picture, candidates: [index] });}
  });
  if (groups.length === 0) {return { guide: { ...guide, finishedImages: kept } };}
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
      signal
    );
    asked.forEach((entry, i) => {
      located[entry.index] = found[i] ?? null;
    });
  } catch (error) {
    if (signal?.aborted) {throw error;}
    problems.push(
      `Photos were not cropped: ${error instanceof Error ? error.message : 'the model could not be located.'}`
    );
  }

  // For each moment, the best clear frame: the named one, or a stand-in that scored higher.
  const leftOut = new Set<string>();
  const choices: Array<ScoredPhoto<{ group: PhotoGroup; index: number }>> = [];
  for (const group of groups) {
    const judged = group.candidates.some((index) => located[index] !== null);
    const clear = group.candidates
      .filter((index) => loaded[index] && located[index]?.usable)
      .sort((a, b) => (located[b]?.score ?? 0) - (located[a]?.score ?? 0));
    if (clear.length === 0 && judged && group.photo.source === 'video-frame') {
      // Gemini looked, and every frame around this moment is covered, blurred, unfinished
      // or empty. No photo is better than a title card presented as the finished model.
      leftOut.add(group.photo.id);
      continue;
    }
    const index = clear[0] ?? group.candidates[0];
    choices.push({
      item: { group, index },
      // Unjudged photos (the request failed, or a PDF page) keep their place in the middle.
      score: located[index]?.score ?? 5,
      angle: located[index]?.angle,
    });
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

  if (leftOut.size > 0) {
    problems.push(
      `${leftOut.size} ${leftOut.size === 1 ? 'photo was' : 'photos were'} left out: the model was covered by a title or logo, or not in clear view, at ${leftOut.size === 1 ? 'that moment' : 'those moments'}. You can add photos to the guide yourself.`
    );
  }

  // Pictures that are not inline images (links) are kept as they are, after the photos.
  const untouched = kept.filter((img) => !img.dataUrl.startsWith('data:image/'));
  return {
    guide: { ...guide, finishedImages: [...finished, ...untouched] },
    problem: problems.length > 0 ? problems.join(' ') : undefined,
  };
}
