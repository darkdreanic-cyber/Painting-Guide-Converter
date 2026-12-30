// Cleans up a guide's photos in the browser: crops each to the miniature, applies a
// gentle exposure fix, and optionally has AI paint over glare. Works the same for
// video stills and PDF pages, whichever way they were captured.
import type { FinishedModelImage, PaintingGuide } from '../types/paintingGuide';
import {
  blownFraction,
  cropRectFromBox,
  gentleLevels,
  GLARE_REPAIR_THRESHOLD,
  toGray,
} from '../utils/photoQuality';
import {
  getStoredGeminiKey,
  getStoredGeminiModel,
  hasAnalysisServer,
} from './analysisMode';
import type { AnalysisCallbacks } from './geminiExtraction';
import type { PhotoGeminiClient, PhotoInput } from './photoGemini';

/** Longest side of a stored photo. */
const MAX_PHOTO_PIXELS = 960;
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
): Promise<Array<Array<number> | null>> {
  if (await hasAnalysisServer()) {
    const reply = await postJson<{ boxes?: Array<Array<number> | null> }>(
      '/api/locate-models',
      { photos, subject },
      signal
    );
    return reply.boxes ?? [];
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

/** Stretches brightness in place when the photo is flat or dim. Returns the grey version afterwards. */
function applyGentleLevels(ctx: CanvasRenderingContext2D, width: number, height: number): Uint8Array {
  const pixels = ctx.getImageData(0, 0, width, height);
  const gray = toGray(pixels.data);
  const levels = gentleLevels(gray);
  if (!levels) {return gray;}
  const { data } = pixels;
  for (let i = 0; i < data.length; i += 4) {
    // Uint8ClampedArray clamps to 0-255 by itself.
    data[i] = (data[i] - levels.low) * levels.gain;
    data[i + 1] = (data[i + 1] - levels.low) * levels.gain;
    data[i + 2] = (data[i + 2] - levels.low) * levels.gain;
  }
  ctx.putImageData(pixels, 0, 0);
  return toGray(data);
}

export async function polishGuidePhotos(
  guide: PaintingGuide,
  options: PolishOptions,
  { onProgress, signal }: AnalysisCallbacks = {}
): Promise<PolishResult> {
  const photos = guide.finishedImages.filter((img) => img.dataUrl.startsWith('data:image/'));
  if (photos.length === 0) {return { guide };}
  const problems: Array<string> = [];

  const loaded = await Promise.all(
    photos.map((photo) => loadImage(photo.dataUrl).catch(() => null))
  );

  onProgress?.('Finding the model in each photo...', 'photos');
  const boxes: Array<Array<number> | null> = photos.map(() => null);
  try {
    // Photos that would not load are left out of the request and stay uncropped.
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
      boxes[entry.index] = found[i] ?? null;
    });
  } catch (error) {
    if (signal?.aborted) {throw error;}
    problems.push(
      `Photos were not cropped: ${error instanceof Error ? error.message : 'the model could not be located.'}`
    );
  }

  const polished = new Map<string, FinishedModelImage>();
  let repairFailed = false;
  for (let i = 0; i < photos.length; i += 1) {
    const img = loaded[i];
    if (!img || signal?.aborted) {continue;}
    const whole = { x: 0, y: 0, width: img.naturalWidth, height: img.naturalHeight };
    const drawn = draw(img, cropRectFromBox(boxes[i], whole.width, whole.height) ?? whole, MAX_PHOTO_PIXELS);
    if (!drawn) {continue;}
    const { canvas, ctx } = drawn;
    const gray = applyGentleLevels(ctx, canvas.width, canvas.height);
    let dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    let caption = photos[i].caption;

    if (options.repairGlare && !repairFailed && blownFraction(gray) >= GLARE_REPAIR_THRESHOLD) {
      onProgress?.('Repairing glare with AI...', 'photos');
      try {
        const repaired = await paintOverGlare(toPhotoInput(dataUrl), signal);
        if (repaired) {
          const edited = await loadImage(`data:${repaired.mimeType};base64,${repaired.data}`);
          // Image models choose their own size; put the result back at the size the photo had.
          ctx.drawImage(edited, 0, 0, canvas.width, canvas.height);
          dataUrl = canvas.toDataURL('image/jpeg', 0.82);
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
    polished.set(photos[i].id, { ...photos[i], dataUrl, caption });
  }

  return {
    guide: {
      ...guide,
      finishedImages: guide.finishedImages.map((img) => polished.get(img.id) ?? img),
    },
    problem: problems.length > 0 ? problems.join(' ') : undefined,
  };
}
