// Pure maths behind photo clean-up: scoring frames, cropping to the model, and gentle
// level correction. Used by the server (video stills) and the browser (everything else).

/** Pixels at or above this brightness count as blown out. */
const BLOWN = 250;
/** Pixels at or below this brightness count as black. */
const BLACK = 8;

/** Share of pixels (0..1) that are blown out to white: glare, or a white backdrop. */
export function blownFraction(gray: Uint8Array | Uint8ClampedArray): number {
  if (gray.length === 0) {return 0;}
  let blown = 0;
  for (const value of gray) {
    if (value >= BLOWN) {blown += 1;}
  }
  return blown / gray.length;
}

/**
 * How good a frame is as a photo: higher is better. Rewards sharp detail, and marks
 * down glare and frames that are mostly black (fades between shots). Only meaningful
 * for comparing frames of the same shot.
 */
export function frameScore(gray: Uint8Array | Uint8ClampedArray, width: number, height: number): number {
  if (width < 3 || height < 3 || gray.length < width * height) {return 0;}
  let edges = 0;
  let black = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x;
      const here = gray[i];
      // Laplacian: how much this pixel differs from its four neighbours.
      edges += Math.abs(4 * here - gray[i - 1] - gray[i + 1] - gray[i - width] - gray[i + width]);
      if (here <= BLACK) {black += 1;}
    }
  }
  const inner = (width - 2) * (height - 2);
  const sharpness = edges / inner;
  const glarePenalty = 1 - Math.min(0.8, blownFraction(gray) * 4);
  const blackPenalty = 1 - Math.min(0.9, Math.max(0, black / inner - 0.5) * 2);
  return sharpness * glarePenalty * blackPenalty;
}

/** Index of the best-scoring frame. Ties, and near ties, go to `preferred` (the moment Gemini named). */
export function bestFrameIndex(scores: Array<number>, preferred: number): number {
  let best = Math.min(Math.max(preferred, 0), scores.length - 1);
  for (let i = 0; i < scores.length; i += 1) {
    // A different frame has to be clearly better to be worth moving off the named moment.
    if (scores[i] > scores[best] * 1.08) {best = i;}
  }
  return best;
}

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Turns Gemini's box ([ymin, xmin, ymax, xmax], each 0-1000) into a pixel rectangle
 * with a little breathing room. Returns null when there is nothing useful to crop:
 * a malformed box, one so small it is probably a mistake, or one that already fills
 * the picture.
 */
export function cropRectFromBox(box: unknown, imageWidth: number, imageHeight: number): CropRect | null {
  if (!Array.isArray(box) || box.length !== 4) {return null;}
  const [yMin, xMin, yMax, xMax] = box.map((value) => Math.min(1000, Math.max(0, Number(value))));
  if (![yMin, xMin, yMax, xMax].every(Number.isFinite) || yMax <= yMin || xMax <= xMin) {return null;}

  const boxWidth = ((xMax - xMin) / 1000) * imageWidth;
  const boxHeight = ((yMax - yMin) / 1000) * imageHeight;
  const share = (boxWidth * boxHeight) / (imageWidth * imageHeight);
  if (share < 0.015 || share > 0.85) {return null;}

  const margin = 0.08;
  const x = Math.max(0, Math.floor((xMin / 1000) * imageWidth - boxWidth * margin));
  const y = Math.max(0, Math.floor((yMin / 1000) * imageHeight - boxHeight * margin));
  const right = Math.min(imageWidth, Math.ceil((xMax / 1000) * imageWidth + boxWidth * margin));
  const bottom = Math.min(imageHeight, Math.ceil((yMax / 1000) * imageHeight + boxHeight * margin));
  return { x, y, width: right - x, height: bottom - y };
}

export interface Levels {
  /** Brightness to map to black. */
  low: number;
  /** Multiplier applied after subtracting `low`. */
  gain: number;
}

/**
 * A gentle exposure fix for a flat or dim photo: stretches brightness so the darkest
 * and lightest parts use the full range. The same change is applied to red, green and
 * blue, so hues do not shift. Returns null when the photo is already fine.
 */
export function gentleLevels(gray: Uint8Array | Uint8ClampedArray): Levels | null {
  if (gray.length === 0) {return null;}
  const histogram = new Uint32Array(256);
  for (const value of gray) {histogram[value] += 1;}

  // Ignore the darkest and lightest half percent, which are usually noise or specks.
  const skip = gray.length * 0.005;
  let low = 0;
  for (let seen = 0; low < 255; low += 1) {
    seen += histogram[low];
    if (seen > skip) {break;}
  }
  let high = 255;
  for (let seen = 0; high > 0; high -= 1) {
    seen += histogram[high];
    if (seen > skip) {break;}
  }
  if (high - low < 24) {return null;}

  // Cap the correction so a deliberately moody photo is nudged, not rewritten.
  const cappedLow = Math.min(low, 40);
  const gain = Math.min(1.35, 255 / Math.max(1, high - cappedLow));
  if (cappedLow < 8 && gain < 1.06) {return null;}
  return { low: cappedLow, gain };
}

/** Rec. 601 brightness of each pixel of RGBA data. */
export function toGray(rgba: Uint8Array | Uint8ClampedArray): Uint8Array {
  const gray = new Uint8Array(rgba.length / 4);
  for (let i = 0; i < gray.length; i += 1) {
    gray[i] = (rgba[i * 4] * 299 + rgba[i * 4 + 1] * 587 + rgba[i * 4 + 2] * 114) / 1000;
  }
  return gray;
}

/** Photos with more blown-out area than this are worth offering to glare repair. */
export const GLARE_REPAIR_THRESHOLD = 0.012;

/**
 * A light sharpen for a photo that has just been scaled down, done in place on RGBA
 * pixels. Video stills come out of scaling a little soft; this restores edge definition
 * without the halos a heavier hand leaves. `amount` 0 does nothing.
 */
export function sharpen(rgba: Uint8ClampedArray, width: number, height: number, amount = 0.18): void {
  if (amount <= 0 || width < 3 || height < 3) {return;}
  const source = rgba.slice();
  const stride = width * 4;
  const centre = 1 + 4 * amount;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = y * stride + x * 4;
      for (let c = 0; c < 3; c += 1) {
        const at = i + c;
        // Uint8ClampedArray clamps the result to 0-255.
        rgba[at] =
          source[at] * centre -
          amount * (source[at - 4] + source[at + 4] + source[at - stride] + source[at + stride]);
      }
    }
  }
}

/** Most photos a guide keeps from one video. */
export const MAX_GUIDE_PHOTOS = 4;

export interface ScoredPhoto<T> {
  item: T;
  score: number;
  angle?: string;
}

/**
 * Chooses which photos a guide keeps: the best first (it becomes the cover), then the
 * best of each other view, and only then second pictures of a view already shown.
 */
export function pickGuidePhotos<T>(photos: Array<ScoredPhoto<T>>, limit = MAX_GUIDE_PHOTOS): Array<T> {
  const ranked = [...photos].sort((a, b) => b.score - a.score);
  const seen = new Set<string>();
  const fresh: Array<ScoredPhoto<T>> = [];
  const repeats: Array<ScoredPhoto<T>> = [];
  for (const photo of ranked) {
    const view = (photo.angle ?? '').trim().toLowerCase();
    if (view && seen.has(view)) {
      repeats.push(photo);
    } else {
      if (view) {seen.add(view);}
      fresh.push(photo);
    }
  }
  return [...fresh, ...repeats].slice(0, limit).map((photo) => photo.item);
}
