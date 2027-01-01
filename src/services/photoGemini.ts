// The Gemini side of photo clean-up, shared between the Express server and the browser.
// Must stay free of Node-only and DOM-only APIs.
import { describeGeminiError, isModelNotFoundError } from './guideExtraction.ts';
import { clientScope } from './geminiKeys.ts';
import { rateLimitGate, SDK_RETRY_CODES, withRateLimitRetry } from './geminiRetry.ts';
import { askFirstAvailable, photoModels } from './geminiModels.ts';
import { QUICK, withTuning } from './geminiTuning.ts';
import type { GenerationTuning } from './geminiTuning.ts';

/** Photo clean-up is optional, so it waits out a rate limit once and then lets the guide through. */
const PHOTO_RETRY = { maxWaits: 1 };

/** Image-editing models, tried in order. Used only for the opt-in glare repair. */
export const GLARE_REPAIR_MODELS = ['gemini-3.1-flash-image', 'gemini-2.5-flash-image'];

export interface PhotoInput {
  mimeType: string;
  /** Base64, without the data-URL prefix. */
  data: string;
}

type ImageInput = { type: 'image'; mime_type: string; data: string };

/** What is asked about one photo. Shared with the local model, which is asked one photo at a time. */
export const PHOTO_VERDICT_SCHEMA = {
  type: 'object',
  properties: {
    found: {
      type: 'boolean',
      description: 'Whether the finished painted miniature is visible in this image.',
    },
    usable: {
      type: 'boolean',
      description:
        'False if a logo, title card, caption, transition wipe or other graphic covers or cuts across the miniature, if it is badly blurred, or if a hand, brush or tool hides most of it.',
    },
    finished: {
      type: 'boolean',
      description: 'True only if the miniature shown is fully painted, not still in progress.',
    },
    score: {
      type: 'integer',
      description:
        'How good a reference photo this is, 0-10. 9-10: the whole finished miniature, sharp, evenly lit, nothing in the way. 6-8: clear and useful, with a small flaw (slightly soft, a little cropped, some glare). 3-5: usable only if nothing better exists. 0-2: not usable.',
    },
    angle: {
      type: 'string',
      description: 'The view actually shown: Front, Back, Left side, Right side, Three-quarter, Top, Close-up, or Group.',
    },
    caption: {
      type: 'string',
      description: 'Up to 12 words on what this picture shows of the paint job, e.g. "Gold trim and red cloak from the front". No mention of quality.',
    },
    box_2d: {
      type: 'array',
      items: { type: 'integer' },
      description:
        'Bounding box of the whole miniature including its base, as [ymin, xmin, ymax, xmax] normalised to 0-1000.',
    },
  },
  required: ['found', 'usable', 'finished', 'score', 'angle', 'caption', 'box_2d'],
};

const LOCATE_SCHEMA = {
  type: 'object',
  properties: {
    boxes: {
      type: 'array',
      description: 'One entry per image, in the order the images were given.',
      items: PHOTO_VERDICT_SCHEMA,
    },
  },
  required: ['boxes'],
};

interface LocateRequest extends GenerationTuning {
  model: string;
  system_instruction: string;
  input: Array<ImageInput | { type: 'text'; text: string }>;
  response_format: { type: 'text'; mime_type: 'application/json'; schema: typeof LOCATE_SCHEMA };
  store: false;
}

interface RepairRequest {
  model: string;
  input: Array<ImageInput | { type: 'text'; text: string }>;
  response_modalities: ['image'];
  store: false;
}

/** The parts of the GoogleGenAI client that photo clean-up uses. */
export interface PhotoGeminiClient {
  interactions: {
    create: (
      request: LocateRequest | RepairRequest,
      options: { signal?: AbortSignal; retry_codes?: Array<string> }
    ) => PromiseLike<{
      output_text?: string;
      output_image?: { data?: string; mime_type?: string };
    }>;
  };
}

export interface PhotoGeminiOptions {
  ai: PhotoGeminiClient;
  /** Where the user can fix a rejected API key. */
  whereToFixKey: string;
  signal?: AbortSignal;
}

export const LOCATE_INSTRUCTION = `You locate painted tabletop miniatures in pictures.
For each image, find the finished, painted miniature the caption describes and give one box around the whole of it, base included.
If several miniatures are shown, box the group the caption describes; if the caption does not help, box the most prominent one.
If the image is a page of a document, box only the miniature in the photo, not the photo's frame, text or swatches.
Set found to false, with a box of [0, 0, 1000, 1000], when no painted miniature is visible.
Set usable to false when the picture would make a poor reference photo: a logo, title card, caption, transition wipe or other graphic covers or cuts across the miniature, the miniature is badly blurred, or a hand, brush or tool hides most of it. A clean, unobstructed view is usable.
Score each image as a reference photo for someone copying the paint job, and say which view it shows and what it shows. Judge every image on its own; several may be of the same moment a few seconds apart, and the scores decide which is kept.`;

export interface LocatedModel {
  /** [ymin, xmin, ymax, xmax] on a 0-1000 scale, or null when no miniature was found. */
  box: Array<number> | null;
  /** False when the miniature is missing, or is covered by a graphic, blurred or hidden. */
  usable: boolean;
  /** 0-10, how good a reference photo this is. 0 when not usable. */
  score: number;
  /** The view shown and a few words on it, when Gemini gave them. */
  angle?: string;
  caption?: string;
  /**
   * Gemini's answer had no entry for this photo, even when asked again. Nothing is
   * known about it, which is not the same as it being judged unusable.
   */
  unanswered?: true;
  /**
   * The score this photo would have had, when the only thing against it is that the
   * model looks unfinished. Used when a guide would otherwise have no photo at all.
   */
  inProgressScore?: number;
}

/** A short piece of text from Gemini's answer, or undefined if it gave none. */
function words(value: unknown, max: number): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined;
}

/** One photo's entry in a model's answer, before any of it is trusted. */
export interface PhotoVerdict {
  found?: unknown;
  usable?: unknown;
  finished?: unknown;
  score?: unknown;
  angle?: unknown;
  caption?: unknown;
  box_2d?: unknown;
}

/** Turns one photo's entry into something safe to use; a missing or malformed entry means "nothing found". */
export function readPhotoVerdict(entry: PhotoVerdict | null | undefined): LocatedModel {
  const answered = typeof entry === 'object' && entry !== null;
  const box = entry?.box_2d;
  const found = entry?.found === true;
  const clear = found && entry.usable !== false;
  // An answer that leaves `usable` or `finished` out is taken as a clear view of the finished model.
  const usable = clear && entry.finished !== false;
  const given = Number(entry?.score);
  // With no score given, a clear picture counts as a middling one.
  const score = Number.isFinite(given) ? Math.min(10, Math.max(0, given)) : 5;
  return {
    box: found && Array.isArray(box) && box.length === 4 ? box.map(Number) : null,
    usable,
    score: usable ? score : 0,
    angle: words(entry?.angle, 40),
    caption: words(entry?.caption, 120),
    ...(answered ? null : { unanswered: true as const }),
    ...(clear && !usable ? { inProgressScore: score } : null),
  };
}

/** Asks where the miniature is in each photo, and how good a reference photo each one is. */
export async function locateModels(
  options: PhotoGeminiOptions & {
    model: string;
    photos: Array<PhotoInput>;
    /** What the photos should show, e.g. the model and faction of the guide. */
    subject: string;
  }
): Promise<Array<LocatedModel>> {
  const { ai, signal, subject, whereToFixKey } = options;
  if (options.photos.length === 0) {return [];}
  const first = await locateOnce(options, options.photos);
  // A long list sometimes comes back short, lighter models especially. The photos left
  // out are asked about once more by themselves; whatever is still missing stays unknown.
  const missing = first.flatMap((verdict, index) => (verdict.unanswered ? [index] : []));
  if (missing.length === 0 || missing.length === options.photos.length) {return first;}
  try {
    const second = await locateOnce(
      { ai, signal, subject, whereToFixKey, model: options.model },
      missing.map((index) => options.photos[index])
    );
    missing.forEach((index, i) => {
      first[index] = second[i];
    });
  } catch (error) {
    if (signal?.aborted) {throw error;}
    // The first answer still stands for the photos it covered.
  }
  return first;
}

async function locateOnce(
  options: PhotoGeminiOptions & { model: string; subject: string },
  photos: Array<PhotoInput>
): Promise<Array<LocatedModel>> {
  const { ai, signal, subject, whereToFixKey } = options;
  const ask = (model: string) =>
    withRateLimitRetry(() => withTuning((tuned) => ai.interactions.create(
      {
        model,
        system_instruction: LOCATE_INSTRUCTION,
        input: [
          ...photos.map(
            (photo): ImageInput => ({ type: 'image', mime_type: photo.mimeType, data: photo.data })
          ),
          {
            type: 'text',
            text: `These ${photos.length} images should each show: ${subject}. Return one box per image, in order.`,
          },
        ],
        response_format: { type: 'text', mime_type: 'application/json', schema: LOCATE_SCHEMA },
        store: false,
        // Finding a model in a photo needs no deliberation.
        ...(tuned ? { generation_config: { thinking_level: QUICK } } : null),
      },
      { signal, retry_codes: SDK_RETRY_CODES }
    ), model), { ...PHOTO_RETRY, signal, gate: rateLimitGate(clientScope(ai)) });

  let model = options.model;
  try {
    // The lighter model first: it spares the main model's small daily allowance for videos.
    const { value: answer } = await askFirstAvailable(photoModels(options.model), (candidate) => {
      model = candidate;
      return ask(candidate);
    }, Date.now, clientScope(ai));
    const parsed = JSON.parse(answer.output_text?.trim() || '{}') as {
      boxes?: Array<PhotoVerdict | null>;
    } | null;
    const boxes = Array.isArray(parsed?.boxes) ? parsed.boxes : [];
    return photos.map((_, i) => readPhotoVerdict(boxes[i]));
  } catch (error) {
    throw describeGeminiError(error, model, whereToFixKey);
  }
}

const REPAIR_PROMPT = `This is a photo of a painted tabletop miniature, used as a colour reference.
Remove only the glare: the blown-out white reflections of the light on glossy paint and metal.
Fill those spots with the paint colour and detail immediately around them.
Do not change anything else: keep every paint colour, the sculpt, the pose, the framing, the background and the image size exactly as they are. Do not sharpen, restyle, repaint or add anything.`;

/**
 * Opt-in: asks an image-editing model to paint over glare. The result is AI-edited, so
 * callers must label it. Returns null when no image-editing model is available.
 */
export async function repairGlare(
  options: PhotoGeminiOptions & { photo: PhotoInput }
): Promise<PhotoInput | null> {
  const { ai, signal, photo, whereToFixKey } = options;
  let lastModel = GLARE_REPAIR_MODELS[0];
  try {
    for (const model of GLARE_REPAIR_MODELS) {
      lastModel = model;
      try {
        const answer = await withRateLimitRetry(
          () =>
            ai.interactions.create(
              {
                model,
                input: [
                  { type: 'image', mime_type: photo.mimeType, data: photo.data },
                  { type: 'text', text: REPAIR_PROMPT },
                ],
                response_modalities: ['image'],
                store: false,
              },
              { signal, retry_codes: SDK_RETRY_CODES }
            ),
          { ...PHOTO_RETRY, signal, gate: rateLimitGate(clientScope(ai)) }
        );
        const image = answer.output_image;
        return image?.data ? { mimeType: image.mime_type || 'image/png', data: image.data } : null;
      } catch (error) {
        if (!isModelNotFoundError(error)) {throw error;}
      }
    }
    return null;
  } catch (error) {
    throw describeGeminiError(error, lastModel, whereToFixKey);
  }
}
